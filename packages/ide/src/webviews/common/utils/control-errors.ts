/**
 *
 * Copyright (c) 2024-2026 Analog Devices, Inc.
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
	ControlErrorTypes,
	NodeErrorTypes
} from '../types/errorTypes';

export const controlErrorTypes: Record<string, ControlErrorTypes> = {
	integer: 'INVALID_INTEGER',
	text: 'INVALID_TEXT',
	minVal: 'INVALID_MIN_VAL',
	maxVal: 'INVALID_MAX_VAL',
	increment: 'INVALID_INCREMENT'
};

export const nodeErrorTypes: Record<string, NodeErrorTypes> = {
	...controlErrorTypes,
	highComputedValue: 'HIGH_COMPUTED_VALUE',
	lowComputedValue: 'LOW_COMPUTED_VALUE',
	highInputValue: 'HIGH_INPUT_VALUE',
	lowInputValue: 'LOW_INPUT_VALUE',
	unconfiguredValue: 'UNCONFIGURED_VALUE'
};

export function generateControlErrorMessage(
	errorType: ControlErrorTypes,
	minVal?: string | number | undefined,
	maxVal?: string | number | undefined,
	increment?: string | number | undefined
) {
	switch (errorType) {
		case nodeErrorTypes.integer:
			return 'Invalid input type';
		case nodeErrorTypes.text:
			return 'Invalid format for field';
		case nodeErrorTypes.minVal:
			checkMinMaxValues(minVal, maxVal);

			return `Value is lower than the allowed range ${minVal} to ${maxVal}`;
		case nodeErrorTypes.maxVal:
			checkMinMaxValues(minVal, maxVal);

			return `Value exceeds the range ${minVal} to ${maxVal}`;
		case nodeErrorTypes.increment:
			checkIncrementValue(increment);

			return `Value is not a multiple of ${String(increment)} from minimum value`;
		default:
			console.error('Invalid error type provided');

			return 'Unknown error';
	}
}

function checkMinMaxValues(
	minVal: string | number | undefined,
	maxVal: string | number | undefined
) {
	if (!minVal || !maxVal) {
		console.error(
			'Minimum and maximum values are required to generate the error message for min val error type'
		);

		return 'invalid min and max values';
	}
}

function checkIncrementValue(increment: string | number | undefined) {
	if (!increment) {
		console.error(
			'Increment value is required to generate the error message for increment error type'
		);

		return 'invalid increment value';
	}
}
