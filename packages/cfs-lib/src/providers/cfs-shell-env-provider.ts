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

import * as fs from "node:fs";
import * as path from "node:path";

import type { ToolInfo } from "../managers/cfs-tool-manager.js";

/**
 * Options for composing a base shell environment.
 */
export interface ShellEnvOptions {
	/** SDK installation path (e.g., CFS install path) */
	sdkPath?: string;
	/** JLink executable path */
	jlinkPath?: string;
	/** Zephyr base directory */
	zephyrBase?: string;
	/** Zephyr SDK/toolchain install directory (resolved via Tool Manager or fallback) */
	zephyrSdkPath?: string;
	/** CMAKE_PREFIX_PATH value */
	cmakePrefixPath?: string;
	/** Path to git-core directory (non-Windows) */
	gitExecPath?: string;
	/** Path to CFSAI tool */
	cfsaiPath?: string;
	/** Directory holding the cfspkg git remote helper; prepended to PATH */
	gitRemoteHelperDir?: string;
	/** Additional environment variables to include */
	additionalEnv?: Record<string, string>;
}

/**
 * Portable shell environment composition for task execution.
 * Zero vscode dependency; usable by both IDE and CLI.
 */
export class CfsShellEnvProvider {
	/**
	 * Computes environment variables from installed tool definitions.
	 *
	 * Iterates tools and performs variable concatenation for the
	 * variables that request it.
	 *
	 * Note that this method does not include existing environment variables from the process,
	 * and since it drops the information about the append flag on the variable definition from
	 * the tool, a consumer of this method needs to decide whether to append all the variables
	 * with ones existing on the process, or overwrite all the existing ones.
	 *
	 * If this is a problem, an optional flag could be added to this method
	 * to indicate whether to merge with the existing process environment or not.
	 */
	public getToolEnvVars(tools: ToolInfo[]): Record<string, string> {
		const env: Record<string, string> = {};

		for (const tool of tools) {
			if (tool.env) {
				for (const envVar of tool.env) {
					if (
						envVar.append === true ||
						typeof envVar.append === "string"
					) {
						const delimiter =
							typeof envVar.append === "string"
								? envVar.append
								: path.delimiter;
						// Note this avoids the delimiter if the env var was set to an empty string.
						env[envVar.name] = env[envVar.name]
							? `${env[envVar.name]}${delimiter}${envVar.value}`
							: (env[envVar.name] = envVar.value);
					} else {
						env[envVar.name] = envVar.value;
					}
				}
			}
		}

		return env;
	}

	/**
	 * Builds the PATH string from tools + SDK + JLink + system PATH.
	 * Tool paths are prepended to the system PATH.
	 */
	public getShellPath(
		tools: ToolInfo[],
		options?: { sdkPath?: string; jlinkPath?: string }
	): string {
		const paths: string[] = [];

		if (options?.jlinkPath) {
			paths.push(options.jlinkPath);
		}

		// Note that this method overwrites the "append" behavior of PATH variables from the tools.
		// This is done in order to preserve legacy behavior, but could potentially be revisited
		// in the future for a simpler and more consistent solution.
		for (const tool of tools) {
			const toolPaths =
				tool.env
					?.filter((e) => e.name === "PATH")
					.map((e) => e.value) ?? [];

			if (toolPaths.length === 0 && tool.variables?.binaryPath) {
				toolPaths.push(tool.variables.binaryPath);
			}
			if (toolPaths.length === 0) {
				// Fallback to 'bin' directory if no paths specified
				toolPaths.push(path.join(tool.path, "bin"));
			}
			paths.push(...toolPaths);
		}

		if (options?.sdkPath) {
			paths.push(options.sdkPath);
		}

		// Note that this is one of the exceptions of the tool variables being appended to
		// process environment instead of overwriting them.
		paths.push(process.env.PATH ?? "");

		return paths.join(path.delimiter);
	}

	/**
	 * Composes the complete base shell environment for task execution.
	 * Includes PATH, tool env vars, and Zephyr/MSDK-specific variables.
	 */
	public getBaseShellEnvironment(
		tools: ToolInfo[],
		options: ShellEnvOptions = {}
	): Record<string, string> {
		const toolEnv = this.getToolEnvVars(tools);
		const pathStr = this.getShellPath(tools, {
			sdkPath: options.sdkPath,
			jlinkPath: options.jlinkPath
		});

		const env: Record<string, string> = {
			...toolEnv,
			PATH: pathStr,
			PYTHON_CMD: "none"
		};

		if (options.zephyrBase) {
			env.ZEPHYR_BASE = options.zephyrBase;
		}

		if (options.cmakePrefixPath) {
			let cmakePrefix = options.cmakePrefixPath;

			// This is another exception of a process environment being appended to the tool environment.
			if (process.env.CMAKE_PREFIX_PATH) {
				cmakePrefix += path.delimiter + process.env.CMAKE_PREFIX_PATH;
			}

			env.CMAKE_PREFIX_PATH = cmakePrefix;
		}

		const resolvedZephyrSdkPath =
			options.zephyrSdkPath ??
			(options.sdkPath &&
			fs.existsSync(path.join(options.sdkPath, "Tools", "zephyr-sdk"))
				? path.join(options.sdkPath, "Tools", "zephyr-sdk")
				: undefined);

		if (resolvedZephyrSdkPath) {
			env.ZEPHYR_SDK_INSTALL_DIR = resolvedZephyrSdkPath;
		}

		if (options.gitExecPath) {
			env.GIT_EXEC_PATH = options.gitExecPath;
		}

		if (options.cfsaiPath) {
			env.CFSAI_PATH = options.cfsaiPath.replace(/\\/g, "/");
		}

		if (options.additionalEnv) {
			this.mergeAdditionalEnv(env, options.additionalEnv);
		}

		// Prepend the cfspkg git remote helper directory so git/west can resolve
		// cfspkg:// URLs. The uniquely named `git-remote-cfspkg` binary is found
		// regardless of position, so ordering relative to other entries is moot.
		if (options.gitRemoteHelperDir) {
			env.PATH = `${options.gitRemoteHelperDir}${path.delimiter}${env.PATH}`;
		}

		return env;
	}

	/**
	 * Merges caller-provided environment variables into the composed shell environment.
	 *
	 * PATH keys are handled case-insensitively and prepended to the composed PATH so
	 * tool, SDK, and JLink path entries remain available for task execution.
	 *
	 * @param env - The composed environment to mutate in place.
	 * @param additionalEnv - Caller-provided environment overrides.
	 */
	private mergeAdditionalEnv(
		env: Record<string, string>,
		additionalEnv: Record<string, string>
	): void {
		for (const [key, value] of Object.entries(additionalEnv)) {
			if (key.toUpperCase() === "PATH") {
				const composedPath = env.PATH;
				env.PATH = composedPath
					? `${value}${path.delimiter}${composedPath}`
					: value;
				continue;
			}

			env[key] = value;
		}
	}
}
