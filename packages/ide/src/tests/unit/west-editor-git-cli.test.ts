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

import { expect } from "chai";
import { WestEngineError } from "../../zephyr/west-editor/west/errors";
import { GitCli } from "../../zephyr/west-editor/west/git-cli";
import type { CommandResult } from "../../zephyr/west-editor/west/runner";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { FakeRunner, createTempDir } from "./west-editor-test-utils";

const DIR = "/ws/zephyr";
const SHA_A = "6d2e535ecbc89ac789eeffc4a2f065b4fb6cee1c";
const SHA_B = "1c1840af7a7e757d6e2fec3ddb0e5ce0dfcc93c8";

const answering = (result: Partial<CommandResult>) =>
  new GitCli(new FakeRunner(() => result));

/** What every git call adds: read-only, no prompts, and no parent repository. */
const READ_ONLY = "--no-optional-locks";
const GIT_ENV = { GIT_TERMINAL_PROMPT: "0", GIT_CEILING_DIRECTORIES: "/ws" };

describe("GitCli, every call", () => {
  it("never writes, never prompts and stops at the project directory", async () => {
    const runner = new FakeRunner(() => ({ stdout: `${SHA_A}\n${SHA_A}\n` }));
    const git = new GitCli(runner);

    await git.revisions(DIR);
    await git.modified(DIR, []);
    await git.untracked(DIR, []);
    await git.resolve(DIR, "v1.0.0");

    for (const call of runner.calls) {
      expect(call.args[0]).to.equal(READ_ONLY);
      expect(call.env).to.deep.equal(GIT_ENV);
    }
  });
});

describe("GitCli.revisions", () => {
  it("runs one rev-parse for HEAD and manifest-rev in the project", async () => {
    const runner = new FakeRunner(() => ({ stdout: `${SHA_A}\n${SHA_A}\n` }));

    await new GitCli(runner).revisions(DIR);

    expect(runner.calls).to.deep.equal([
      {
        command: "git",
        args: [READ_ONLY, "rev-parse", "HEAD", "refs/heads/manifest-rev"],
        cwd: DIR,
        env: GIT_ENV,
      },
    ]);
  });

  it("reads both commits", async () => {
    expect(
      await answering({ stdout: `${SHA_A}\n${SHA_B}\n` }).revisions(DIR),
    ).to.deep.equal({ head: SHA_A, manifestRev: SHA_B });
  });

  it("leaves manifestRev out when west update never set it", async () => {
    // What git prints: HEAD's id, then the unresolved ref echoed by name.
    const result = await answering({
      exitCode: 128,
      stdout: `${SHA_A}\nrefs/heads/manifest-rev\n`,
      stderr: "fatal: ambiguous argument 'refs/heads/manifest-rev'",
    }).revisions(DIR);

    expect(result).to.deep.equal({ head: SHA_A, manifestRev: undefined });
  });

  it("leaves head out in a repository with no commit", async () => {
    const result = await answering({
      exitCode: 128,
      stdout: "HEAD\nrefs/heads/manifest-rev\n",
    }).revisions(DIR);

    expect(result).to.deep.equal({ head: undefined, manifestRev: undefined });
  });

  it("accepts SHA-256 commit ids", async () => {
    const sha256 = "a".repeat(64);

    expect(
      await answering({ stdout: `${sha256}\n${sha256}\n` }).revisions(DIR),
    ).to.deep.equal({ head: sha256, manifestRev: sha256 });
  });

  it("fails when git prints nothing, as outside a repository", async () => {
    try {
      await answering({
        exitCode: 128,
        stderr: "fatal: not a git repository",
      }).revisions(DIR);
    } catch (error) {
      expect(error).to.be.instanceOf(WestEngineError);
      expect((error as WestEngineError).stderr).to.equal(
        "fatal: not a git repository",
      );

      return;
    }

    throw new Error("expected a rejection");
  });
});

describe("GitCli.modified", () => {
  it("is false for an empty status and true for any entry", async () => {
    expect(await answering({ stdout: "" }).modified(DIR, [])).to.equal(false);
    expect(
      await answering({ stdout: " M src/main.c\0" }).modified(DIR, []),
    ).to.equal(true);
  });

  it("asks for tracked files only, skipping the excluded paths", async () => {
    const runner = new FakeRunner(() => ({}));

    await new GitCli(runner, "/sdk/git").modified(DIR, ["lib", "a/b"]);

    expect(runner.calls).to.deep.equal([
      {
        command: "/sdk/git",
        args: [
          READ_ONLY,
          "status",
          "--porcelain",
          "-z",
          "-uno",
          "--no-renames",
          "--ignore-submodules=none",
          "--",
          ".",
          ":(exclude,literal)lib",
          ":(exclude,literal)a/b",
        ],
        cwd: DIR,
        env: GIT_ENV,
      },
    ]);
  });

  it("fails when git status fails", async () => {
    try {
      await answering({ exitCode: 128, stderr: "fatal: bad" }).modified(
        DIR,
        [],
      );
    } catch (error) {
      expect((error as WestEngineError).kind).to.equal("failed");

      return;
    }

    throw new Error("expected a rejection");
  });
});

