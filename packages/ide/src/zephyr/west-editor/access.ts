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
import type { WestEditorAccess } from "./types";

/** Whether `target` is `dir` itself or lies anywhere inside it. */
function isWithin(dir: string, target: string): boolean {
  const relative = path.relative(dir, target);

  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

/**
 * Decides whether the West Editor may change the manifest at `filePath`.
 *
 * A manifest in a protected folder is read-only wherever it is, since CFS or
 * its package manager owns it; one outside every workspace folder is read-only
 * until the user unlocks it.
 *
 * @param filePath Absolute path of the open manifest.
 * @param workspaceFolders Absolute paths of the VS Code workspace folders.
 * @param protectedPaths Absolute paths of the installed CFS packages and the
 *   tool search folders.
 * @returns The access the manifest gets before any unlock.
 */
export function resolveWestEditorAccess(
  filePath: string,
  workspaceFolders: readonly string[],
  protectedPaths: readonly string[],
): WestEditorAccess {
  if (protectedPaths.some((dir) => isWithin(dir, filePath))) return "package";

  if (!workspaceFolders.some((dir) => isWithin(dir, filePath))) {
    return "outside-workspace";
  }

  return "editable";
}

/** Strictest first: a stricter access wins when two answers disagree. */
const ACCESS_ORDER: readonly WestEditorAccess[] = [
  "package",
  "outside-workspace",
  "editable",
];

/** `paths` plus the target of each that is, or lies under, a symlink. */
async function withRealPaths(paths: readonly string[]): Promise<string[]> {
  const real = await Promise.all(
    paths.map((target) => fs.promises.realpath(target).catch(() => target)),
  );

  return [...new Set([...paths, ...real])];
}

/**
 * Like {@link resolveWestEditorAccess}, but also follows symlinks, so a link
 * into a protected folder cannot make its manifests editable. Both the path as
 * given and its target are checked, and the stricter answer wins.
 *
 * @param filePath Absolute path of the open manifest.
 * @param workspaceFolders Absolute paths of the VS Code workspace folders.
 * @param protectedPaths Absolute paths of the installed CFS packages and the
 *   tool search folders.
 * @returns The access the manifest gets before any unlock.
 */
export async function resolveWestEditorAccessOnDisk(
  filePath: string,
  workspaceFolders: readonly string[],
  protectedPaths: readonly string[],
): Promise<WestEditorAccess> {
  const [files, folders, protectedDirs] = await Promise.all([
    withRealPaths([filePath]),
    withRealPaths(workspaceFolders),
    withRealPaths(protectedPaths),
  ]);
  const answers = files.map((file) =>
    resolveWestEditorAccess(file, folders, protectedDirs),
  );

  return ACCESS_ORDER.find((access) => answers.includes(access)) ?? "editable";
}
