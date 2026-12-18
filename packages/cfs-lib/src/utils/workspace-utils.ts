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

import { existsSync, readdirSync, readFileSync } from "fs";
import { parse as parseJsonc } from "jsonc-parser";
import path from "node:path";

import { isZephyrFirmwarePlatform } from "../providers/platform-constants.js";
import { ZephyrTaskStrategy } from "../providers/zephyr-task-strategy.js";

export function findWorkspaceConfigFile(
	workspacePath: string
): string | undefined {
	// Search up for the workspace-level .cfs folder (identified by .cfsworkspace);
	// project-level .cfs folders only hold .cfsdependencies and must be skipped.
	let currentPath = workspacePath;

	while (
		!existsSync(path.join(currentPath, ".cfs", ".cfsworkspace"))
	) {
		const parentPath = path.dirname(currentPath);
		if (parentPath === currentPath) {
			// Reached the root without finding a workspace-level .cfs folder
			throw new Error(
				`Error loading serial port settings from ${workspacePath}. Please ensure this is a valid workspace folder.`
			);
		}

		currentPath = parentPath;
	}

	const cfsconfigFile = readdirSync(
		path.join(currentPath, ".cfs")
	).find((f) => f.endsWith(".cfsconfig"));

	if (!cfsconfigFile) {
		return undefined; // no config file found
	}

	return path.join(currentPath, ".cfs", cfsconfigFile);
}

/**
 * Finds the nearest CFS workspace root (the directory containing
 * `.cfs/.cfsworkspace`) at or above the supplied directory.
 *
 * @param startPath - The directory to start searching from.
 * @returns The workspace root, or `undefined` when there is none.
 */
function findCfsWorkspaceRoot(startPath: string): string | undefined {
	let currentPath = startPath;

	while (
		!existsSync(path.join(currentPath, ".cfs", ".cfsworkspace"))
	) {
		const parentPath = path.dirname(currentPath);
		if (parentPath === currentPath) {
			return undefined;
		}

		currentPath = parentPath;
	}

	return currentPath;
}

/**
 * Checks whether a project folder is a Zephyr project: either the
 * `cfs.project.firmwarePlatform` setting in its `.vscode/settings.json`
 * is Zephyr, or it has the Zephyr project markers detected by
 * {@link ZephyrTaskStrategy}.
 *
 * @param projectPath - The project folder to check.
 * @returns `true` when the folder is a Zephyr project.
 */
export function isZephyrProject(projectPath: string): boolean {
	if (new ZephyrTaskStrategy().detectsWorkspace(projectPath)) {
		return true;
	}

	try {
		const settings = parseJsonc(
			readFileSync(
				path.join(projectPath, ".vscode", "settings.json"),
				"utf8"
			)
		) as Record<string, unknown> | undefined;

		return isZephyrFirmwarePlatform(
			settings?.["cfs.project.firmwarePlatform"]
		);
	} catch {
		// Missing or unreadable settings: not a Zephyr project
		return false;
	}
}

/**
 * Checks whether the CFS workspace containing the supplied directory has at
 * least one Zephyr project (see {@link isZephyrProject}). When the directory
 * is not inside a CFS workspace, the directory itself is checked as a project
 * folder.
 *
 * @param folderPath - A workspace root or project folder of a CFS workspace.
 * @returns `true` when the workspace contains a Zephyr project.
 */
export function hasZephyrProject(folderPath: string): boolean {
	const resolvedPath = path.resolve(folderPath);
	const workspaceRoot = findCfsWorkspaceRoot(resolvedPath);

	if (!workspaceRoot) {
		return isZephyrProject(resolvedPath);
	}

	try {
		return readdirSync(workspaceRoot, { withFileTypes: true }).some(
			(entry) =>
				entry.isDirectory() &&
				entry.name !== ".cfs" &&
				isZephyrProject(path.join(workspaceRoot, entry.name))
		);
	} catch {
		// Unreadable workspace root: treat as having no Zephyr project
		return false;
	}
}
