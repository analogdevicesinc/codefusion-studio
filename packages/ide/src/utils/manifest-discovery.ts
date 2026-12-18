/**
 *
 * Copyright (c) 2026 Analog Devices, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

import * as fg from "fast-glob";
import * as fs from "fs";
import * as path from "path";

// Package folders added to the workspace carry large trees that can never hold
// a manifest, and west checkouts carry one `.git` per module.
export const MANIFEST_IGNORE_PATTERNS = ["**/node_modules/**", "**/.git/**"];

// Only the manifest locations are cached, never their content, so edits to an
// existing manifest need no invalidation. Creating or deleting one does.
const cache = new Map<string, Promise<string[]>>();

/**
 * Drops all cached manifest discovery results. Call when a manifest is
 * created/deleted or the workspace folder layout changes.
 */
export function invalidateManifestCache(): void {
  cache.clear();
}

/**
 * Finds every manifest file below `root`, ignoring `node_modules` and `.git`.
 * Concurrent and repeated calls for the same root share one workspace walk
 * until the cache is invalidated. Only locations are cached, so callers still
 * read manifest content fresh. Unreadable directories are skipped. Each caller
 * gets its own copy. A cached manifest that no longer exists (the file watcher
 * is not guaranteed to report child deletions when a parent directory is
 * deleted or renamed) triggers a rescan.
 * @param root - Directory to search
 * @param manifestFileName - Manifest file name (e.g. MANIFEST_FILE_NAME)
 * @returns Absolute manifest paths
 */
export async function findManifestPaths(
  root: string,
  manifestFileName: string,
): Promise<string[]> {
  const key = `${root}\0${manifestFileName}`;
  const cached = cache.get(key);
  const paths = await walkManifests(key, root, manifestFileName);

  if (cached && !paths.every((file) => fs.existsSync(file))) {
    if (cache.get(key) === cached) {
      cache.delete(key);
    }
    return [...(await walkManifests(key, root, manifestFileName))];
  }

  return [...paths];
}

function walkManifests(
  key: string,
  root: string,
  manifestFileName: string,
): Promise<string[]> {
  let walk = cache.get(key);

  if (!walk) {
    walk = fg.async(`**/${manifestFileName}`, {
      cwd: root,
      absolute: true,
      dot: true,
      onlyFiles: true,
      // Best-effort: an unreadable directory must not hide the manifests found
      // elsewhere. A skipped directory stays skipped, since the partial result is
      // cached, until the next invalidation (manifest event or folder change).
      suppressErrors: true,
      ignore: MANIFEST_IGNORE_PATTERNS,
    });
    cache.set(key, walk);
  }

  return walk;
}

/**
 * Finds the manifests of a workspace: every manifest below the configured
 * workspace folders, plus the one sitting next to the `.code-workspace` file.
 * Sibling projects the workspace file does not list are not searched. The
 * workspace-file manifest is checked on every call and never cached, because
 * the manifest watcher only covers the workspace folders.
 * @param folderRoots - Paths of the configured workspace folders
 * @param manifestFileName - Manifest file name (e.g. MANIFEST_FILE_NAME)
 * @param workspaceFileDir - Directory of the `.code-workspace` file, if any
 * @returns Unique, normalized absolute manifest paths
 */
export async function findWorkspaceManifestPaths(
  folderRoots: string[],
  manifestFileName: string,
  workspaceFileDir?: string,
): Promise<string[]> {
  const found = (
    await Promise.all(
      folderRoots.map((root) => findManifestPaths(root, manifestFileName)),
    )
  ).flat();

  if (workspaceFileDir) {
    const workspaceManifest = path.join(workspaceFileDir, manifestFileName);
    if (fs.existsSync(workspaceManifest)) {
      found.push(workspaceManifest);
    }
  }

  return [...new Set(found.map((file) => path.normalize(file)))];
}
