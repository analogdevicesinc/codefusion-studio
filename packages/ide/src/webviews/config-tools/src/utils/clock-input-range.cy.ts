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

import type {
	ClockNode,
	ClockNodesDictionary
} from '@common/types/soc';
import {nodeErrorTypes} from '@common/utils/control-errors';
import {initializeClockNodes} from './clock-nodes';
import {evaluateClockNode} from './clock-evaluation';
import {
	generateOutputValueErrorString,
	getCurrentNodeError
} from './node-error';
import {clockFrequencyDictionary} from './rpn-expression-resolver';

const pllNode: ClockNode = {
	Name: 'PLL',
	Description: 'PLL',
	Type: 'Divider',
	Signpost: '',
	Inputs: [
		{Name: 'MAIN_CLK', MinimumValue: 1024000, MaximumValue: 49152000}
	],
	Outputs: [{Name: 'PLL_CLK', Description: 'PLL', Value: '40000000'}]
};

const clockConfig: ClockNodesDictionary = {
	PLL: {Name: 'PLL', controlValues: {}}
};

const globalConfig = {
	clockconfig: clockConfig,
	pinconfig: {},
	peripheralconfig: {}
};

const setFrequencies = (mainClk: number) => {
	clockFrequencyDictionary.MAIN_CLK = mainClk;
	clockFrequencyDictionary.PLL_CLK = 40000000;

	return {...clockFrequencyDictionary};
};

describe('Clock node input frequency range', () => {
	before(() => {
		initializeClockNodes([pllNode]);
	});

	beforeEach(() => {
		localStorage.setItem('pluginControls:', '{}');
	});

	const cases = [
		{
			label: 'above maximum',
			freq: 60000000,
			errorType: nodeErrorTypes.highInputValue,
			message: '60000000 (Max 49152000)'
		},
		{
			label: 'below minimum',
			freq: 1000,
			errorType: nodeErrorTypes.lowInputValue,
			message: '1000 (Min 1024000)'
		}
	];

	cases.forEach(({label, freq, errorType, message}) => {
		it(`reports an error when the input is ${label}`, () => {
			const status = evaluateClockNode({
				nodeName: 'PLL',
				nodeCondition: undefined,
				clockConfig,
				computedFrequencies: setFrequencies(freq),
				globalConfig
			});

			expect(status).to.include({
				hasError: true,
				errorType,
				errorKey: 'MAIN_CLK'
			});

			const nodeError = getCurrentNodeError(
				clockConfig.PLL,
				() => true
			);

			expect(nodeError).to.deep.equal(['MAIN_CLK', errorType]);
			expect(
				generateOutputValueErrorString(nodeError!, clockConfig.PLL)
			).to.equal(message);
		});
	});

	it('reports no error when the input is within range', () => {
		const status = evaluateClockNode({
			nodeName: 'PLL',
			nodeCondition: undefined,
			clockConfig,
			computedFrequencies: setFrequencies(24576000),
			globalConfig
		});

		expect(status.hasError).to.equal(false);
		expect(getCurrentNodeError(clockConfig.PLL, () => true)).to.equal(
			undefined
		);
	});
});
