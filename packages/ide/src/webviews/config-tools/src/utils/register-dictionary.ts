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
import type {Register, RegisterDictionary} from '@common/types/soc';

export let registers: Register[] | undefined;
export let registerDictionary: RegisterDictionary[] = [];

function populateRegisterDictionary(
	registers: Register[]
): RegisterDictionary[] {
	return registers.map(register => ({
		name: register.Name,
		description: register.Description,
		address: register.Address,
		reset: register.Fields.reduce(
			(acc, field) =>
				acc + (field.Reset as number) * 2 ** field.Position,
			0
		),
		size: register.Size,
		fields: register.Fields.map((field, fieldIdx) => ({
			id: `${field.Name}-${fieldIdx}`,
			name: field.Name,
			description: field.Description,
			documentation: field.Documentation,
			position: field.Position,
			length: field.Length,
			reset: field.Reset,
			access: field.Access,
			enumVals: field.Enum?.map((enumVal, enumValIdx) => ({
				id: `${enumVal.Name}-${enumValIdx}`,
				name: enumVal.Name,
				description: enumVal.Description,
				value: enumVal.Value,
				documentation: enumVal.Documentation
			}))
		}))
	}));
}

/**
 * Initializes the register dictionary with the provided registers.
 * Should be called once at app startup.
 */
export function initializeRegisterDictionary(
	registersData: Register[] | undefined
) {
	resetRegisterDictionary();

	registers = registersData;

	registerDictionary = Array.isArray(registers)
		? populateRegisterDictionary(registers)
		: [];
}

// Function to get registerDictionary, with fallback to localStorage
export function getRegisterDictionary() {
	if (registerDictionary.length === 0) {
		registerDictionary = populateRegisterDictionary(registers ?? []);
	}

	return registerDictionary;
}

export function getRegisterDetails(registerName: string | undefined) {
	const registers = getRegisterDictionary();

	return registers.find(register => register.name === registerName);
}

/**
 * Determines whether the Registers screen should be available.
 *
 * @returns `true` when the data model defines any registers.
 */
export function getIsRegistersAvailable(): boolean {
	return getRegisterDictionary().length > 0;
}

export function resetRegisterDictionary() {
	registers = undefined;
	registerDictionary = [];
}
