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

import type { CfsFileMap } from "./cfs-file-map.js";

/**
 * Features a CFS plugin can provide, keyed by feature scope.
 *
 * @remarks
 * Every feature is optional: a plugin declares only the scopes it supports.
 *
 * The SoC control scopes (`memory`, `peripheral`, `pinConfig`,
 * `clockConfig`, `dfg`) are typed `never`: they are valid feature scopes,
 * but a plugin declares their control directives in the top-level
 * `properties` of `CfsPluginInfo`, not in `features`.
 */
export type CfsFeatures = Partial<{
	/** Workspace generation */
	workspace: CfsTemplateFeature;

	/** Project generation */
	project: CfsTemplateFeature;

	/** Code generation */
	codegen: CfsTemplateFeature;

	/** Memory allocation */
	memory: never;

	/** Peripheral configuration */
	peripheral: never;

	/** Pin configuration */
	pinConfig: never;

	/** Clock configuration */
	clockConfig: never;

	/** Data flow gasket configuration */
	dfg: never;

	/** AI model profiling for workspace generation */
	aiprof: CfsAiProfFeature;
}>;

/**
 * Feature scope relating to different aspects of CFS plugin functionality.
 *
 * @remarks
 * This is a union type (not an enum) to avoid generating runtime code.
 * Use string literals directly: 'workspace', 'project', 'codegen', etc.
 */
export type CfsFeatureScope = keyof CfsFeatures;

/**
 * Feature that generates output from files and Eta templates.
 */
export interface CfsTemplateFeature {
	/**
	 * Files to copy over as-is
	 */
	files: CfsFileMap[];

	/**
	 * Templates to copy then run through the Eta template engine
	 */
	templates: CfsFileMap[];
}

/**
 * Feature that enables AI model profiling and the workspace from model flow.
 */
export interface CfsAiProfFeature {
	/**
	 * Model file types the plugin can profile (e.g. ".tflm")
	 */
	supportedModelTypes?: string[];
}
