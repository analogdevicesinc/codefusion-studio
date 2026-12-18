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

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { GitClient, ProjectRevisions } from "./clients";
import { WestEngineError } from "./errors";
import type { CommandResult, CommandRunner } from "./runner";

/** The branch `west update` points at the commit the manifest asked for. */
const MANIFEST_REV = "refs/heads/manifest-rev";

/** A full commit id, SHA-1 or SHA-256. */
const COMMIT_ID = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** One `FETCH_HEAD` line: the commit, a flag, then `branch 'main' of <url>`. */
const FETCH_HEAD_LINE = /^([0-9a-f]+)\t[^\t]*\t(?:(?:branch|tag) )?'(.+)' of /;

/** A local or remote-tracking branch, as `--symbolic-full-name` prints it. */
const BRANCH_REF = /^refs\/(heads|remotes)\//;

/**
 * Never write to the repository: git otherwise refreshes `.git/index` while
 * reading, which a `.git` watcher would report back as a change.
 */
const READ_ONLY = "--no-optional-locks";

/** Reads a project's checkout, and moves its `manifest-rev`, through the `git` command line. */
export class GitCli implements GitClient {
  constructor(
    private readonly runner: Pick<CommandRunner, "run">,
    private readonly command = "git",
  ) {}

  /** The commits HEAD and `manifest-rev` point to in the repository at `dir`. */
  async revisions(
    dir: string,
    signal?: AbortSignal,
  ): Promise<ProjectRevisions> {
    const result = await this.git(
      dir,
      ["rev-parse", "HEAD", MANIFEST_REV],
      signal,
    );

    // git echoes a ref it cannot resolve by name and exits non-zero, so an
    // empty stdout is the only real failure, such as not being a repository.
    if (result.exitCode !== 0 && !result.stdout.trim()) {
      throw this.failure("rev-parse", result);
    }

    const [head, manifestRev] = result.stdout
      .split(/\r?\n/)
      .map((line) => (COMMIT_ID.test(line) ? line : undefined));

    return { head, manifestRev };
  }

  /** Whether tracked files at `dir` changed, staged or not; `exclude` paths are skipped. */
  async modified(
    dir: string,
    exclude: string[],
    signal?: AbortSignal,
  ): Promise<boolean> {
    const result = await this.git(
      dir,
      [
        "status",
        "--porcelain",
        "-z",
        "-uno",
        "--no-renames",
        // Edits inside a submodule count, whatever the user's git config says.
        "--ignore-submodules=none",
        ...pathspec(exclude),
      ],
      signal,
    );

    if (result.exitCode !== 0) throw this.failure("status", result);

    return result.stdout.length > 0;
  }

  /** Whether `dir` holds files neither tracked nor ignored; `exclude` paths are skipped. */
  async untracked(
    dir: string,
    exclude: string[],
    signal?: AbortSignal,
  ): Promise<boolean> {
    // Lists untracked files as `git status` does, without its tracked-file pass.
    const result = await this.git(
      dir,
      [
        "ls-files",
        "--others",
        "--exclude-standard",
        "--directory",
        "--no-empty-directory",
        "-z",
        ...pathspec(exclude),
      ],
      signal,
    );

    if (result.exitCode !== 0) throw this.failure("ls-files", result);

    return result.stdout.length > 0;
  }

  /** The commit a tag or SHA `revision` names locally, a full SHA not in the repository
   * as written; undefined for a branch or an unknown name. */
  async resolve(
    dir: string,
    revision: string,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    // A leading dash would be read as an option.
    if (revision.startsWith("-")) return undefined;

    // A full SHA may name an annotated tag, which west peels to its commit.
    // Not fetched yet, it still names that commit as written.
    if (COMMIT_ID.test(revision)) {
      return (await this.commitOf(dir, revision, signal)) ?? revision;
    }

    const ref = await this.git(
      dir,
      ["rev-parse", "--verify", "--quiet", "--symbolic-full-name", revision],
      signal,
    );

    // West fetches a branch before trusting it, so a local one may be stale.
    if (ref.exitCode !== 0 || BRANCH_REF.test(ref.stdout.trim())) {
      return undefined;
    }

    return this.commitOf(dir, revision, signal);
  }

