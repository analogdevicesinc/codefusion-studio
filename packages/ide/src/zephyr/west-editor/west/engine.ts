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
import type {
  WestManifest,
  WestProject,
  WestProjectStatus,
  WestProjectStatuses,
} from "../types";
import type { GitClient, WestClient, WestProjectInfo } from "./clients";
import { WestEngineError } from "./errors";
import { GitCli } from "./git-cli";
import { CommandRunner, type CommandEnvironment } from "./runner";
import { classifyProjectStatus, type ProjectState } from "./status";
import { WestCli } from "./west-cli";
import { GIT_ENTRY, exists, findWestTopdir } from "./workspace";

/** Projects checked at once; each runs one git process at a time. */
export const PROJECTS_IN_PARALLEL = 4;

/** West's revision for a project and file that name none. */
const DEFAULT_REVISION = "master";

/** What the West engine needs from its host. */
export type WestEngineOptions = {
  /** The host's variables for west and git, such as the SDK `PATH`. */
  getEnvironment: () => Promise<CommandEnvironment | undefined>;
  westCommand?: string;
  gitCommand?: string;
  timeoutMs?: number;
  /** Told about a project whose status could not be read; its card shows none. */
  onProjectError?: (projectName: string, error: unknown) => void;
  /** Which projects get a status; `"file"` by default. */
  scope?: WestStatusScope;
};

/**
 * `"file"`: every project of the open manifest, judged against that file when
 * outside the workspace. `"workspace"`: only projects of the resolved workspace.
 */
export type WestStatusScope = "file" | "workspace";

/** What the engine reads west and git through. */
export type WestEngineClients = {
  west: WestClient;
  git: GitClient;
};

/**
 * The single entry point for west-related questions: everything that runs
 * west or git for the West editor goes through here.
 */
export class WestEngine {
  private readonly west: WestClient;
  private readonly git: GitClient;

  /** @param clients Replace how west or git is read; the command lines by default. */
  constructor(
    private readonly options: WestEngineOptions,
    clients: Partial<WestEngineClients> = {},
  ) {
    const runner = new CommandRunner(options);

    this.west = clients.west ?? new WestCli(runner, options.westCommand);
    this.git = clients.git ?? new GitCli(runner, options.gitCommand);
  }

  /**
   * The status of every project in the workspace holding `manifestPath`, in
   * one go. Rejects only when cancelled through `signal`.
   *
   * @param manifest The open manifest, used for Not cloned when west fails.
   */
  async getProjectStatuses(
    manifestPath: string,
    manifest: WestManifest,
    signal?: AbortSignal,
  ): Promise<WestProjectStatuses> {
    const topdir = await findWestTopdir(path.dirname(manifestPath));

    if (!topdir) {
      return {
        statuses: {},
        unavailable: {
          reason: "not-a-workspace",
          message: `${manifestPath} is not in a west workspace`,
        },
      };
    }

    let projects: WestProjectInfo[];

    try {
      projects = await this.listProjects(topdir, signal);
    } catch (error) {
      rethrowIfAborted(error);

      return {
        statuses: await this.fileStatuses(topdir, manifest, undefined, signal),
        unavailable: toUnavailable(error),
      };
    }

    const statuses: Record<string, WestProjectStatus> = {};

    await forEachLimited(projects, PROJECTS_IN_PARALLEL, async (project) => {
      const status = await this.projectStatus(project, projects, signal);

      if (status) statuses[project.name] = status;
    });

    return {
      statuses: {
        ...statuses,
        ...(await this.fileStatuses(topdir, manifest, projects, signal)),
      },
    };
  }

  /** Every project of the workspace at `topdir`, active or not. */
  listProjects(
    topdir: string,
    signal?: AbortSignal,
  ): Promise<WestProjectInfo[]> {
    return this.west.listProjects(topdir, signal);
  }

  /**
   * One listed project's badge; undefined when git cannot read it. Rejects
   * only when cancelled through `signal`.
   *
   * @param projects Every listed project: those inside this one are skipped.
   */
  async projectStatus(
    project: WestProjectInfo,
    projects: WestProjectInfo[],
    signal?: AbortSignal,
  ): Promise<WestProjectStatus | undefined> {
    try {
      return await this.statusOf(
        project,
        projects.map((other) => other.abspath),
        signal,
      );
    } catch (error) {
      rethrowIfAborted(error);

      // Removed from disk since west listed it.
      if (!(await exists(path.join(project.abspath, GIT_ENTRY)))) {
        return "not-cloned";
      }

      this.options.onProjectError?.(project.name, error);

      return undefined;
    }
  }

