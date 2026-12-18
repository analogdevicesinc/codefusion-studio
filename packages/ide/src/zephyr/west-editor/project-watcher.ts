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
import { logger } from "../../utils/logger";
import type { WestStatusService } from "./status-service";
import {
  ProjectPathIndex,
  isGitStateChange,
  readGitDirs,
} from "./west/watch-paths";

/**
 * Tells a {@link WestStatusService} which projects changed on disk. It never
 * runs git: it only marks projects, and the service decides when to check.
 *
 * - One recursive watcher on the topdir sees working tree edits.
 * - Per project, a watcher on the top of its git directory sees checkouts,
 *   commits and index changes, and one on `refs/heads/manifest-rev` sees
 *   `west update`. These are not recursive, so `files.watcherExclude`, which
 *   often excludes `.git`, does not silence them.
 */
export class WestProjectWatcher implements vscode.Disposable {
  private readonly tree: vscode.FileSystemWatcher;
  private readonly unsubscribe: () => void;
  private index: ProjectPathIndex;
  private gitWatchers: vscode.Disposable[] = [];
  /** The project list the git watchers were built for. */
  private builtFor = "";
  private disposed = false;

  constructor(private readonly service: WestStatusService) {
    this.index = new ProjectPathIndex(service.topdir, []);
    this.tree = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(service.topdir), "**"),
    );
    onAnyEvent(this.tree, (uri) => this.onTreeEvent(uri));
    // Rebuilt whenever a refresh brings a different project list.
    this.unsubscribe = service.onDidChange(() => void this.rebuild());
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.tree.dispose();
    this.disposeGitWatchers();
  }

  private onTreeEvent(uri: vscode.Uri): void {
    const change = this.index.classify(uri.fsPath);

    logger.trace(`West watcher: ${uri.fsPath}`, change);

    if (change.reload) {
      this.service.reloadProjects();
    } else if (change.projects.length > 0) {
      this.service.mark(change.projects);
    }
  }

  private async rebuild(): Promise<void> {
    const projects = this.service.current.projects ?? [];
    const signature = projects
      .map(({ abspath, cloned, active }) => `${abspath}|${cloned}|${active}`)
      .join("\n");

    if (signature === this.builtFor) return;

    this.builtFor = signature;
    this.index = new ProjectPathIndex(this.service.topdir, projects);
    this.disposeGitWatchers();

    const watchers: vscode.Disposable[] = [];

    // Disabled projects keep their badge whatever git says.
    for (const project of projects.filter((p) => p.cloned && p.active)) {
      const dirs = await readGitDirs(
        path.join(this.service.topdir, project.path),
      );

      if (!dirs) continue;

      const state = watch(dirs.gitDir, "*");
      const manifestRev = watch(
        path.join(dirs.commonDir, "refs", "heads"),
        "manifest-rev",
      );

      onAnyEvent(state, (uri) => {
        if (isGitStateChange(path.basename(uri.fsPath))) {
          logger.trace(`West watcher: ${uri.fsPath}`);
          this.service.mark([project.abspath]);
        }
      });
      // `west update` moved it: the manifests imported from it may differ.
      onAnyEvent(manifestRev, () => this.service.reloadProjects());
      watchers.push(state, manifestRev);
    }

    // Disposed, or rebuilt for a newer list, while reading git directories.
    if (this.disposed || signature !== this.builtFor) {
      watchers.forEach((watcher) => watcher.dispose());

      return;
    }

    this.gitWatchers = watchers;
  }

  private disposeGitWatchers(): void {
    this.gitWatchers.forEach((watcher) => watcher.dispose());
    this.gitWatchers = [];
  }
}

/** A non-recursive watcher on the entries of `dir` that match `pattern`. */
function watch(dir: string, pattern: string): vscode.FileSystemWatcher {
  return vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(vscode.Uri.file(dir), pattern),
  );
}

/** Calls `listener` on creates, changes and deletes alike. */
function onAnyEvent(
  watcher: vscode.FileSystemWatcher,
  listener: (uri: vscode.Uri) => void,
): void {
  // The watcher's own disposal ends these subscriptions.
  watcher.onDidCreate(listener);
  watcher.onDidChange(listener);
  watcher.onDidDelete(listener);
}
