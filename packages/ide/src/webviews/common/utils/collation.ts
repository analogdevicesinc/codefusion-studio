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

const COLLATOR_PRESETS = {
	/** Numeric-aware, ignores case and accents (PT2 before PT10). */
	natural: {numeric: true, sensitivity: 'base'}
} as const satisfies Record<string, Intl.CollatorOptions>;

export type CollatorPreset = keyof typeof COLLATOR_PRESETS;

const collators = new Map<string, Intl.Collator>();

/**
 * Returns a shared collator for the given preset. Instances are cached per
 * preset and locale; omit the locale to use the runtime default.
 *
 * @param preset - Name of the collation options to use.
 * @param locale - Optional BCP 47 locale tag, e.g. `en-US`.
 * @returns The cached `Intl.Collator` instance.
 */
export function getCollator(
	preset: CollatorPreset,
	locale?: string
): Intl.Collator {
	const key = `${preset}:${locale ?? ''}`;
	let collator = collators.get(key);

	if (!collator) {
		collator = new Intl.Collator(locale, COLLATOR_PRESETS[preset]);
		collators.set(key, collator);
	}

	return collator;
}