  /**
   * Badges for the open file's projects that west does not list (an import
   * filter, or unsaved edits), judged against that file. Rejects only when
   * cancelled through `signal`.
   *
   * @param projects West's list; undefined when west failed, giving Not
   *   cloned for the file's projects missing on disk.
   */
  async fileStatuses(
    topdir: string,
    manifest: WestManifest,
    projects: WestProjectInfo[] | undefined,
    signal?: AbortSignal,
  ): Promise<Record<string, WestProjectStatus>> {
    if (!projects) return notClonedFromDisk(topdir, manifest.projects ?? []);

    if (this.options.scope === "workspace") return {};

    const listed = new Set(projects.map((project) => project.name));
    const unlisted = (manifest.projects ?? []).filter(
      (project) => !listed.has(project.name),
    );
    const defaultRevision = manifest.defaults?.revision ?? DEFAULT_REVISION;
    const allDirs = [
      ...projects.map((project) => project.abspath),
      ...unlisted.map((project) => projectDir(topdir, project)),
    ];
    const statuses: Record<string, WestProjectStatus> = {};

    await forEachLimited(unlisted, PROJECTS_IN_PARALLEL, async (project) => {
      try {
        const status = await this.fileStatusOf(
          topdir,
          project,
          defaultRevision,
          allDirs,
          signal,
        );

        if (status) statuses[project.name] = status;
      } catch (error) {
        rethrowIfAborted(error);
        this.options.onProjectError?.(project.name, error);
      }
    });

    return statuses;
  }

  /** Where west put project `name`; undefined when west does not list it or fails. */
  async findProjectAbspath(
    topdir: string,
    name: string,
  ): Promise<string | undefined> {
    try {
      const projects = await this.west.listProjects(topdir);

      return projects.find((project) => project.name === name)?.abspath;
    } catch {
      return undefined;
    }
  }

  /**
   * The commit project `project` has checked out, and where it is. Rejects
   * when the project has no checkout or no commit.
   *
   * @param listed West's list of the workspace's projects, read once by the
   *   caller for all the projects it asks about. A project it lacks is looked
   *   for where the manifest puts it.
   */
  async checkedOutCommit(
    topdir: string,
    project: WestProject,
    listed: readonly WestProjectInfo[],
  ): Promise<{ abspath: string; commit: string }> {
    const abspath =
      listed.find((candidate) => candidate.name === project.name)?.abspath ??
      projectDir(topdir, project);
    const { head } = await this.git.revisions(abspath);

    if (!head) {
      throw new WestEngineError(
        "failed",
        `${project.name} has no commit checked out`,
      );
    }

    return { abspath, commit: head };
  }

  /** Points the `manifest-rev` of the project at `abspath` to `commit`. */
  setManifestRev(abspath: string, commit: string): Promise<void> {
    return this.git.setManifestRev(abspath, commit);
  }

  /** Runs `west update` for project `name` against the saved manifest. */
  updateProject(topdir: string, name: string): Promise<void> {
    return this.west.update(topdir, name);
  }

  /** A project outside the workspace against the open file's revision; undefined when that cannot be resolved offline. */
  private async fileStatusOf(
    topdir: string,
    project: WestProject,
    defaultRevision: string,
    projectDirs: string[],
    signal?: AbortSignal,
  ): Promise<WestProjectStatus | undefined> {
    const dir = projectDir(topdir, project);

    if (!(await exists(path.join(dir, GIT_ENTRY)))) return "not-cloned";

    const target = await this.git.resolve(
      dir,
      project.revision ?? defaultRevision,
      signal,
    );

    if (!target) return undefined;

    const { head } = await this.git.revisions(dir, signal);

    // The file's revision stands in for manifest-rev, which west never set here.
    return this.checkoutStatus(
      dir,
      { head, manifestRev: target },
      nestedIn(dir, projectDirs),
      signal,
    );
  }

  private async statusOf(
    project: WestProjectInfo,
    projectDirs: string[],
    signal?: AbortSignal,
  ): Promise<WestProjectStatus> {
    // Disabled and uncloned projects are settled without git.
    if (!project.active || !project.cloned) {
      return classifyProjectStatus({
        ...project,
        modified: false,
        untracked: false,
      });
    }

    return this.checkoutStatus(
      project.abspath,
      await this.revisionsOf(project, signal),
      nestedIn(project.abspath, projectDirs),
      signal,
    );
  }

