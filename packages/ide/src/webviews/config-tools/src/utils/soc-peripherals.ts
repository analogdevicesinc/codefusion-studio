/**
 *
 * Copyright (c) 2025-2026 Analog Devices, Inc.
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
	ConfigFields,
	ControlCfg,
	FormattedPeripheral,
	FormattedPeripheralSignal,
	Peripheral
} from '../../../common/types/soc';
import {isPinReserved} from './is-pin-reserved';
import {evaluateCondition} from './rpn-expression-resolver';
import {type PeripheralConfig} from '../types/peripherals';
import {getCachedSocPackage} from './soc-pins';
import {computeDefaultValues} from './compute-register-value';
import {getProjectInfoList} from './config';
import type {TNumericBase} from '../../../common/types/errorTypes';
import type {CfsSocDataModel} from 'cfs-types';
import {getTypeBasedDefault} from './control-defaults';
import {formatPeripheralHexValue} from './peripheral';
import {getCollator} from '@common/utils/collation';

let peripheralDict: Record<
	string,
	FormattedPeripheral<FormattedPeripheralSignal>
> = {};

const peripheralList: Array<
	FormattedPeripheral<FormattedPeripheralSignal>
> = [];

let socPeripherals: Peripheral[] = [];
let preallocatedPeripherals: Record<
	string,
	Array<FormattedPeripheral<FormattedPeripheralSignal>>
> = {};

/**
 * Initializes the SoC peripherals.
 * Should be called once at app startup.
 */
export function initializeSocPeripherals(peripherals: Peripheral[]) {
	resetSocPeripherals();

	socPeripherals = peripherals ?? [];
}

export function formatSocPeripheralDictionary(
	socPeripherals: Peripheral[]
) {
	const socPackage = getCachedSocPackage();

	for (const peripheral of socPeripherals) {
		const newPeripheral: FormattedPeripheral<FormattedPeripheralSignal> =
			{
				name: peripheral.Name,
				signals: {},
				description: peripheral.Description,
				security: peripheral.Security ?? 'Any',
				initialization: peripheral.Initialization,
				cores: peripheral.Cores ?? [],
				assignable: peripheral.Assignable ?? true,
				...(peripheral.Preassigned && {
					preassigned: peripheral.Preassigned
				}),
				...(peripheral.Group && {
					group: peripheral.Group
				}),
				...(peripheral.Config && {config: peripheral.Config}),
				...(peripheral.Required && {required: peripheral.Required}),
				...(peripheral.SRU && {
					sru: peripheral.SRU
				})
			};

		if (peripheral.Signals) {
			for (const signal of peripheral.Signals) {
				const newSignal = {
					name: signal.Name,
					description: signal.Description,
					...(signal.Required && {required: signal.Required}),
					pins: [],
					reservedPins: [],
					...(signal.Group && {group: signal.Group})
				};

				newPeripheral.signals[newSignal.name] = newSignal;
			}
		}

		peripheralDict[peripheral.Name] = newPeripheral;
	}

	for (const pin of socPackage?.Pins ?? []) {
		if (!pin.Signals) continue;

		const newPin = {
			Name: pin.Name,
			Label: pin.Label,
			Description: pin.Description,
			Position: pin.Position,
			Signals: pin.Signals
		};

		for (const signal of pin.Signals) {
			const targetSignal =
				peripheralDict[signal.Peripheral ?? '']?.signals[signal.Name];

			if (!targetSignal) continue;

			if (isPinReserved(pin.Name)) {
				targetSignal.reservedPins.push(newPin);
			} else {
				targetSignal.pins.push(newPin);
			}
		}
	}

	return peripheralDict;
}

export function categorizeAllocationsByName(
	allocations: Record<string, Record<string, PeripheralConfig>>
): Map<string, PeripheralConfig> {
	return Object.values(allocations)
		.flatMap(peripherals => Object.values(peripherals))
		.reduce((map, item) => {
			if (map.has(item.name)) {
				const existing = map.get(item.name)!;
				Object.assign(existing.signals, item.signals);
			} else {
				map.set(item.name, {...item, signals: {...item.signals}});
			}

			return map;
		}, new Map<string, PeripheralConfig>());
}

