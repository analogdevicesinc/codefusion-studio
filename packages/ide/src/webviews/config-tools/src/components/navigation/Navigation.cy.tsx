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
import Navigation from './Navigation';
import {type CfsConfig} from 'cfs-types';
import {configurePreloadedStore} from '../../state/store';
import {resetClockNodes} from '../../utils/clock-nodes';
import {resetCoreMemoryDictionary} from '../../utils/memory';
import {resetPinDictionary} from '../../utils/soc-pins';
import {resetDfg} from '../../utils/dfg';
import {withFirewallTestData} from '../../screens/firewall-config/firewall-test-data';
import {
	withAiPeripherals,
	withOnlyPeripherals
} from '../../test-utils/soc-test-utils';

const socMax = await import('@socs/max32690-wlp.json').then(
	module => module.default as unknown as Soc
);

const socAdsp = await import('@socs/adsp-sc834w-bga_ed.json').then(
	module => module.default as unknown as Soc
);

const configDict = {
	BoardName: '',
	Package: 'WLP',
	Soc: 'MAX32690',
	Projects: [
		{
			Description: 'ARM Cortex-M4',
			ExternallyManaged: false,
			FirmwarePlatform: 'zephyr',
			CoreId: 'CM4',
			Name: 'ARM Cortex-M4',
			PluginId: '',
			ProjectId: 'CM4-proj'
		}
	]
} as unknown as CfsConfig;

const configDictWithMsdkFirmware = {
	BoardName: '',
	Package: 'WLP',
	Soc: 'MAX32690',
	Projects: [
		{
			Description: 'ARM Cortex-M4',
			ExternallyManaged: false,
			FirmwarePlatform: 'msdk',
			CoreId: 'CM4',
			Name: 'ARM Cortex-M4',
			PluginId: '',
			ProjectId: 'CM4-proj'
		}
	]
} as unknown as CfsConfig;