  /**
   * HEAD, manifest-rev and the commit west.yml names: quick rev-parse calls,
   * one after another. For a revision with no commit offline, such as a
   * branch: whether west fetched manifest-rev under that name (`FETCH_HEAD`),
   * and whether HEAD is on that branch, read only when they might decide.
   */
  private async revisionsOf(
    project: WestProjectInfo,
    signal?: AbortSignal,
  ): Promise<CheckoutRevisions> {
    const revisions = await this.git.revisions(project.abspath, signal);
    const manifestTarget = await this.git.resolve(
      project.abspath,
      project.revision,
      signal,
    );

    const { head, manifestRev } = revisions;

    if (manifestTarget || !head) return { ...revisions, manifestTarget };

    let revisionUnconfirmed = false;

    // At manifest-rev: west.yml's revision only if west fetched it under that
    // name. An empty or missing FETCH_HEAD, as a failed fetch leaves, does not
    // count: west sets manifest-rev from what it just fetched.
    if (head === manifestRev) {
      const names = await this.git.fetchedNames(
        project.abspath,
        manifestRev,
        signal,
      );

      revisionUnconfirmed = !(names ?? []).includes(project.revision);

      if (!revisionUnconfirmed) return { ...revisions, manifestTarget };
    }

    const tips = await this.git.branchTips(
      project.abspath,
      project.revision,
      signal,
    );

    return {
      ...revisions,
      manifestTarget,
      onManifestBranch: tips.includes(head),
      revisionUnconfirmed,
    };
  }

  /**
   * A cloned project's badge, checking in badge order from the cheapest git
   * command and stopping once the badge is decided.
   */
  private async checkoutStatus(
    dir: string,
    revisions: CheckoutRevisions,
    exclude: string[],
    signal?: AbortSignal,
  ): Promise<WestProjectStatus> {
    const clean = {
      active: true,
      cloned: true,
      ...revisions,
      modified: false,
      untracked: false,
    };

    // A revision mismatch outranks local changes, which then go unchecked.
    if (classifyProjectStatus(clean) !== "in-sync") {
      return classifyProjectStatus(clean);
    }

    if (await this.git.modified(dir, exclude, signal)) {
      return classifyProjectStatus({ ...clean, modified: true });
    }

    return classifyProjectStatus({
      ...clean,
      untracked: await this.git.untracked(dir, exclude, signal),
    });
  }
}

/** What decides whether a checkout is on the revision west expects. */
type CheckoutRevisions = Pick<
  ProjectState,
  | "head"
  | "manifestRev"
  | "manifestTarget"
  | "onManifestBranch"
  | "revisionUnconfirmed"
>;

/** Where a project of the open file sits in the workspace. */
function projectDir(topdir: string, project: WestProject): string {
  return path.join(topdir, project.path ?? project.name);
}

/** Those of `projectDirs` inside `dir`, relative to it: another project's files are not `dir`'s. */
function nestedIn(dir: string, projectDirs: string[]): string[] {
  return projectDirs
    .map((other) => path.relative(dir, other))
    .filter(
      (relative) =>
        relative !== "" &&
        relative !== ".." &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative),
    );
}

/** Not cloned for those of `projects` with no `.git` on disk, when west cannot say. */
async function notClonedFromDisk(
  topdir: string,
  projects: WestProject[],
): Promise<Record<string, WestProjectStatus>> {
  const statuses: Record<string, WestProjectStatus> = {};

  for (const project of projects) {
    const dir = projectDir(topdir, project);

    if (!(await exists(path.join(dir, GIT_ENTRY)))) {
      statuses[project.name] = "not-cloned";
    }
  }

  return statuses;
}

/** Why statuses are missing, from a failure to list the workspace. */
export function toUnavailable(
  error: unknown,
): WestProjectStatuses["unavailable"] {
  return error instanceof WestEngineError
    ? { reason: error.kind, message: error.message }
    : { reason: "failed", message: String(error) };
}

export function rethrowIfAborted(error: unknown): void {
  if (error instanceof WestEngineError && error.kind === "aborted") throw error;
}

/** Runs `task` over `items`, at most `limit` at a time, to cap concurrent git processes. */
export async function forEachLimited<T>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
}
