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

import type { CfsConfig, CfsWorkspace } from "cfs-types";

/**
 * A plugin that has to be available, identified by its ID and an
 * optional version or semver range (latest if undefined).
 */
export interface RequiredPlugin {
	id: string;
	version: string | undefined;
}

/**
 * Treat a missing version and the string "undefined" as "any version".
 * @param version - The version or range as stored in a workspace
 * @returns The version or range, or undefined for the latest version
 */
export function normalizePluginVersion(
	version?: string
): string | undefined {
	return !version || version === "undefined" ? undefined : version;
}

/**
 * Get the project plugins that `CfsPluginManager.generateWorkspace()`
 * resolves for a workspace. Disabled projects are skipped, except for
 * the first primary project, whose plugin always configures the system.
 * Project plugins resolve by SoC and package only, so use
 * `CfsPluginManager.buildSocContext(soc, package, undefined)` to
 * validate them with `CfsPluginManager.validatePluginAvailability()`.
 * @param cfsWorkspace - The workspace that is about to be generated
 * @returns The plugins the workspace's projects require
 */
export function getRequiredWorkspacePlugins(
	cfsWorkspace: CfsWorkspace
): RequiredPlugin[] {
	const projects = cfsWorkspace.projects ?? [];
	// Like generateWorkspace(), only the first primary project counts
	const primaryProject = projects.find(
		(project) => project.isPrimary
	);

	return projects
		.filter(
			(project) =>
				project.pluginId &&
				(project.isEnabled || project === primaryProject)
		)
		.map((project) => ({
			id: project.pluginId as string,
			version: normalizePluginVersion(project.pluginVersion)
		}));
}

/**
 * Get the project plugins a configuration requires. Projects without
 * a plugin and externally managed projects are skipped.
 * @param cfsConfig - The configuration to get the plugins from
 * @returns The plugins the configuration's projects require
 */
export function getRequiredConfigPlugins(
	cfsConfig: CfsConfig
): RequiredPlugin[] {
	return cfsConfig.Projects.filter(
		(project) =>
			project.PluginId &&
			project.PluginId.trim() !== "" &&
			!project.ExternallyManaged
	).map((project) => ({
		id: project.PluginId,
		version: project.PluginVersion
	}));
}