  /**
   * The commits of the local and remote-tracking branches named `branch`;
   * empty when there is none.
   */
  async branchTips(
    dir: string,
    branch: string,
    signal?: AbortSignal,
  ): Promise<string[]> {
    // A leading dash would be read as an option.
    if (branch.startsWith("-")) return [];

    const result = await this.git(
      dir,
      [
        "for-each-ref",
        "--format=%(objectname) %(refname)",
        `refs/heads/${branch}`,
        `refs/remotes/*/${branch}`,
      ],
      signal,
    );

    if (result.exitCode !== 0) throw this.failure("for-each-ref", result);

    // The patterns also match refs below them, such as refs/heads/release/v1
    // for release, and a glob character in the name widens them further.
    return result.stdout.split(/\r?\n/).flatMap((line) => {
      const [commit, refname] = line.split(" ");

      return COMMIT_ID.test(commit) && isBranchRef(refname, branch)
        ? [commit]
        : [];
    });
  }

  /**
   * The names `FETCH_HEAD` records as fetched at `commit`, branches and tags
   * alike; undefined when nothing was ever fetched. West fetches the
   * manifest's revision by name, so this tells which one manifest-rev is.
   */
  async fetchedNames(
    dir: string,
    commit: string,
    signal?: AbortSignal,
  ): Promise<string[] | undefined> {
    // Asked of git: `.git` may be a file pointing elsewhere.
    const result = await this.git(
      dir,
      ["rev-parse", "--git-path", "FETCH_HEAD"],
      signal,
    );

    if (result.exitCode !== 0) throw this.failure("rev-parse", result);

    let text: string;

    try {
      text = await fs.readFile(path.resolve(dir, result.stdout.trim()), "utf8");
    } catch {
      return undefined;
    }

    return text
      .split(/\r?\n/)
      .map((line) => FETCH_HEAD_LINE.exec(line))
      .filter((match) => match?.[1] === commit)
      .map((match) => match![2]);
  }

  /** Points `manifest-rev` at `commit`, as `west update` does once it checked the commit out. */
  async setManifestRev(
    dir: string,
    commit: string,
    signal?: AbortSignal,
  ): Promise<void> {
    // `--no-optional-locks`, added to every call, only skips optional index
    // refreshes; the ref update itself still takes its lock.
    const result = await this.git(
      dir,
      ["update-ref", MANIFEST_REV, commit],
      signal,
    );

    if (result.exitCode !== 0) throw this.failure("update-ref", result);
  }

  /** The commit `revision` peels to locally; undefined when it is not in the repository. */
  private async commitOf(
    dir: string,
    revision: string,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const commit = await this.git(
      dir,
      ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`],
      signal,
    );
    const id = commit.stdout.trim();

    return commit.exitCode === 0 && COMMIT_ID.test(id) ? id : undefined;
  }

  private git(
    dir: string,
    args: string[],
    signal?: AbortSignal,
  ): Promise<CommandResult> {
    return this.runner.run(this.command, [READ_ONLY, ...args], {
      cwd: dir,
      signal,
      env: {
        GIT_TERMINAL_PROMPT: "0",
        // Stops git at the project: without a `.git` it would report a parent repository.
        GIT_CEILING_DIRECTORIES: path.dirname(dir),
      },
    });
  }

  private failure(subcommand: string, result: CommandResult): WestEngineError {
    return new WestEngineError(
      "failed",
      `git ${subcommand} exited with code ${result.exitCode}`,
      result.stderr,
    );
  }
}

/** The whole working tree but `exclude`, relative paths taken literally. */
function pathspec(exclude: string[]): string[] {
  return [
    "--",
    ".",
    ...exclude.map(
      (relative) => `:(exclude,literal)${relative.split(path.sep).join("/")}`,
    ),
  ];
}

/**
 * Whether `refname` is the local branch `branch`, or the remote-tracking
 * branch `<remote>/<branch>` of a remote whose name has no slash, the one the
 * `refs/remotes/<glob>/<branch>` pattern is for.
 */
function isBranchRef(refname: string | undefined, branch: string): boolean {
  if (refname === `refs/heads/${branch}`) return true;

  const prefix = "refs/remotes/";
  const suffix = `/${branch}`;

  if (!refname?.startsWith(prefix) || !refname.endsWith(suffix)) return false;

  const remote = refname.slice(prefix.length, -suffix.length);

  return remote !== "" && !remote.includes("/");
}
