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

import type { SocControl } from "./cfs-soc-data-model.js";

/**
 * Reference to an existing SoC control by ID.
 */
export interface CfsControlRef {
	/**
	 * ID of the SoC control
	 */
	Id: string;

	/**
	 * Only apply to SoCs whose name matches this regex
	 */
	partRegexp?: string;
}

/**
 * SoC control added or modified by a plugin.
 */
export type CfsOverrideSocControl = SocControl & {
	/**
	 * Only apply to SoCs whose name matches this regex
	 */
	partRegexp?: string;
};

/**
 * New default value for an existing SoC control.
 */
export interface CfsDefaultOverride extends CfsControlRef {
	/**
	 * Default value to use instead of the data model default
	 */
	Value: string | number;
}

/**
 * Plugin directive that changes the SoC controls shown in the config tools.
 */
export interface CfsControlDirective {
	/**
	 * Keep only these controls. When set, `removedControls` is ignored.
	 */
	supportedControls?: CfsControlRef[];

	/**
	 * Remove these controls
	 */
	removedControls?: CfsControlRef[];

	/**
	 * Add these controls (marked with `PluginOption: true`)
	 */
	addedControls?: CfsOverrideSocControl[];

	/**
	 * Override fields of existing controls by ID (enum values are merged)
	 */
	modifiedControls?: CfsOverrideSocControl[];

	/**
	 * Change only the default value of existing controls
	 */
	defaultOverrides?: CfsDefaultOverride[];
}

/**
 * Control directives keyed by a regex on the control namespace or clock node
 * name. Keys are anchored (`^key$`), so `"UART\\d+"` matches `UART0`, `UART1`, ….
 */
export type CfsControlDirectiveRecord = Record<
	string,
	CfsControlDirective
>;
