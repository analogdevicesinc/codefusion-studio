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
 * Turns file events in a west workspace into what to refresh.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { GIT_ENTRY } from "./workspace";

/** What a file event asks the status service for. */
export type WatchedChange = {
  /** Re-read west's project list: projects may have appeared or gone. */
  reload: boolean;
  /** Projects to check again, by their directory as west lists it. */
  projects: string[];
};

/** A project as the index needs it. */
export type WatchedProject = {
  /** Relative to the topdir. */
  path: string;
  /** As west lists it; what the index reports back. */
  abspath: string;
};

const NOTHING: WatchedChange = { reload: false, projects: [] };

/** Manifest files: one outside every project can change the project list. */
const MANIFEST_FILE = /\.ya?ml$/i;

/**
 * Maps paths under a workspace's topdir to the projects they belong to.
 * Paths are compared relative to the topdir, so a topdir reached through a
 * symlink still matches; case is ignored where the file system ignores it.
 */
export class ProjectPathIndex {
  /** Relative, `/`-separated and case-folded project paths, longest first. */
  private readonly projects: Array<{ key: string; abspath: string }>;

  constructor(
    private readonly topdir: string,
    projects: WatchedProject[],
    private readonly ignoreCase = process.platform !== "linux",
  ) {
    this.projects = projects
      .map(({ path: relative, abspath }) => ({
        key: this.fold(relative),
        abspath,
      }))
      .sort((a, b) => b.key.length - a.key.length);
  }

  /** What a create, change or delete at `fsPath` asks for. */
  classify(fsPath: string): WatchedChange {
    const relative = path.relative(this.topdir, fsPath);

    if (
      !relative ||
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      return NOTHING;
    }

    const key = this.fold(relative);
    const segments = key.split("/");

    // `.west/config` holds the group and project filters.
    if (segments[0] === ".west") return { reload: true, projects: [] };

    const gitAt = segments.indexOf(GIT_ENTRY);

    if (gitAt >= 0) {
      // A project's `.git` itself appearing or going: cloned or removed.
      // Anything inside it is the git watchers' business.
      const root = segments.slice(0, gitAt).join("/");
      const isProjectRoot =
        gitAt === segments.length - 1 &&
        this.projects.some((project) => project.key === root);

      return isProjectRoot ? { reload: true, projects: [] } : NOTHING;
    }

    const containing = this.projects.find((project) =>
      isWithin(project.key, key),
    );
    // A deleted or moved folder can come as one event for the folder.
    const inside = this.projects.filter(
      (project) => project !== containing && isWithin(key, project.key),
    );
    const projects = [...(containing ? [containing] : []), ...inside].map(
      (project) => project.abspath,
    );

    if (projects.length === 0) {
      return MANIFEST_FILE.test(key) ? { reload: true, projects } : NOTHING;
    }

    // A project root, or a folder holding projects, created or removed as a
    // whole can clone or remove a project without a `.git` event of its own.
    return {
      reload: inside.length > 0 || containing?.key === key,
      projects,
    };
  }

  private fold(relative: string): string {
    const slashed = relative.split(path.sep).join("/");

    return this.ignoreCase ? slashed.toLowerCase() : slashed;
  }
}

/** Whether `child` is `parent` or below it; both relative and `/`-separated. */
function isWithin(parent: string, child: string): boolean {
  return child === parent || child.startsWith(`${parent}/`);
}

/** Whether a file at the top of a git directory reflects a change worth a refresh. */
export function isGitStateChange(fileName: string): boolean {
  // A lock is renamed onto the real file once git is done with it, and
  // watchman's hook writes a cookie on every `git status`.
  return (
    !fileName.endsWith(".lock") && !fileName.startsWith(".watchman-cookie-")
  );
}

/** Where a checkout keeps its git state. */
export type GitDirs = {
  /** HEAD and the index: `.git`, or the directory a `.git` file names. */
  gitDir: string;
  /** Refs shared between worktrees; the same as `gitDir` outside a worktree. */
  commonDir: string;
};

/**
 * The git directories of the checkout at `dir`, read from disk the way git
 * finds them; undefined when `dir` holds no checkout.
 */
export async function readGitDirs(dir: string): Promise<GitDirs | undefined> {
  const entry = path.join(dir, GIT_ENTRY);
  const stat = await fs.stat(entry).catch(() => undefined);

  if (!stat) return undefined;

  if (stat.isDirectory()) return { gitDir: entry, commonDir: entry };

  // Worktrees and submodules: a `gitdir: <path>` file.
  const pointer = /^gitdir:\s*(.+?)\s*$/m.exec(
    await fs.readFile(entry, "utf8").catch(() => ""),
  );

  if (!pointer) return undefined;

  const gitDir = path.resolve(dir, pointer[1]);
  const commonDir = await fs
    .readFile(path.join(gitDir, "commondir"), "utf8")
    .then((relative) => path.resolve(gitDir, relative.trim()))
    .catch(() => gitDir);

  return { gitDir, commonDir };
}
