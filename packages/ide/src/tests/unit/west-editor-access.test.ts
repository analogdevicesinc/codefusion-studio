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
import * as os from "node:os";
import * as path from "node:path";
import {
  resolveWestEditorAccess,
  resolveWestEditorAccessOnDisk,
} from "../../zephyr/west-editor/access";

const root = path.resolve("/work");
const at = (...segments: string[]) => path.join(root, ...segments);

describe("resolveWestEditorAccess", () => {
  const workspace = [at("app")];
  const packages = [at("packages", "zephyr-sdk")];

  it("keeps a manifest inside the workspace editable", () => {
    expect(
      resolveWestEditorAccess(at("app", "west.yml"), workspace, packages),
    ).to.equal("editable");
  });

  it("makes a manifest outside every workspace folder read-only", () => {
    expect(
      resolveWestEditorAccess(at("other", "west.yml"), workspace, packages),
    ).to.equal("outside-workspace");
  });

  it("makes a manifest of an installed package read-only", () => {
    expect(
      resolveWestEditorAccess(
        at("packages", "zephyr-sdk", "west.yml"),
        workspace,
        packages,
      ),
    ).to.equal("package");
  });

  it("keeps a package manifest read-only inside the workspace", () => {
    expect(
      resolveWestEditorAccess(
        at("packages", "zephyr-sdk", "west.yml"),
        [root],
        packages,
      ),
    ).to.equal("package");
  });

  it("protects a manifest in a tool search folder", () => {
    const sdk = path.join(root, "cfs", "SDK");

    expect(
      resolveWestEditorAccess(
        path.join(sdk, "zephyr", "zephyr", "west.yml"),
        workspace,
        [...packages, sdk],
      ),
    ).to.equal("package");
  });

  it("checks any of several workspace folders", () => {
    expect(
      resolveWestEditorAccess(
        at("lib", "west.yml"),
        [at("app"), at("lib")],
        [],
      ),
    ).to.equal("editable");
  });

  it("does not match a sibling that only shares a name prefix", () => {
    expect(
      resolveWestEditorAccess(at("app-copy", "west.yml"), workspace, []),
    ).to.equal("outside-workspace");
  });

  it("treats every manifest as outside without a workspace", () => {
    expect(resolveWestEditorAccess(at("app", "west.yml"), [], [])).to.equal(
      "outside-workspace",
    );
  });
});

describe("resolveWestEditorAccessOnDisk", () => {
  let root: string;
  let sdk: string;
  let workspace: string;

  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "west-access-"));
    sdk = path.join(root, "sdk");
    workspace = path.join(root, "workspace");
    await fs.mkdir(sdk);
    await fs.mkdir(workspace);
    await fs.writeFile(path.join(sdk, "west.yml"), "");
    await fs.writeFile(path.join(workspace, "west.yml"), "");
    // A junction needs no privileges on Windows; elsewhere it is a plain symlink.
    await fs.symlink(sdk, path.join(workspace, "sdk"), "junction");
  });

  after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("protects a manifest reached through a link into a protected folder", async () => {
    expect(
      await resolveWestEditorAccessOnDisk(
        path.join(workspace, "sdk", "west.yml"),
        [workspace],
        [sdk],
      ),
    ).to.equal("package");
  });

  it("protects a manifest under a protected folder named through a link", async () => {
    expect(
      await resolveWestEditorAccessOnDisk(
        path.join(sdk, "west.yml"),
        [workspace],
        [path.join(workspace, "sdk")],
      ),
    ).to.equal("package");
  });

  it("keeps an ordinary workspace manifest editable", async () => {
    expect(
      await resolveWestEditorAccessOnDisk(
        path.join(workspace, "west.yml"),
        [workspace],
        [sdk],
      ),
    ).to.equal("editable");
  });

  it("falls back to the path as given when it does not exist", async () => {
    expect(
      await resolveWestEditorAccessOnDisk(
        path.join(workspace, "missing", "west.yml"),
        [workspace],
        [sdk],
      ),
    ).to.equal("editable");
  });
});