export function filterAvailablePeripherals(
	peripherals: Array<FormattedPeripheral<FormattedPeripheralSignal>>,
	allocations: Record<string, Record<string, PeripheralConfig>>
) {
	const allocationMap = categorizeAllocationsByName(allocations);
	const list = peripherals.flatMap(peripheral => {
		// Scenario with signal grouping
		if (peripheral.assignable) {
			if (allocationMap.get(peripheral.name)) {
				return [];
			}

			return [peripheral];
		}

		// Scenario with no signals, just peripheral
		if (Object.keys(peripheral.signals).length === 0) {
			if (allocationMap.get(peripheral.name)) {
				return [];
			}

			return [peripheral];
		}

		// Scenario with individual signals
		const allocatedSignals = Array.from(allocationMap.values())
			.filter(item => item.name === peripheral.name)
			.flatMap(item => Object.values(item.signals));

		if (
			allocatedSignals.length ===
			Object.keys(peripheral.signals).length
		) {
			return [];
		}

		return [peripheral];
	});

	return list;
}

export function filterAllocatedPeripherals(
	peripherals: Array<FormattedPeripheral<FormattedPeripheralSignal>>,
	allocations: Record<string, Record<string, PeripheralConfig>>
) {
	const allocationMap = categorizeAllocationsByName(allocations);
	const list = peripherals.filter(perihperal =>
		allocationMap.has(perihperal.name)
	);

	return list;
}

export function getPeripheralList() {
	if (peripheralList.length === 0) {
		const dict = getSocPeripheralDictionary();
		peripheralList.push(...Object.values(dict));
	}

	return peripheralList;
}

export function resetSocPeripherals() {
	socPeripherals = [];
	peripheralDict = {};
	preallocatedPeripherals = {};
	peripheralList.splice(0, peripheralList.length);
	preallocatedPeripherals = {};
}

export function getSocPeripheralDictionary() {
	if (Object.keys(peripheralDict).length === 0) {
		peripheralDict = formatSocPeripheralDictionary(socPeripherals);
	}

	return peripheralDict;
}

/**
 * Determines whether the Peripheral Allocation screen should be available.
 *
 * @returns `true` when the data model defines any peripheral without an `Ai` property.
 *           This is because when only Ai peripherals are available, we probably only
 *           defined the peripheral in order to support the Ai Model flow, not really
 *           peripheral config.
 */
export function getIsPeripheralConfigAvailable(): boolean {
	return socPeripherals.some(
		peripheral => peripheral.Ai === undefined
	);
}

/**
 * Retrieves the list of peripherals that are preallocated to a project.
 * Initializes and caches the list if not already present.
 * @returns A record of preallocated peripherals grouped by project ID
 */
export function getPreallocatedPeripherals() {
	if (Object.keys(preallocatedPeripherals).length === 0) {
		const peripherals = getSocPeripheralDictionary();
		const projectInfo = getProjectInfoList();

		Object.values(peripherals).forEach(peripheral => {
			if (peripheral.preassigned) {
				(peripheral.cores ?? []).forEach(core => {
					const projectId =
						projectInfo
							?.filter(project => project.CoreId === core)
							?.find(project => {
								if (peripheral.security === 'Secure') {
									return (
										typeof project.Secure === 'undefined' ||
										project.Secure
									);
								}

								if (peripheral.security === 'Non-Secure') {
									return (
										typeof project.Secure !== 'undefined' &&
										!project.Secure
									);
								}

								return true;
							})?.ProjectId ?? '';

					if (!preallocatedPeripherals[projectId]) {
						preallocatedPeripherals[projectId] = [];
					}

					preallocatedPeripherals[projectId].push(peripheral);
				});
			}
		});
	}

	return preallocatedPeripherals;
}

export function getPeripheralSignals(peripheralName: string) {
	const peripherals = getSocPeripheralDictionary();

	return peripherals[peripheralName]?.signals ?? {};
}

const collator = getCollator('natural');

export function isPeripheralConfigurable(
	peripheral: FormattedPeripheral<FormattedPeripheralSignal>
) {
	return peripheral.cores?.length;
}

export function getConfigurablePeripherals() {
	const list = getPeripheralList();
	const preallocatedPeripherals = getPreallocatedPeripherals();

	const preallocatedPeripheralNames = new Set(
		Object.values(preallocatedPeripherals).flatMap(peripherals =>
			peripherals.map(peripheral => peripheral.name)
		)
	);

	const filteredAndSortedList = list
		.filter(
			item =>
				isPeripheralConfigurable(item) &&
				!preallocatedPeripheralNames.has(item.name)
		)
		.map(peripheral => ({
			...peripheral,
			signals: Object.fromEntries(
				Object.entries(peripheral.signals).sort(([keyA], [keyB]) =>
					collator.compare(keyA, keyB)
				)
			)
		}))
		.sort((a, b) => collator.compare(a.name, b.name));

	return filteredAndSortedList;
}

