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
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";

/**
 * Must match an enabled Conan remote's URL (see
 * DefaultConanCloudsmithRemotesProvider in cfs-lib) - filterByEnabledRemotes()
 * in package-list.ts hides any catalog entry whose repo.repoUrl doesn't.
 */
const CFS_PUBLIC_REPO_URL = "https://conan.cloudsmith.io/adi/codefusion-public";

/**
 * Builds a `catalog.zip` for `SWPackageCatalog.import()` - the same offline
 * backup mechanism a real CFS SDK install uses - with one entry per version,
 * matching the `zSWPackage` schema. Description/license are the real values
 * published for this package on the public Cloudsmith remote; Supported
 * SoCs/Type/CFS Compatibility aren't available without a login, so they're
 * plausible placeholders.
 * @param zipFilePath - where to write the zip file
 * @param name - package name shared by all versions
 * @param versions - versions to include
 * @param licenseFixtureRemoteUrl - local Conan server hosting the licensed test package
 */
export async function buildSwPackageCatalogZip(
  zipFilePath: string,
  name: string,
  versions: readonly string[],
  licenseFixtureRemoteUrl: string,
): Promise<void> {
  await fs.promises.mkdir(path.dirname(zipFilePath), { recursive: true });

  const swpackage = versions.map((version) => ({
    id: `${name}-${version}`,
    name,
    version,
    license: "Apache-2.0",
    description: "CFS plugins for MAX32XXX, MAX78XXX and SHARC-FX families",
    type: "plugin",
    cfsVersionConstraint: ">=2.0.0",
    compatibleHardware: { soc: ["MAX32655", "MAX32690", "MAX78002"] },
    repo: {
      id: "cfs-public",
      repoName: "cfs-public",
      repoUrl: CFS_PUBLIC_REPO_URL,
      packageFormat: "conan",
      authRequired: false,
      disabledByDefault: false,
    },
  }));
  swpackage.push({
    id: "test_pkg_with_license1-1.0.0",
    name: "test_pkg_with_license1",
    version: "1.0.0",
    license: "Apache-2.0",
    description: "Test package with an exported Apache 2.0 license",
    type: "tool",
    cfsVersionConstraint: ">=2.0.0",
    compatibleHardware: { soc: [] },
    repo: {
      id: "local-test-server",
      repoName: "local-test-server",
      repoUrl: licenseFixtureRemoteUrl,
      packageFormat: "conan",
      authRequired: false,
      disabledByDefault: false,
    },
  });

  const zip = new JSZip();
  // Filename must match cfs-ccm-lib's Catalog.ZIP_FILE_MEMBER for entityTag "swpackage".
  zip.file("swpackage-catalog.json", JSON.stringify({ swpackage }));
  await fs.promises.writeFile(
    zipFilePath,
    await zip.generateAsync({ type: "nodebuffer" }),
  );
}