describe("GitCli.untracked", () => {
  it("is false for no output and true for any file or folder", async () => {
    expect(await answering({ stdout: "" }).untracked(DIR, [])).to.equal(false);
    expect(await answering({ stdout: "notes/\0" }).untracked(DIR, [])).to.equal(
      true,
    );
  });

  it("lists untracked files as git status shows them, skipping the excluded paths", async () => {
    const runner = new FakeRunner(() => ({}));

    await new GitCli(runner).untracked(DIR, ["lib"]);

    expect(runner.calls.map(({ args }) => args)).to.deep.equal([
      [
        READ_ONLY,
        "ls-files",
        "--others",
        "--exclude-standard",
        "--directory",
        "--no-empty-directory",
        "-z",
        "--",
        ".",
        ":(exclude,literal)lib",
      ],
    ]);
  });

  it("fails when git ls-files fails", async () => {
    try {
      await answering({ exitCode: 128 }).untracked(DIR, []);
    } catch (error) {
      expect((error as WestEngineError).kind).to.equal("failed");

      return;
    }

    throw new Error("expected a rejection");
  });
});

describe("GitCli.resolve", () => {
  /** Answers rev-parse as git does for a revision of the given kind. */
  const revParse = (symbolic: string, commit: string, found = true) =>
    new FakeRunner((call) => {
      if (!found) return { exitCode: 1 };

      return call.args.includes("--symbolic-full-name")
        ? { stdout: `${symbolic}\n` }
        : { stdout: `${commit}\n` };
    });

  it("resolves a SHA to its commit", async () => {
    const runner = revParse("", SHA_A);

    expect(await new GitCli(runner).resolve(DIR, "6d2e535")).to.equal(SHA_A);
    expect(runner.calls.map(({ args }) => args)).to.deep.equal([
      [
        READ_ONLY,
        "rev-parse",
        "--verify",
        "--quiet",
        "--symbolic-full-name",
        "6d2e535",
      ],
      [READ_ONLY, "rev-parse", "--verify", "--quiet", "6d2e535^{commit}"],
    ]);
  });

  it("peels a full SHA locally, with one rev-parse", async () => {
    const runner = revParse("", SHA_B);

    expect(await new GitCli(runner).resolve(DIR, SHA_B)).to.equal(SHA_B);
    expect(runner.calls.map(({ args }) => args)).to.deep.equal([
      [READ_ONLY, "rev-parse", "--verify", "--quiet", `${SHA_B}^{commit}`],
    ]);
  });

  it("resolves an annotated tag's full object ID to its commit", async () => {
    // The tag object's own ID, as `git rev-parse v1.0.0` prints it.
    const tagObject = "f".repeat(40);

    expect(
      await new GitCli(revParse("", SHA_A)).resolve(DIR, tagObject),
    ).to.equal(SHA_A);
  });

  it("takes a full SHA not in the repository as written", async () => {
    expect(
      await new GitCli(revParse("", "", false)).resolve(DIR, SHA_B),
    ).to.equal(SHA_B);
  });

  it("resolves a tag to the commit it points to", async () => {
    expect(
      await new GitCli(revParse("refs/tags/v3.7.0", SHA_B)).resolve(
        DIR,
        "v3.7.0",
      ),
    ).to.equal(SHA_B);
  });

  it("does not resolve a branch, which may be stale locally", async () => {
    const runner = revParse("refs/heads/main", SHA_A);

    expect(await new GitCli(runner).resolve(DIR, "main")).to.equal(undefined);
    expect(runner.calls).to.have.length(1);
  });

  it("does not resolve a remote-tracking branch", async () => {
    expect(
      await new GitCli(revParse("refs/remotes/origin/main", SHA_A)).resolve(
        DIR,
        "origin/main",
      ),
    ).to.equal(undefined);
  });

  it("gives nothing for a name the repository does not know", async () => {
    expect(
      await new GitCli(revParse("", "", false)).resolve(DIR, "v9.9.9"),
    ).to.equal(undefined);
  });

  it("never passes a revision that git would read as an option", async () => {
    const runner = revParse("", SHA_A);

    expect(await new GitCli(runner).resolve(DIR, "--all")).to.equal(undefined);
    expect(runner.calls).to.deep.equal([]);
  });
});

describe("GitCli.setManifestRev", () => {
  it("points manifest-rev at the commit in the project", async () => {
    const runner = new FakeRunner(() => ({}));

    await new GitCli(runner).setManifestRev(DIR, SHA_A);

    expect(runner.calls).to.deep.equal([
      {
        command: "git",
        args: [READ_ONLY, "update-ref", "refs/heads/manifest-rev", SHA_A],
        cwd: DIR,
        env: GIT_ENV,
      },
    ]);
  });

  it("reports a failure with git's stderr", async () => {
    try {
      await answering({
        exitCode: 128,
        stderr: "fatal: cannot lock ref",
      }).setManifestRev(DIR, SHA_A);
    } catch (error) {
      expect(error).to.be.instanceOf(WestEngineError);
      expect((error as WestEngineError).stderr).to.equal(
        "fatal: cannot lock ref",
      );

      return;
    }

    throw new Error("expected a rejection");
  });
});