describe('Navigation', () => {
	beforeEach(() => {
		cy.clearLocalStorage();
	});

	describe('in MAX32690', () => {
		beforeEach(() => {
			resetClockNodes();
			resetCoreMemoryDictionary();
			resetDfg();
			resetPinDictionary();
		});

		it('should not render DFG tab when the Gaskets is not present in the config, or gaskets is empty', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:dfg"]').should('not.exist');
		});

		it('should render Clock Config tab when the ClockNodes is present in the config', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:clockconfig"]').should('exist');
		});

		it('should render Memory tab when the Memory is present in the config', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:memory"]').should('exist');
		});

		it('should render Pinmux tab when the Pins are present in the config', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:pinmux"]').should('exist');
		});

		it('should render Peripherals tab when the data model has non-AI peripherals', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:peripherals"]').should('exist');
		});

		it('should render Peripherals tab when only one peripheral is non-AI', () => {
			const reduxStore = configurePreloadedStore(
				withAiPeripherals(
					withOnlyPeripherals(socMax, ['SPI0', 'I2C0']),
					['I2C0']
				),
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:peripherals"]').should('exist');
		});

		it('should not render Peripherals tab when all peripherals are AI', () => {
			const reduxStore = configurePreloadedStore(
				withAiPeripherals(socMax),
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:pinmux"]').should('exist');
			cy.get('[data-test="nav-item:peripherals"]').should(
				'not.exist'
			);
		});

		it('should not render Peripherals tab when the data model has no peripherals', () => {
			const reduxStore = configurePreloadedStore(
				withOnlyPeripherals(socMax, []),
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:pinmux"]').should('exist');
			cy.get('[data-test="nav-item:peripherals"]').should(
				'not.exist'
			);
		});

		it('should render Registers tab when the data model has registers', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:registers"]').should('exist');
		});

		it('should not render Registers tab when the data model has no registers', () => {
			const reduxStore = configurePreloadedStore(
				{...socMax, Registers: []},
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:pinmux"]').should('exist');
			cy.get('[data-test="nav-item:registers"]').should('not.exist');
		});

		it('should render Profiling tab when a Zephyr project exists and peripherals are configurable', () => {
			const reduxStore = configurePreloadedStore(socMax, configDict);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:profiling"]').should('exist');
		});

		it('should not render Profiling tab when there are no Zephyr projects', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				configDictWithMsdkFirmware
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:profiling"]').should('not.exist');
		});

		it('should not render Profiling tab when the Peripherals screen is unavailable', () => {
			const reduxStore = configurePreloadedStore(
				withAiPeripherals(socMax),
				configDict
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:pinmux"]').should('exist');
			cy.get('[data-test="nav-item:profiling"]').should('not.exist');
		});

		it('should render MCU Boot Config tab when SOC is TESTSOC1 and Zephyr project exists', () => {
			const configWithGranite = {
				Soc: 'TESTSOC1',
				Projects: [
					{
						Description: 'ARM Cortex-M4',
						ExternallyManaged: false,
						FirmwarePlatform: 'zephyr',
						CoreId: 'CM4',
						Name: 'ARM Cortex-M4',
						PluginId: '',
						ProjectId: 'CM4-proj'
					}
				]
			} as unknown as CfsConfig;

			const socWithMcuboot = {
				...socMax,
				supportsMCUboot: true
			} as unknown as Soc;
			const reduxStore = configurePreloadedStore(
				socWithMcuboot,
				configWithGranite
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:mcubootConfig"]').should('exist');
		});

		it('should not render MCU Boot Config tab when its unsupported SOC and no Zephyr projects', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				configDictWithMsdkFirmware
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:mcubootConfig"]').should(
				'not.exist'
			);
		});

		it('should render Settings tab when SOC is TESTSOC1 and Zephyr project exists', () => {
			const configWithGranite = {
				Soc: 'TESTSOC1',
				Projects: [
					{
						Description: 'ARM Cortex-M4',
						ExternallyManaged: false,
						FirmwarePlatform: 'zephyr',
						CoreId: 'CM4',
						Name: 'ARM Cortex-M4',
						PluginId: '',
						ProjectId: 'CM4-proj'
					}
				]
			} as unknown as CfsConfig;

			const socWithMcuboot = {
				...socMax,
				supportsMCUboot: true
			} as unknown as Soc;
			const reduxStore = configurePreloadedStore(
				socWithMcuboot,
				configWithGranite
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:settings"]').should('exist');
		});

		it('should render Settings tab when the SOC supports Firewall even without MCUboot support', () => {
			const configWithFirewallSupport = {
				Soc: 'TESTSOC1',
				Projects: [
					{
						Description: 'ARM Cortex-M55',
						ExternallyManaged: false,
						FirmwarePlatform: 'zephyr',
						CoreId: 'CM55',
						Name: 'ARM Cortex-M55',
						PluginId: '',
						ProjectId: 'CM55-proj'
					}
				]
			} as unknown as CfsConfig;

			const reduxStore = configurePreloadedStore(
				withFirewallTestData(socMax),
				configWithFirewallSupport
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:settings"]').should('exist');
		});

		it('should not render Settings tab when SOC is unsupported and no Zephyr projects', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				configDictWithMsdkFirmware
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:settings"]').should('not.exist');
		});

		it('should render MCU Boot Config and Settings tabs when SOC supports MCUboot and no Zephyr projects', () => {
			const socWithMcuboot = {
				...socMax,
				supportsMCUboot: true
			} as unknown as Soc;
			const reduxStore = configurePreloadedStore(
				socWithMcuboot,
				configDictWithMsdkFirmware
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:mcubootConfig"]').should('exist');
			cy.get('[data-test="nav-item:settings"]').should('exist');
		});

		it('should not render Settings tab when SOC is unsupported but Zephyr project exists', () => {
			const reduxStore = configurePreloadedStore(socMax, configDict);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:settings"]').should('not.exist');
		});
	});

	describe('Firewall Navigation', () => {
		it('should render Firewall Config navigation tab when the SOC supports Firewall', () => {
			const configWithFirewallSupport = {
				Soc: 'TESTSOC1',
				Projects: [
					{
						Description: 'M55',
						ExternallyManaged: false,
						FirmwarePlatform: 'zephyr',
						CoreId: 'CM55',
						Name: 'ARM Cortex-M55',
						PluginId: '',
						ProjectId: 'CM55-proj'
					}
				]
			} as unknown as CfsConfig;

			const reduxStore = configurePreloadedStore(
				withFirewallTestData(socMax),
				configWithFirewallSupport
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:firewallConfig"]').should('exist');
		});

		it('should not render Firewall Config navigation tab when the SOC does not support Firewall', () => {
			const configWithoutFirewallSupport = {
				Soc: 'MAX32690',
				Projects: [
					{
						Description: 'ARM Cortex-M4',
						ExternallyManaged: false,
						FirmwarePlatform: 'zephyr',
						CoreId: 'CM4',
						Name: 'ARM Cortex-M4',
						PluginId: '',
						ProjectId: 'CM4-proj'
					}
				]
			} as unknown as CfsConfig;

			const reduxStore = configurePreloadedStore(
				socMax,
				configWithoutFirewallSupport
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:firewallConfig"]').should(
				'not.exist'
			);
		});
	});

	describe('Signal Routing Unit Navigation', () => {
		it('should render Signal Routing Unit navigation tab when the models peripherals contain SRU', () => {
			const configWithSharcFxCore = {
				Soc: 'ADSP-SC834W',
				Projects: [
					{
						Description: 'SHARC-FX',
						ExternallyManaged: false,
						FirmwarePlatform: 'msdk',
						CoreId: 'FX',
						Name: 'SHARC-FX',
						PluginId: '',
						ProjectId: 'FX-proj'
					}
				]
			} as unknown as CfsConfig;

			const reduxStore = configurePreloadedStore(
				socAdsp,
				configWithSharcFxCore
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:signalRoutingUnit"]').should(
				'exist'
			);
		});

		it('should not render Signal Routing Unit navigation tab when the SoC is not ADSP', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				{} as CfsConfig
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:signalRoutingUnit"]').should(
				'not.exist'
			);
		});
	});

	describe('Clock Config Navigation ADSP gating', () => {
		const cm4Project = configDictWithMsdkFirmware.Projects[0];
		const rvProject = {
			...cm4Project,
			Description: 'RISC-V (RV32)',
			CoreId: 'RV',
			Name: 'RISC-V (RV32)',
			ProjectId: 'RV-proj'
		};

		// Reuses the MAX32690 data model so clock nodes exist, but renames the part to ADSP.
		const adspConfigWithPlatformConfigs = (
			platformConfigs: Array<Record<string, unknown> | undefined>
		) =>
			({
				Soc: 'ADSP-SC834W',
				Projects: [cm4Project, rvProject].map((project, index) => ({
					...project,
					PlatformConfig: platformConfigs[index]
				}))
			}) as unknown as CfsConfig;

		beforeEach(() => {
			resetClockNodes();
		});

		it('should render Clock Config tab for non-ADSP parts without PlatformConfig.ClockConfig', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				configDictWithMsdkFirmware
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:clockconfig"]').should('exist');
		});

		it('should not render Clock Config tab for ADSP parts when PlatformConfig.ClockConfig is missing', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				adspConfigWithPlatformConfigs([undefined, {}])
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:peripherals"]').should('exist');
			cy.get('[data-test="nav-item:clockconfig"]').should(
				'not.exist'
			);
		});

		it('should not render Clock Config tab for ADSP parts when PlatformConfig.ClockConfig is false', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				adspConfigWithPlatformConfigs([
					{ClockConfig: false},
					{ClockConfig: false}
				])
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:peripherals"]').should('exist');
			cy.get('[data-test="nav-item:clockconfig"]').should(
				'not.exist'
			);
		});

		it('should render Clock Config tab for ADSP parts when a later project enables PlatformConfig.ClockConfig', () => {
			const reduxStore = configurePreloadedStore(
				socMax,
				adspConfigWithPlatformConfigs([
					{ClockConfig: false},
					{ClockConfig: true}
				])
			);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:clockconfig"]').should('exist');
		});

		it('should not render Clock Config tab for ADSP parts without clock nodes, even when PlatformConfig.ClockConfig is true', () => {
			const reduxStore = configurePreloadedStore(socAdsp, {
				Soc: 'ADSP-SC834W',
				Projects: [
					{
						Description: 'SHARC-FX',
						ExternallyManaged: false,
						FirmwarePlatform: 'msdk',
						CoreId: 'FX',
						Name: 'SHARC-FX',
						PluginId: '',
						ProjectId: 'FX-proj',
						PlatformConfig: {ClockConfig: true}
					}
				]
			} as unknown as CfsConfig);
			cy.mount(<Navigation />, reduxStore);

			cy.get('[data-test="nav-item:dashboard"]').should('exist');
			cy.get('[data-test="nav-item:clockconfig"]').should(
				'not.exist'
			);
		});
	});
});
