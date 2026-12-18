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

import * as path from "node:path";
import * as vscode from "vscode";
import {
  type CfsPackageManagerProvider,
  getPkgMgrAppDataPath,
} from "cfs-package-manager";
import { resolveVariables } from "../../utils/resolveVariables";
import { logger } from "../../utils/logger";
import { resolveWestEditorAccessOnDisk } from "./access";
import type { WestEditorAccess } from "./types";

/** Setting that lists the folders holding the installer's SDK and user tools. */
const SEARCH_DIRECTORIES_SETTING = "tools.searchDirectories";

/**
 * Tool search folders, with their variables resolved. The setting is resource
 * scoped, so each workspace folder's own value is added to the global one.
 */
function readSearchDirectories(
  folders: readonly vscode.WorkspaceFolder[],
): string[] {
  const scopes = [undefined, ...folders.map((folder) => folder.uri)];
  const dirs = scopes.flatMap(
    (scope) =>
      vscode.workspace
        .getConfiguration("cfs", scope)
        .get<string[]>(SEARCH_DIRECTORIES_SETTING) ?? [],
  );

  return [...new Set(dirs)]
    .map((dir) => resolveVariables(dir, true))
    .filter((dir) => path.isAbsolute(dir));
}

/**
 * Whether a change of settings can change which manifests are protected.
 *
 * @param event The configuration change.
 * @returns True when the search folders, or the SDK path they build on, changed.
 */
export function affectsProtectedPaths(
  event: vscode.ConfigurationChangeEvent,
): boolean {
  return (
    event.affectsConfiguration(`cfs.${SEARCH_DIRECTORIES_SETTING}`) ||
    event.affectsConfiguration("cfs.sdk.path")
  );
}

/**
 * Reads the access of a manifest. Package manager calls wait on a cross process
 * lock, which an install can hold for minutes, so the installed packages are
 * read once and reused until {@link invalidatePackages}.
 */
export class WestAccessReader {
  private packagePaths: Promise<string[]> | undefined;

  /**
   * @param pkgManager Locates installed packages; undefined when it failed to start.
   * @param packagesRoot Where every package is installed; protected as a
   *   whole when `pkgManager` is undefined.
   */
  constructor(
    private readonly pkgManager?: CfsPackageManagerProvider,
    private readonly packagesRoot = getPkgMgrAppDataPath(),
  ) {}

  /** Forgets the installed packages, after the package index changed. */
  public invalidatePackages(): void {
    this.packagePaths = undefined;
  }

  /**
   * Reads the access the manifest at `uri` gets before any unlock.
   *
   * @param uri The manifest.
   * @returns The access for the current workspace, packages and settings.
   */
  public async read(uri: vscode.Uri): Promise<WestEditorAccess> {
    // Awaited first: the workspace can change while this waits on the lock.
    const packagePaths = await this.readPackagePaths();
    const folders = vscode.workspace.workspaceFolders ?? [];

    return resolveWestEditorAccessOnDisk(
      uri.fsPath,
      folders.map((folder) => folder.uri.fsPath),
      [...packagePaths, ...readSearchDirectories(folders)],
    );
  }

  /** Install paths of every installed package; rejects when they cannot be read. */
  private readPackagePaths(): Promise<string[]> {
    const pkgManager = this.pkgManager;

    // Without a package manager no package can be told apart, so the whole
    // install root stays protected; workspace manifests remain editable.
    if (!pkgManager) return Promise.resolve([this.packagesRoot]);

    this.packagePaths ??= pkgManager
      .getInstalledPackageInfo()
      .then((packages) => packages.map((pkg) => pkg.path))
      .catch((error: unknown) => {
        logger.warn(
          "Could not list installed packages for the west editor",
          error,
        );
        // Not cached, so the next read tries again; rethrown so a failed
        // lookup never grants write access.
        this.packagePaths = undefined;

        throw error;
      });

    return this.packagePaths;
  }
}