describe("GitCli.branchTips", () => {
  it("lists the local and remote-tracking branches with that name", async () => {
    const runner = new FakeRunner(() => ({
      stdout: `${SHA_A} refs/heads/main\n${SHA_B} refs/remotes/origin/main\n`,
    }));

    expect(await new GitCli(runner).branchTips(DIR, "main")).to.deep.equal([
      SHA_A,
      SHA_B,
    ]);
    expect(runner.calls).to.deep.equal([
      {
        command: "git",
        args: [
          READ_ONLY,
          "for-each-ref",
          "--format=%(objectname) %(refname)",
          "refs/heads/main",
          "refs/remotes/*/main",
        ],
        cwd: DIR,
        env: GIT_ENV,
      },
    ]);
  });

  // for-each-ref also lists the refs below a pattern without a glob.
  it("skips a branch only below that name", async () => {
    expect(
      await answering({
        stdout: `${SHA_A} refs/heads/release/v1\n`,
      }).branchTips(DIR, "release"),
    ).to.deep.equal([]);
  });

  it("skips a branch whose name the glob characters in the name match", async () => {
    expect(
      await answering({
        stdout: `${SHA_A} refs/heads/release\n${SHA_B} refs/remotes/origin/release\n`,
      }).branchTips(DIR, "rel*"),
    ).to.deep.equal([]);
  });

  it("keeps a slash in the branch name, but not in the remote name", async () => {
    expect(
      await answering({
        stdout: [
          `${SHA_A} refs/heads/release/v1`,
          `${SHA_B} refs/remotes/origin/release/v1`,
          `${SHA_A} refs/remotes/release/v1`,
        ].join("\n"),
      }).branchTips(DIR, "release/v1"),
    ).to.deep.equal([SHA_A, SHA_B]);
  });

  it("is empty when no branch has that name", async () => {
    expect(
      await answering({ stdout: "" }).branchTips(DIR, "v1.0"),
    ).to.deep.equal([]);
  });

  it("never passes a name git would read as an option", async () => {
    const runner = new FakeRunner(() => ({}));

    expect(
      await new GitCli(runner).branchTips(DIR, "--output=x"),
    ).to.deep.equal([]);
    expect(runner.calls).to.deep.equal([]);
  });

  it("reports a failure with git's stderr", async () => {
    try {
      await answering({ exitCode: 128, stderr: "fatal: bad" }).branchTips(
        DIR,
        "main",
      );
    } catch (error) {
      expect((error as WestEngineError).stderr).to.equal("fatal: bad");

      return;
    }

    throw new Error("expected a rejection");
  });
});

describe("GitCli.fetchedNames", () => {
  let dir: string;

  before(async () => {
    dir = await createTempDir("west-git-fetch-head-");
    await fs.mkdir(path.join(dir, ".git"));
    await fs.writeFile(
      path.join(dir, ".git", "FETCH_HEAD"),
      [
        `${SHA_A}\t\tbranch 'main' of https://example.com/repo`,
        `${SHA_B}\tnot-for-merge\ttag 'v1.0.0' of https://example.com/repo`,
        `${SHA_A}\tnot-for-merge\ttag 'v2.0.0' of https://example.com/repo`,
        "",
      ].join("\n"),
    );
  });

  after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  /** Git answering `--git-path` with `relative`. */
  const gitPath = (relative: string) =>
    new FakeRunner(() => ({ stdout: `${relative}\n` }));

  it("asks git where FETCH_HEAD is, in the project", async () => {
    const runner = gitPath(".git/FETCH_HEAD");

    await new GitCli(runner).fetchedNames(dir, SHA_A);

    expect(runner.calls).to.deep.equal([
      {
        command: "git",
        args: [READ_ONLY, "rev-parse", "--git-path", "FETCH_HEAD"],
        cwd: dir,
        env: { ...GIT_ENV, GIT_CEILING_DIRECTORIES: path.dirname(dir) },
      },
    ]);
  });

  it("lists the branches and tags fetched at the commit only", async () => {
    expect(
      await new GitCli(gitPath(".git/FETCH_HEAD")).fetchedNames(dir, SHA_A),
    ).to.deep.equal(["main", "v2.0.0"]);
    expect(
      await new GitCli(gitPath(".git/FETCH_HEAD")).fetchedNames(dir, SHA_B),
    ).to.deep.equal(["v1.0.0"]);
  });

  it("is empty when nothing was fetched at the commit", async () => {
    expect(
      await new GitCli(gitPath(".git/FETCH_HEAD")).fetchedNames(
        dir,
        "c".repeat(40),
      ),
    ).to.deep.equal([]);
  });

  it("is undefined when nothing was ever fetched", async () => {
    expect(
      await new GitCli(gitPath(".git/NO_SUCH_FILE")).fetchedNames(dir, SHA_A),
    ).to.equal(undefined);
  });
});
