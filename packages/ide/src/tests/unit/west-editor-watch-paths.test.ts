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
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  ProjectPathIndex,
  isGitStateChange,
  readGitDirs,
} from "../../zephyr/west-editor/west/watch-paths";
import { createLayout, createTempDir } from "./west-editor-test-utils";

const TOPDIR = path.resolve("/ws");
const at = (...segments: string[]) => path.join(TOPDIR, ...segments);

/** Projects as west lists them; `abspath` is what the index reports. */
const PROJECTS = [
  { path: "zephyr", abspath: "/listed/zephyr" },
  { path: "modules/hal/nordic", abspath: "/listed/nordic" },
  { path: "modules/hal/nordic/ext", abspath: "/listed/ext" },
  { path: "modules/lib/cmsis", abspath: "/listed/cmsis" },
];

describe("ProjectPathIndex.classify", () => {
  const index = new ProjectPathIndex(TOPDIR, PROJECTS, false);

  it("marks the project a file belongs to", () => {
    expect(index.classify(at("zephyr", "kernel", "sched.c"))).to.deep.equal({
      reload: false,
      projects: ["/listed/zephyr"],
    });
  });

  it("marks the innermost project of nested ones", () => {
    expect(
      index.classify(at("modules", "hal", "nordic", "ext", "a.c")),
    ).to.deep.equal({ reload: false, projects: ["/listed/ext"] });
    expect(index.classify(at("modules", "hal", "nordic", "b.c"))).to.deep.equal(
      { reload: false, projects: ["/listed/nordic"] },
    );
  });

  it("marks every project inside a folder reported as one event", () => {
    expect(index.classify(at("modules", "hal")).projects).to.have.members([
      "/listed/nordic",
      "/listed/ext",
    ]);
    expect(
      index.classify(at("modules", "hal", "nordic")).projects,
    ).to.have.members(["/listed/nordic", "/listed/ext"]);
  });

  it("reloads the project list for a folder event at or above a project root", () => {
    // A checkout moved into place can come as this one event, with no `.git` event.
    expect(index.classify(at("zephyr")).reload).to.equal(true);
    expect(index.classify(at("modules", "hal")).reload).to.equal(true);
    // A file inside a project does not change what is cloned.
    expect(index.classify(at("zephyr", "kernel")).reload).to.equal(false);
    expect(
      index.classify(at("modules", "hal", "nordic", "b.c")).reload,
    ).to.equal(false);
  });

  it("does not take a project for a sibling sharing its name's start", () => {
    expect(index.classify(at("zephyr-extra", "a.c"))).to.deep.equal({
      reload: false,
      projects: [],
    });
  });

  it("ignores paths outside every project and outside the topdir", () => {
    const nothing = { reload: false, projects: [] };

    expect(index.classify(at("build", "zephyr.elf"))).to.deep.equal(nothing);
    expect(index.classify(path.resolve("/elsewhere/a.c"))).to.deep.equal(
      nothing,
    );
    expect(index.classify(TOPDIR)).to.deep.equal(nothing);
  });

  it("leaves git directories to the git watchers", () => {
    expect(index.classify(at("zephyr", ".git", "HEAD"))).to.deep.equal({
      reload: false,
      projects: [],
    });
    expect(
      index.classify(at("zephyr", ".git", "refs", "heads", "main")),
    ).to.deep.equal({ reload: false, projects: [] });
  });

  it("reloads the project list when a project is cloned or removed", () => {
    expect(index.classify(at("zephyr", ".git"))).to.deep.equal({
      reload: true,
      projects: [],
    });
    // A nested repository that is not a west project changes nothing.
    expect(index.classify(at("zephyr", "vendored", ".git")).reload).to.equal(
      false,
    );
  });

  it("reloads the project list on a workspace configuration change", () => {
    expect(index.classify(at(".west", "config")).reload).to.equal(true);
  });

  it("reloads the project list when a manifest outside every project changes", () => {
    expect(index.classify(at("app", "west.yml")).reload).to.equal(true);
    expect(index.classify(at("app", "submanifests", "x.yaml")).reload).to.equal(
      true,
    );
    // Inside a project, a manifest is read from manifest-rev, not from disk.
    expect(index.classify(at("zephyr", "west.yml")).reload).to.equal(false);
  });

  it("ignores case where the file system does", () => {
    const folded = new ProjectPathIndex(TOPDIR, PROJECTS, true);

    expect(folded.classify(at("Zephyr", "Kernel.c")).projects).to.deep.equal([
      "/listed/zephyr",
    ]);
    expect(index.classify(at("Zephyr", "Kernel.c")).projects).to.deep.equal([]);
  });
});

describe("isGitStateChange", () => {
  it("keeps state files and drops locks and watchman cookies", () => {
    expect(isGitStateChange("HEAD")).to.equal(true);
    expect(isGitStateChange("index")).to.equal(true);
    expect(isGitStateChange("packed-refs")).to.equal(true);
    expect(isGitStateChange("index.lock")).to.equal(false);
    expect(isGitStateChange("HEAD.lock")).to.equal(false);
    expect(isGitStateChange(".watchman-cookie-host-1234-5")).to.equal(false);
  });
});

describe("readGitDirs", () => {
  let root: string;

  before(async () => {
    root = await createTempDir("west-watch-paths-");
    await createLayout(root, [
      "plain/.git/",
      "main/.git/worktrees/wt/",
      "wt/",
      "empty/",
    ]);
    await fs.writeFile(
      path.join(root, "wt", ".git"),
      `gitdir: ${path.join(root, "main", ".git", "worktrees", "wt")}\n`,
    );
    await fs.writeFile(
      path.join(root, "main", ".git", "worktrees", "wt", "commondir"),
      "../..\n",
    );
  });

  after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("uses a .git directory for both", async () => {
    const gitDir = path.join(root, "plain", ".git");

    expect(await readGitDirs(path.join(root, "plain"))).to.deep.equal({
      gitDir,
      commonDir: gitDir,
    });
  });

  it("follows a worktree's .git file to its own and its shared directory", async () => {
    expect(await readGitDirs(path.join(root, "wt"))).to.deep.equal({
      gitDir: path.join(root, "main", ".git", "worktrees", "wt"),
      commonDir: path.join(root, "main", ".git"),
    });
  });

  it("gives nothing without a checkout", async () => {
    expect(await readGitDirs(path.join(root, "empty"))).to.equal(undefined);
    expect(await readGitDirs(path.join(root, "absent"))).to.equal(undefined);
  });
});
