/**
 *
 * Copyright (c) 2026 Analog Devices, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

import type {Soc} from '@common/types/soc';
import type {CfsConfig} from 'cfs-types';
import {configurePreloadedStore} from '../state/store';
import {setAppliedSignal} from '../state/slices/pins/pins.reducer';
import {setClockNodeControlValue} from '../state/slices/clock-nodes/clockNodes.reducer';
import {setSignalGroupAssignment} from '../state/slices/peripherals/peripherals.reducer';
import {resetClockNodes} from '../utils/clock-nodes';
import {withAiPeripherals} from '../test-utils/soc-test-utils';
import {useSystemErrorsCount} from './useSystemErrorsCount';

const wlp = (await import('@socs/max32690-wlp.json'))
	.default as unknown as Soc;

const projectCm4Id = 'CM4-proj';
const projectRvId = 'RV-proj';

const baseConfig = {
	BoardName: 'AD-APARD32690-SL',
	Package: 'WLP',
	Soc: 'MAX32690',
	Projects: [
		{
			Description: 'ARM Cortex-M4',
			ExternallyManaged: false,
			FirmwarePlatform: 'zephyr',
			CoreId: 'CM4',
			ProjectId: projectCm4Id,
			IsPrimary: true,
			Name: 'ARM Cortex-M4',
			PluginId: 'zephyr'
		},
		{
			Description: 'RISC-V (RV32)',
			ExternallyManaged: false,
			FirmwarePlatform: 'msdk',
			CoreId: 'RV',
			ProjectId: projectRvId,
			Name: 'RISC-V (RV32)',
			PluginId: 'msdk'
		}
	]
} as unknown as CfsConfig;

// Reuses the MAX32690 data model so clock nodes exist, but renames the part to ADSP.
const adspConfigWithPlatformConfigs = (
	platformConfigs: Array<Record<string, unknown> | undefined>
) =>
	({
		...baseConfig,
		Soc: 'ADSP-SC834W',
		Projects: baseConfig.Projects.map((project, index) => ({
			...project,
			PlatformConfig: platformConfigs[index]
		}))
	}) as unknown as CfsConfig;

function ClockErrorsProbe() {
	const errorsMap = useSystemErrorsCount({projectsControls: {}});

	return (
		<ul>
			{[...errorsMap.entries()].map(([projectId, errors]) => (
				<li key={projectId} data-test={`clock-errors:${projectId}`}>
					{errors.clockConfigErr}
				</li>
			))}
		</ul>
	);
}

function mountWithClockError(config: CfsConfig) {
	cy.fixture('clock-config-plugin-controls.json').then(controls => {
		window.localStorage.setItem(
			`pluginControls:${projectCm4Id}`,
			JSON.stringify(controls)
		);

		const reduxStore = configurePreloadedStore(wlp, config, controls);

		reduxStore.dispatch(
			setAppliedSignal({
				Pin: 'F4',
				Peripheral: 'MISC',
				Name: 'CLKEXT'
			})
		);

		reduxStore.dispatch(
			setClockNodeControlValue({
				name: 'SYS_OSC Mux',
				key: 'MUX',
				value: 'CLKEXT'
			})
		);

		reduxStore.dispatch(
			setClockNodeControlValue({
				name: 'P0.23',
				key: 'P0_23_FREQ',
				value: '100000000',
				error: 'INVALID_MAX_VAL'
			})
		);

		cy.mount(<ClockErrorsProbe />, reduxStore);
	});
}

function getClockErrorCount(projectId: string) {
	return cy
		.get(`[data-test="clock-errors:${projectId}"]`)
		.invoke('text')
		.then(Number);
}

describe('useSystemErrorsCount clock errors', () => {
	beforeEach(() => {
		cy.clearLocalStorage();
		resetClockNodes();
	});

	it('counts clock errors on the primary project for non-ADSP parts', () => {
		mountWithClockError(baseConfig);

		getClockErrorCount(projectCm4Id).should('be.greaterThan', 0);
		getClockErrorCount(projectRvId).should('equal', 0);
	});

	it('excludes clock errors for ADSP parts when PlatformConfig.ClockConfig is missing', () => {
		mountWithClockError(
			adspConfigWithPlatformConfigs([undefined, {}])
		);

		getClockErrorCount(projectCm4Id).should('equal', 0);
		getClockErrorCount(projectRvId).should('equal', 0);
	});

	it('excludes clock errors for ADSP parts when PlatformConfig.ClockConfig is false', () => {
		mountWithClockError(
			adspConfigWithPlatformConfigs([
				{ClockConfig: false},
				{ClockConfig: false}
			])
		);

		getClockErrorCount(projectCm4Id).should('equal', 0);
		getClockErrorCount(projectRvId).should('equal', 0);
	});

	it('counts clock errors for ADSP parts when a later project enables PlatformConfig.ClockConfig', () => {
		mountWithClockError(
			adspConfigWithPlatformConfigs([
				{ClockConfig: false},
				{ClockConfig: true}
			])
		);

		getClockErrorCount(projectCm4Id).should('be.greaterThan', 0);
		getClockErrorCount(projectRvId).should('equal', 0);
	});
});

function PeripheralErrorsProbe() {
	const errorsMap = useSystemErrorsCount({projectsControls: {}});

	return (
		<ul>
			{[...errorsMap.entries()].map(([projectId, errors]) => (
				<li
					key={projectId}
					data-test={`peripheral-errors:${projectId}`}
				>
					{errors.peripheralAllocErr}
				</li>
			))}
		</ul>
	);
}

function mountWithPeripheralError(soc: Soc) {
	const reduxStore = configurePreloadedStore(soc, baseConfig);

	reduxStore.dispatch(
		setSignalGroupAssignment({
			peripheral: 'SPI0',
			projectId: projectRvId,
			config: {
				MODE: 'FOUR_WIRE',
				DIRECTION: 'TARGET'
			}
		})
	);

	cy.mount(<PeripheralErrorsProbe />, reduxStore);
}

function getPeripheralErrorCount(projectId: string) {
	return cy
		.get(`[data-test="peripheral-errors:${projectId}"]`)
		.invoke('text')
		.then(Number);
}

describe('useSystemErrorsCount peripheral errors', () => {
	beforeEach(() => {
		cy.clearLocalStorage();
	});

	it('counts peripheral errors when the data model has non-AI peripherals', () => {
		mountWithPeripheralError(wlp);

		getPeripheralErrorCount(projectRvId).should('be.greaterThan', 0);
	});

	it('excludes peripheral errors when all peripherals are AI', () => {
		mountWithPeripheralError(withAiPeripherals(wlp));

		getPeripheralErrorCount(projectRvId).should('equal', 0);
	});
});
