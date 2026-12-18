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

import {Errors, Hook} from '@oclif/core';

/** Shells for which `cfsutil autocomplete` can set up completion. */
export const SUPPORTED_AUTOCOMPLETE_SHELLS = [
  'bash',
  'zsh',
  'powershell'
] as const;

/** Warning shown with the PowerShell setup instructions. */
export const POWERSHELL_VERSION_WARNING =
  'PowerShell autocomplete requires PowerShell 7 or later. Windows PowerShell 5.1 is not supported.';

// Commands of @oclif/plugin-autocomplete that depend on the shell.
const AUTOCOMPLETE_COMMANDS = new Set([
  'autocomplete',
  'autocomplete:script'
]);

/**
 * Normalizes the name of a shell the way the autocomplete plugin does:
 * a path ending in `\bash.exe` (Git Bash on Windows) counts as `bash`.
 *
 * @param shell - Shell name or path, as given by the user or detected by oclif.
 * @returns The normalized shell name.
 */
export function normalizeShell(shell: string): string {
  return shell.endsWith('\\bash.exe') ? 'bash' : shell;
}

/**
 * Determines the shell an autocomplete command is run for: the first
 * positional argument if there is one, otherwise the detected shell.
 *
 * @param argv - Arguments passed to the command.
 * @param detectedShell - Shell detected by oclif, if any.
 * @returns The shell, or `undefined` if it can't be determined.
 */
function resolveShell(
  argv: string[],
  detectedShell: string | undefined
): string | undefined {
  const explicit = argv.find((arg) => !arg.startsWith('-'));
  const shell = explicit ?? detectedShell;
  return shell ? normalizeShell(shell) : undefined;
}

/**
 * Rejects `cfsutil autocomplete` and `cfsutil autocomplete script` for
 * shells other than bash, zsh, and PowerShell. The autocomplete plugin
 * doesn't report an unsupported shell when it's detected automatically,
 * and `autocomplete script` would print a line that is invalid for that
 * shell, which users append to their shell configuration.
 *
 * For PowerShell, `cfsutil autocomplete` warns that PowerShell 7 or later
 * is required. The generated completion script uses PowerShell 7 syntax,
 * but the version can't be detected, so every PowerShell user is
 * reminded. `autocomplete script` doesn't warn: its stdout is captured
 * into the user's profile, and stderr would show up as an error in
 * Windows PowerShell.
 *
 * Refreshing the cache (`--refresh-cache`) doesn't depend on the shell,
 * so it is always allowed.
 */
const hook: Hook<'prerun'> = async function (options) {
  const commandId = options.Command?.id;
  if (!commandId || !AUTOCOMPLETE_COMMANDS.has(commandId)) {
    return;
  }

  const argv = options.argv ?? [];
  if (argv.includes('--refresh-cache') || argv.includes('-r')) {
    return;
  }

  const shell = resolveShell(argv, options.config?.shell);
  if (shell === undefined) {
    // Without a detectable shell the plugin reports a missing argument.
    return;
  }

  if (
    (SUPPORTED_AUTOCOMPLETE_SHELLS as readonly string[]).includes(
      shell
    )
  ) {
    if (shell === 'powershell' && commandId === 'autocomplete') {
      this.warn(POWERSHELL_VERSION_WARNING);
    }

    return;
  }

  Errors.error(
    `Shell '${shell}' isn't supported. Supported shells: ${SUPPORTED_AUTOCOMPLETE_SHELLS.join(', ')}.`
  );
};

export default hook;
