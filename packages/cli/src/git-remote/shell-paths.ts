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
 * Converts a directory path into the form used inside a double-quoted
 * bash/zsh string that is prepended to `PATH`.
 *
 * A Windows path (drive letter or UNC prefix) gets forward slashes, and
 * a drive prefix such as `C:/` becomes `/c/` (Git Bash form), because
 * bash splits `PATH` at every colon and would otherwise treat `C` and
 * `/dir` as two entries. A POSIX path is left as it is, since a backslash
 * is a valid character in a directory name there.
 * Characters that are special inside double quotes, including the
 * backslash, are escaped.
 *
 * @param dirPath Absolute directory path as reported by Node.js.
 * @returns The path, ready to be embedded in `export PATH="...:$PATH"`.
 */
export function toPosixShellPath(dirPath: string): string {
  const isWindowsPath = /^(?:[A-Za-z]:[\\/]|\\\\)/.test(dirPath);
  const normalizedPath = isWindowsPath
    ? dirPath
        .replaceAll('\\', '/')
        .replace(
          /^([A-Za-z]):\//,
          (_match, drive: string) => `/${drive.toLowerCase()}/`
        )
    : dirPath;

  return normalizedPath.replace(/[$`"\\]/g, String.raw`\$&`);
}

/**
 * Converts a directory path into the form used inside a double-quoted
 * PowerShell string that is prepended to `$env:PATH`.
 *
 * The result is ASCII-only: every non-ASCII UTF-16 code unit is replaced
 * by a `$([char]0xXXXX)` sub-expression. Windows PowerShell 5.1 reads
 * the output of native commands with the console code page and writes
 * profiles with the ANSI code page, so literal non-ASCII characters
 * (for example `ü` in a user name) would be corrupted.
 *
 * @param dirPath Absolute directory path as reported by Node.js.
 * @returns The path, ready to be embedded in `$env:PATH = "...;$env:PATH"`.
 */
export function toPowerShellPath(dirPath: string): string {
  return dirPath
    .replace(/[`$"]/g, '`$&')
    .replace(/[^ -~]/g, toCharExpression);
}

/**
 * Builds the PowerShell expression for a single UTF-16 code unit, for
 * example `ü` becomes `$([char]0x00FC)`. Surrogate pairs are emitted as
 * two expressions, which PowerShell concatenates to the original character.
 */
function toCharExpression(codeUnit: string): string {
  const hex = codeUnit
    .charCodeAt(0)
    .toString(16)
    .toUpperCase()
    .padStart(4, '0');

  return `$([char]0x${hex})`;
}
