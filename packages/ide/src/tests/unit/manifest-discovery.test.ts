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

import { expect } from "chai";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  findManifestPaths,
  findWorkspaceManifestPaths,
  invalidateManifestCache,
} from "../../utils/manifest-discovery";

const MANIFEST_FILE_NAME = ".cfsdependencies";

function touch(root: string, ...segments: string[]): string {
  const file = path.join(root, ...segments);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "{}");
  return file;
}

describe("manifest discovery", () => {
  let root: string;

  beforeEach(() => {
    invalidateManifestCache();
    root = fs.mkdtempSync(path.join(os.tmpdir(), "cfs-manifest-"));
  });

  afterEach(() => {
    invalidateManifestCache();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("finds root and nested manifests but skips node_modules and .git", async () => {
    const rootManifest = touch(root, MANIFEST_FILE_NAME);
    const nested = touch(root, "app", "sub", MANIFEST_FILE_NAME);
    touch(root, "node_modules", "pkg", MANIFEST_FILE_NAME);
    touch(root, "mod", ".git", "x", MANIFEST_FILE_NAME);
    touch(root, `not${MANIFEST_FILE_NAME}`);

    const found = (await findManifestPaths(root, MANIFEST_FILE_NAME)).map((p) =>
      path.normalize(p),
    );

    expect(found.sort()).to.deep.equal([rootManifest, nested].sort());
  });

  it("reuses the result until invalidated", async () => {
    touch(root, MANIFEST_FILE_NAME);
    const first = findManifestPaths(root, MANIFEST_FILE_NAME);
    expect(await findManifestPaths(root, MANIFEST_FILE_NAME)).to.have.length(1);
    expect(await first).to.have.length(1);

    touch(root, "late", MANIFEST_FILE_NAME);
    expect(await findManifestPaths(root, MANIFEST_FILE_NAME)).to.have.length(1);

    invalidateManifestCache();
    expect(await findManifestPaths(root, MANIFEST_FILE_NAME)).to.have.length(2);
  });

  it("returns a copy so callers cannot corrupt the cache", async () => {
    touch(root, MANIFEST_FILE_NAME);
    const first = await findManifestPaths(root, MANIFEST_FILE_NAME);
    first.push("junk");
    expect(await findManifestPaths(root, MANIFEST_FILE_NAME)).to.have.length(1);
  });

  it("searches only the configured folders and rechecks the workspace-file manifest", async () => {
    const appA = path.join(root, "app-a");
    const nestedManifest = touch(appA, "sub", MANIFEST_FILE_NAME);
    touch(root, "app-b", MANIFEST_FILE_NAME);

    const find = async () =>
      (
        await findWorkspaceManifestPaths([appA], MANIFEST_FILE_NAME, root)
      ).sort();

    expect(await find()).to.deep.equal([nestedManifest]);

    const besideWorkspaceFile = touch(root, MANIFEST_FILE_NAME);
    expect(await find()).to.deep.equal(
      [nestedManifest, besideWorkspaceFile].sort(),
    );

    fs.rmSync(besideWorkspaceFile);
    expect(await find()).to.deep.equal([nestedManifest]);
  });

  it("lists a manifest once when the workspace file sits in a configured folder", async () => {
    const manifest = touch(root, MANIFEST_FILE_NAME);

    expect(
      await findWorkspaceManifestPaths([root], MANIFEST_FILE_NAME, root),
    ).to.deep.equal([manifest]);
  });

  it("rescans when a cached manifest vanished with its parent directory", async () => {
    const kept = touch(root, MANIFEST_FILE_NAME);
    touch(root, "app", "sub", MANIFEST_FILE_NAME);
    expect(await findManifestPaths(root, MANIFEST_FILE_NAME)).to.have.length(2);

    fs.renameSync(path.join(root, "app"), path.join(root, "renamed"));

    const found = (await findManifestPaths(root, MANIFEST_FILE_NAME)).map((p) =>
      path.normalize(p),
    );
    expect(found.sort()).to.deep.equal(
      [kept, path.join(root, "renamed", "sub", MANIFEST_FILE_NAME)].sort(),
    );

    fs.rmSync(path.join(root, "renamed"), { recursive: true });
    expect(
      (await findManifestPaths(root, MANIFEST_FILE_NAME)).map((p) =>
        path.normalize(p),
      ),
    ).to.deep.equal([kept]);
  });

  it("caches per root", async () => {
    touch(root, MANIFEST_FILE_NAME);
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "cfs-manifest-"));
    try {
      expect(await findManifestPaths(root, MANIFEST_FILE_NAME)).to.have.length(
        1,
      );
      expect(await findManifestPaths(other, MANIFEST_FILE_NAME)).to.have.length(
        0,
      );
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
  });
});
