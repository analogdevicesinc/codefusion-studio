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
 * What the West engine asks of west and git, independent of how it is
 * answered. `WestCli` and `GitCli` answer through the command lines.
 */

/** A project of the resolved workspace. */
export type WestProjectInfo = {
  name: string;
  /** Relative to the topdir. */
  path: string;
  abspath: string;
  /** As written in the manifest. */
  revision: string;
  cloned: boolean;
  /** False when group filters or `manifest.project-filter` disable it. */
  active: boolean;
};

/** Where a project is, and where `west update` last put it. */
export type ProjectRevisions = {
  /** Absent in a repository with no commit. */
  head?: string;
  /** Absent when `west update` never completed for the project. */
  manifestRev?: string;
};

/** Reads and updates the resolved workspace. */
export interface WestClient {
  /** Every project in the workspace at `topdir`, active or not. */
  listProjects(
    topdir: string,
    signal?: AbortSignal,
  ): Promise<WestProjectInfo[]>;
  /** Runs `west update` for project `name`, checking out the revision the saved manifest names. */
  update(topdir: string, name: string, signal?: AbortSignal): Promise<void>;
}

/** Reads a project's checkout, and moves its `manifest-rev`. */
export interface GitClient {
  /** The commits HEAD and `manifest-rev` point to in the repository at `dir`. */
  revisions(dir: string, signal?: AbortSignal): Promise<ProjectRevisions>;
  /**
   * Whether tracked files at `dir` changed, staged or not.
   *
   * @param exclude Paths relative to `dir` to skip, such as nested projects.
   */
  modified(
    dir: string,
    exclude: string[],
    signal?: AbortSignal,
  ): Promise<boolean>;
  /**
   * Whether `dir` holds files neither tracked nor ignored.
   *
   * @param exclude Paths relative to `dir` to skip, such as nested projects.
   */
  untracked(
    dir: string,
    exclude: string[],
    signal?: AbortSignal,
  ): Promise<boolean>;
  /** The commit a tag or SHA `revision` names locally, a full SHA not in the repository
   * as written; undefined for a branch or an unknown name. */
  resolve(
    dir: string,
    revision: string,
    signal?: AbortSignal,
  ): Promise<string | undefined>;
  /**
   * The commits of the local and remote-tracking branches named `branch`;
   * empty when there is none.
   */
  branchTips(
    dir: string,
    branch: string,
    signal?: AbortSignal,
  ): Promise<string[]>;
  /**
   * The names `FETCH_HEAD` records as fetched at `commit`, branches and tags
   * alike; undefined when nothing was ever fetched.
   */
  fetchedNames(
    dir: string,
    commit: string,
    signal?: AbortSignal,
  ): Promise<string[] | undefined>;
  /** Points `manifest-rev` at `commit`, as `west update` does once it checked the commit out. */
  setManifestRev(
    dir: string,
    commit: string,
    signal?: AbortSignal,
  ): Promise<void>;
}