export function getIsPeripheralSignalRequired(
	peripheral: string,
	signal: string,
	cfg?: Record<string, string>
) {
	const peripherals = getSocPeripheralDictionary();

	const condition =
		peripherals[peripheral]?.signals[signal]?.required;

	// In the data model, the lack of a "Required" property means the signal assignment is not required.
	// However, default to true for GPIO (aka non-grouped) signals, which are required if you assign them.
	// Non configurable peripherals are also not required.
	if (!condition) {
		return (
			peripherals[peripheral] &&
			!peripherals[peripheral]?.assignable &&
			isPeripheralConfigurable(peripherals[peripheral])
		);
	}

	return evaluateCondition(cfg, condition);
}

/**
 * Retrieves the reset values for a given peripheral.
 *
 * @param peripheral - The name of the peripheral.
 * @returns A record of configuration values for the peripheral.
 */
export function getPeripheralSocConfig(peripheral: string) {
	const peripherals = getSocPeripheralDictionary();
	const targetPeripheral = peripherals[peripheral];

	if (targetPeripheral?.config) {
		return targetPeripheral.config;
	}

	return {};
}

/**
 * Computes a flattened configuration object from a nested peripheral configuration.
 *
 * @param peripheralId - The name of the peripheral
 * @returns A flattened record of configuration values grouped by category
 */
export function computePeripheralResetValues(
	peripheralId: string,
	availableControls: ControlCfg[]
) {
	let peripheralSocConfig = getPeripheralSocConfig(peripheralId);

	// Filter config values based on available controls
	if (availableControls?.length) {
		peripheralSocConfig = Object.entries(
			peripheralSocConfig
		).reduce<ConfigFields>((acc, [key, value]) => {
			if (availableControls.some(control => control.Id === key)) {
				acc[key] = value;
			}

			return acc;
		}, {});
	}

	const computedDefaultValues = computeDefaultValues(
		peripheralSocConfig,
		availableControls
	);

	// For plugin options, the default value is not always provided by SoC.
	// If the control has a "Hint" property, use that value instead.
	if (availableControls?.length) {
		availableControls.forEach(control => {
			const defaultValue =
				control.Default !== undefined && control.Default !== null
					? String(control.Default)
					: (control.Hint ??
						computedDefaultValues[control.Id] ??
						getTypeBasedDefault(control));

			computedDefaultValues[control.Id] =
				control.NumericBase === 'Hexadecimal' && defaultValue === '0'
					? formatPeripheralHexValue(0)
					: defaultValue;
		});
	}

	return computedDefaultValues;
}

/**
 * It covers a corner case for `MISC` peripheral, which is not configurable, but it is assigned to the project
 * because we need to store the config, which in the .cfsconfig file is stored in the peripheral.
 * @param projectId - The ID of the project to filter preallocated peripherals.
 * @param allocations - The record of peripheral allocations to filter.
 * @return A filtered record of peripheral allocations that are either configurable or preallocated to the project.
 */
export function filterOutNonConfigurableAllocations(
	projectId: string,
	allocations: Record<string, PeripheralConfig>
) {
	const configurablePeripherals = getConfigurablePeripherals();
	const preallocatedPeripherals = getPreallocatedPeripherals();

	return Object.fromEntries(
		Object.entries(allocations ?? {}).filter(([peripheralName]) => {
			const isPeripheralConfigurable = configurablePeripherals.some(
				item => item.name === peripheralName
			);
			const isPreassigned =
				preallocatedPeripherals[projectId]?.some(
					preallocatedPeripheral =>
						preallocatedPeripheral.name === peripheralName
				) ?? false;

			return isPeripheralConfigurable || isPreassigned;
		})
	);
}

/**
 * Builds a numeric base mapping from data model control configurations
 * @param controls - Array of data model control configurations (can be undefined)
 * @returns - Record mapping control IDs to their numeric bases
 */
export function buildNumericBaseMapFromSoc(
	controls: CfsSocDataModel['Controls'][string] | undefined
): Record<string, TNumericBase> {
	const numericBase: Record<string, TNumericBase> = {};

	controls?.forEach(control => {
		if (control.NumericBase) {
			numericBase[control.Id] = control.NumericBase as TNumericBase;
		}
	});

	return numericBase;
}

/**
 * Gets configuration format from data model control configurations
 * @param controls - Array of data model control configurations (can be undefined)
 * @returns - Configuration format object or undefined
 */
export function getConfigFormatFromSocControls(
	controls: CfsSocDataModel['Controls'][string] | undefined
): PeripheralConfig['configFormat'] | undefined {
	const numericBase = buildNumericBaseMapFromSoc(controls);

	return Object.keys(numericBase).length > 0
		? {numericBase}
		: undefined;
}
