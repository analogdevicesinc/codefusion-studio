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

/**
 * Returns a copy of the SoC data model that keeps only the named peripherals,
 * dropping pin signals that reference any other peripheral.
 *
 * @param soc - The source SoC data model.
 * @param peripheralNames - Names of the peripherals to keep.
 * @returns The reduced SoC data model.
 */
export function withOnlyPeripherals(
	soc: Soc,
	peripheralNames: string[]
): Soc {
	const keep = new Set(peripheralNames);

	return {
		...soc,
		Peripherals: soc.Peripherals.filter(peripheral =>
			keep.has(peripheral.Name)
		),
		Packages: soc.Packages.map(pkg => ({
			...pkg,
			Pins: pkg.Pins.map(pin => ({
				...pin,
				Signals: pin.Signals?.filter(signal =>
					keep.has(signal.Peripheral ?? '')
				)
			}))
		}))
	};
}

/**
 * Returns a copy of the SoC data model with an `Ai` property added to the named peripherals.
 *
 * @param soc - The source SoC data model.
 * @param peripheralNames - Names of the peripherals to mark; all peripherals when omitted.
 * @returns The updated SoC data model.
 */
export function withAiPeripherals(
	soc: Soc,
	peripheralNames?: string[]
): Soc {
	return {
		...soc,
		Peripherals: soc.Peripherals.map(peripheral =>
			!peripheralNames || peripheralNames.includes(peripheral.Name)
				? {...peripheral, Ai: {}}
				: peripheral
		)
	};
}
