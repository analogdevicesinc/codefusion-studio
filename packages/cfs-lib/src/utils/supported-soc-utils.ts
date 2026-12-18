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

// Kept free of Node imports so webviews can use it too.

import type { CfsPluginInfo, CfsSocInfo } from "cfs-types";
import { caseInsensitiveCompare } from "./string-utils.js";

export type SupportedSocContext = {
	name: string;
	package?: string;
	board?: string;
	core?: string;
};

/**
 * Check whether a single supportedSocs entry matches
 * the given SoC context. Encapsulates the matching
 * rules (including the MAX32675C TQFN/LGA backward
 * compatibility workaround) so they live in one place.
 * @param entry - A supportedSocs entry from a plugin manifest
 * @param context - The SoC context to match against
 * @returns true if the entry satisfies the context
 */
export function matchesSocEntry(
	entry: CfsSocInfo,
	context: SupportedSocContext
): boolean {
	const nameMatches = caseInsensitiveCompare(
		entry.name,
		context.name
	);

	const packageMatches =
		!context.package ||
		caseInsensitiveCompare(entry.package, context.package) ||
		// Backwards compatibility: MAX32675C plugins declaring
		// TQFN match a requested package of LGA.
		(caseInsensitiveCompare(entry.name, "max32675c") &&
			caseInsensitiveCompare(entry.package, "tqfn") &&
			caseInsensitiveCompare(context.package, "lga"));

	// If no board requested, then any board entry will do.
	// If entry has no board, assume it applies to all boards.
	const boardMatches =
		!context.board ||
		!entry.board ||
		caseInsensitiveCompare(entry.board, context.board);

	const coreMatches =
		!context.core ||
		!Array.isArray(entry.cores) ||
		entry.cores.some((c) => caseInsensitiveCompare(c, context.core));

	return nameMatches && packageMatches && boardMatches && coreMatches;
}

/**
 * Find the plugin's supportedSocs entry matching the given SoC context.
 * @param plugin - The plugin to search
 * @param context - The SoC context to match against
 * @returns The first matching entry, or undefined if none match
 */
export function findSupportedSoc(
	plugin: Pick<CfsPluginInfo, "supportedSocs">,
	context: SupportedSocContext
): CfsSocInfo | undefined {
	return plugin.supportedSocs?.find((entry) =>
		matchesSocEntry(entry, context)
	);
}

/**
 * Get the path portion of a model file reference. URLs are parsed so
 * their query string and fragment are dropped; anything else (or a
 * URL that fails to parse) is treated as a plain file path.
 * Only strings containing "://" are parsed as URLs, because `URL`
 * would otherwise accept Windows drive paths such as `C:\model.tflite`
 * with `c:` as the scheme.
 * @param modelFile - Path or URL of the model file
 * @returns The path of the model file
 */
function getModelFilePath(modelFile: string): string {
	if (modelFile.includes("://")) {
		try {
			return new URL(modelFile).pathname;
		} catch {
			// Not a valid URL, treat it as a file path.
		}
	}

	return modelFile;
}

/**
 * Check whether a plugin can handle the given AI model file.
 * Plugins that don't declare `aiprof.supportedModelTypes` accept any
 * model; otherwise the model file must end with one of the declared
 * extensions (case-insensitive, leading dot optional).
 * @param plugin - The plugin to check
 * @param modelFile - Path or URL of the model file
 * @returns true if the plugin supports the model file
 */
export function supportsModelFile(
	plugin: Pick<CfsPluginInfo, "features">,
	modelFile: string
): boolean {
	const supportedTypes = plugin.features?.aiprof?.supportedModelTypes;

	if (!supportedTypes) {
		return true;
	}

	const fileName = getModelFilePath(modelFile).toLowerCase();

	return supportedTypes.some((type) => {
		const extension = type.toLowerCase();
		return fileName.endsWith(
			extension.startsWith(".") ? extension : `.${extension}`
		);
	});
}
