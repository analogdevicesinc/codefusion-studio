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

import type { Task } from "cfs-types";

/**
 * Returns the platform-specific override (`windows`, `osx` or `linux`) of a
 * task that applies to the current OS.
 *
 * @param taskDefinition - The task definition to extract the override from
 * @returns The override for the current OS, or undefined if there is none
 */
export function getPlatformOverride(
	taskDefinition: Task.Definition
): Task.PlatformOverride | undefined {
	switch (process.platform) {
		case "win32":
			return taskDefinition.windows;
		case "darwin":
			return taskDefinition.osx;
		case "linux":
			return taskDefinition.linux;
		default:
			return undefined;
	}
}

/**
 * Resolves the platform-specific command for the current OS.
 *
 * Checks taskDefinition.command first (an empty string is treated as not
 * set), then falls back to platform-specific overrides (windows, osx,
 * linux).
 *
 * @param taskDefinition - The task definition to extract command from
 * @returns The resolved command string, or undefined if no command is available
 */
export function getCommandForPlatform(
	taskDefinition: Task.Definition
): string | undefined {
	// An empty base command counts as absent: standard tasks.json discovery
	// sets `command: ''` for tasks that only define OS-specific commands.
	if (taskDefinition.command) {
		return taskDefinition.command;
	}

	return getPlatformOverride(taskDefinition)?.command;
}

/**
 * Converts task args into a string array suitable for shell execution.
 *
 * cfs.tasks.json allows unknown args payloads, but shell execution
 * requires a string array. Non-string values are stringified to preserve
 * user intent while keeping execution resilient.
 *
 * @param args - The raw args value from Task.Definition
 * @returns A string array of args, or undefined if args is not an array
 */
export function normalizeTaskArgs(
	args: unknown
): readonly string[] | undefined {
	if (!Array.isArray(args)) {
		return undefined;
	}

	return args.map((arg) => String(arg));
}

/**
 * Quotes a single task argument so embedded spaces and shell
 * metacharacters survive being appended to a command line that is handed
 * to a shell as one string.
 *
 * Quoting is specific to the default task shells: cmd.exe on Windows and
 * POSIX sh/bash/zsh elsewhere. Arguments that need no quoting are returned
 * unchanged.
 *
 * @remarks
 * On POSIX the arg is single-quoted, which neutralizes every shell
 * expansion (`$(...)`, backticks, `$VAR`). On Windows, `%VAR%` expansion by
 * cmd.exe is active regardless of quoting and is not neutralized. The
 * quoting does not apply to a shell configured through a task's
 * `options.shell` (e.g. PowerShell).
 *
 * Variables the host expands later (e.g. VS Code's `${workspaceFolder}`) are
 * not visible to this function as values. On POSIX such a placeholder is
 * quoted because it contains `$`; on Windows a `${` is treated as a quoting
 * trigger for the same reason, so a value containing spaces stays a single
 * argument after expansion.
 *
 * @param arg - The argument value. Variables that the host expands after
 * quoting may still be present as `${...}` placeholders.
 * @returns The argument, quoted only when necessary
 */
export function quoteShellArg(arg: string): string {
	if (process.platform === "win32") {
		if (arg === "") {
			return '""';
		}

		// cmd.exe: double-quote when whitespace or metacharacters are
		// present, escaping embedded double quotes by doubling them and
		// doubling trailing backslashes so they don't escape the closing quote.
		// An unresolved `${...}` placeholder is also quoted: the host (VS Code)
		// expands it after quoting, and the value (e.g. a workspace path) may
		// contain spaces.
		if (!/[\s"&|<>^()]|\$\{/.test(arg)) {
			return arg;
		}

		// Find the trailing run of backslashes by scanning from the end. A
		// regex such as /\\+$/ takes quadratic time on long backslash runs.
		let bodyEnd = arg.length;

		while (bodyEnd > 0 && arg[bodyEnd - 1] === "\\") {
			bodyEnd--;
		}

		const body = arg.slice(0, bodyEnd).replace(/"/g, '""');
		const trailingBackslashes = arg.slice(bodyEnd).repeat(2);

		return `"${body}${trailingBackslashes}"`;
	}

	if (arg === "") {
		return "''";
	}

	// POSIX sh: single-quote anything outside a known-safe set, escaping
	// any embedded single quotes.
	return /[^\w@%+=:,./-]/.test(arg)
		? `'${arg.replace(/'/g, `'\\''`)}'`
		: arg;
}
