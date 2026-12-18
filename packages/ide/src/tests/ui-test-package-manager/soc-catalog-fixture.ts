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
 * Builds a `catalog.zip` for `SocCatalog.import()` - the same offline
 * backup mechanism a real CFS SDK install uses - with a single, minimal but
 * schema-valid SoC. Every nested `socID` must equal the SoC's own `id`
 * (cfs-ccm-lib's SocCatalog cross-checks this recursively), so this is kept
 * to one board/core/package to minimize places that constraint could drift.
 * @param zipFilePath - where to write the zip file
 */
export async function buildSocCatalogZip(zipFilePath: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(zipFilePath), { recursive: true });

  // Fictional SoC: deliberately not a real ADI product name/ID, so this
  // fixture can't be mistaken for (or drift out of sync with) real SoC data.
  const socId = "CFS_TEST_SOC";
  const soc = {
    id: socId,
    name: "CFS Test SoC",
    description: "Fixture SoC for Package Manager ExTester tests.",
    family: { id: "cfs-test-soc-family", name: "CFS Test SoC Family" },
    boards: [
      {
        id: "cfs-test-soc-evkit",
        name: "CFS Test SoC EVKIT",
        description: "Fixture evaluation kit.",
        packageIDs: ["cfs-test-soc-wlp"],
        socID: socId,
      },
    ],
    cores: [
      {
        id: "cfs-test-soc-core0",
        name: "Fixture Core",
        dataModelCoreID: "fixture-core",
        extensions: [],
        primary: true,
        socID: socId,
        coreType: {
          id: "fixture-core-type",
          architecture: "ARM",
          isa: "Thumb-2",
        },
      },
    ],
    packages: [
      {
        id: "cfs-test-soc-wlp",
        name: "Fixture Package",
        description: "Fixture package.",
        dataModelPackageID: "fixture-wlp",
        packageType: "WLP",
        socID: socId,
      },
    ],
  };

  const zip = new JSZip();
  // Filename must match cfs-ccm-lib's Catalog.ZIP_FILE_MEMBER for entityTag "soc".
  zip.file("soc-catalog.json", JSON.stringify({ soc: [soc] }));
  await fs.promises.writeFile(
    zipFilePath,
    await zip.generateAsync({ type: "nodebuffer" }),
  );
}
