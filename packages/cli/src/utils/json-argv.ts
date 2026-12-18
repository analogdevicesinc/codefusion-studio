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

/**
 * Short boolean flags from `BaseCommand.baseFlags` that oclif lets
 * the user group with others (e.g. `-vj`, `-qfjson`).
 */
const GROUPABLE_BOOLEAN_CHARS = new Set(['j', 'q', 'v']);

/**
 * Checks raw argv for a JSON output request before oclif's flag
 * parser has run, mirroring how oclif parses the base `--format`
 * (`-f`) and deprecated `--json` (`-j`) flags:
 *
 * - `--json`, `--format json`, `--format=json`
 * - `-j`, `-f json`, `-f=json`, `-fjson`
 * - grouped short flags, e.g. `-vj`, `-qfjson`, `-vf json`,
 *   `-vf=json`
 *
 * Arguments after a `--` pass-through separator are ignored.
 *
 * @param argv - Raw command-line arguments.
 * @returns True if JSON output was requested.
 */
export function isJsonRequestedInArgv(argv: string[]): boolean {
  const passThroughIndex = argv.indexOf('--');
  const flagArgs =
    passThroughIndex === -1 ? argv : argv.slice(0, passThroughIndex);

  return flagArgs.some((arg, index) => {
    if (arg === '--json' || arg === '--format=json') return true;
    if (arg === '--format') return flagArgs[index + 1] === 'json';
    if (!arg.startsWith('-') || arg.startsWith('--')) return false;

    return isJsonShortFlagGroup(arg.slice(1), flagArgs[index + 1]);
  });
}

/**
 * Walks a short-flag group (the part after the leading `-`) the way
 * oclif does: boolean chars are consumed one by one, and `f` takes
 * the rest of the group (minus a leading `=`) or the next argument
 * as its value.
 */
function isJsonShortFlagGroup(
  group: string,
  nextArg: string | undefined
): boolean {
  for (let i = 0; i < group.length; i++) {
    const char = group[i];
    if (char === 'j') return true;
    if (char === 'f') {
      const rest = group.slice(i + 1).replace(/^=/, '');
      return (rest === '' ? nextArg : rest) === 'json';
    }
    if (!GROUPABLE_BOOLEAN_CHARS.has(char)) return false;
  }
  return false;
}
