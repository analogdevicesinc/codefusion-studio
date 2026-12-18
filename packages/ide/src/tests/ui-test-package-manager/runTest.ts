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

import * as path from "path";
import * as os from "os";
import { ExTester } from "vscode-extension-tester";
import * as fs from "fs";
import { findVsix } from "../ui-test-utils/vsix-utils";
import { buildSwPackageCatalogZip } from "./sw-package-catalog-fixture";
import { buildSocCatalogZip } from "./soc-catalog-fixture";
import {
  appDataEnvVarName,
  computeAppDataPath,
  computePkgMgrAppDataPath,
  createConanEnvironment,
  installPackages,
  waitForTcpServer,
} from "../ui-test-utils/conan-fixture";

const EXTENSIONS_DIR = path.resolve(
  process.cwd(),
  "src",
  "tests",
  "ui-test-package-manager",
  ".vscode",
);
const COMMON_SETTINGS_PATH = path.resolve(
  process.cwd(),
  "src",
  "tests",
  "common-settings.json",
);

/**
 * Isolates the spawned extension's app-data root to a unique, fresh temp
 * directory for this run - established, with the env var override applied,
 * before cfs-package-manager/cfs-lib are imported (even dynamically, see
 * createConanEnvironment() below), so any module-level default path
 * computation inside those packages resolves inside the fixture rather
 * than a developer's real app-data.
 *
 * A unique `mkdtemp` directory (rather than a fixed path that gets deleted
 * and reused on every run) also means concurrent runs never interfere with
 * each other - deleting a fixed path is itself a race if two runs overlap.
 *
 * Deliberately short and outside the repo: some real packages (e.g.
 * cfs_base_plugins) bundle deeply-nested internal paths, and combined with
 * this repo's own long, deeply-nested directory structure, extraction can
 * exceed Windows' 260-character MAX_PATH limit and fail with ENOENT.
 * @returns the created, isolated app-data root
 * @throws if this platform has no app-data env var to override (currently
 * only macOS) - refusing to run is safer than silently falling back to the
 * developer's real package cache.
 */
function establishIsolatedAppDataRoot(): string {
  const envVarName = appDataEnvVarName();
  if (!envVarName) {
    throw new Error(
      `Platform ${process.platform} cannot isolate the package-manager cache; refusing to run installation tests against the real cache.`,
    );
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cfs-packman-fixture-"));
  process.env[envVarName] = root;
  return root;
}

const FIXTURE_APP_DATA_ROOT = establishIsolatedAppDataRoot();

/** conan_server fixture used by cfs-package-manager's own integration tests */
const CONAN_SERVER_HOST = process.env.CONAN_SERVER_HOST ?? "localhost";
const CONAN_SERVER_PORT = Number(process.env.CONAN_SERVER_PORT ?? "9300");
const CONAN_SERVER_URL = `http://${CONAN_SERVER_HOST}:${CONAN_SERVER_PORT}`;
const CONAN_REMOTE_NAME = "local-test-server";
// Matches the [users] section in packages/cfs-package-manager/test/.conan_server/server.conf
const CONAN_REMOTE_USER = "test_user";
const CONAN_REMOTE_PASSWORD = "test_password";

/** License-free fixture packages already present in the conan_server test data */
const FIXTURE_PACKAGES = [
  { name: "test_pkg1", version: "1.0" },
  { name: "test_pkg2", version: "1.0" },
];

/**
 * Real package from ADI's public Cloudsmith remote ("cfs-public", added
 * automatically by ConanPkgManager.init() - not seeded by this fixture).
 * Installing it requires network access but no myAnalog login, since the
 * remote allows anonymous reads.
 */
const PUBLIC_FIXTURE_PACKAGE = { name: "cfs_base_plugins", version: "2.1.0" };

/**
 * Other versions of {@link PUBLIC_FIXTURE_PACKAGE}, cached locally so the
 * version dropdown has options to pick from. The software catalog (CCM)
 * normally supplies this, but it returns no data without a real myAnalog
 * session - Conan's own cache is a version source too (see
 * buildPackageList() in package-list.ts), so caching extra versions here
 * works around that regardless of catalog/auth state.
 *
 * Deliberately more than the single version the test currently picks: the
 * dropdown should have real options to choose between, not just one.
 */
const PUBLIC_FIXTURE_PACKAGE_OTHER_VERSIONS = ["2.0.0", "2.2.0", "2.3.0"];

/**
 * Fixture "SDK" install containing the bundled offline catalog backups
 * (`Data/SWPackages/catalog.zip`, `Data/SoC/catalog.zip`), pointed at via
 * `cfs.sdk.path`. This is the same fallback a real CFS SDK install provides:
 * both catalog managers auto-import from here whenever their (per-run,
 * isolated - see CATALOG_FIXTURE_DIR below) store is still empty after a
 * (skipped, see checkForUpdates below) refresh attempt - no myAnalog login
 * needed to get real-looking Description/Type/CFS Compatibility/Supported
 * SoCs metadata.
 */
const SDK_FIXTURE_ROOT = path.join(FIXTURE_APP_DATA_ROOT, "sdk-fixture");
const SW_PACKAGE_CATALOG_BACKUP_ZIP = path.join(
  SDK_FIXTURE_ROOT,
  "Data",
  "SWPackages",
  "catalog.zip",
);
const SOC_CATALOG_BACKUP_ZIP = path.join(
  SDK_FIXTURE_ROOT,
  "Data",
  "SoC",
  "catalog.zip",
);

/**
 * Per-run store directory for both the SoC and software package catalogs
 * (they share one store - see getCatalogStoreDir() in package-catalog.ts).
 * Without this override, `cfs.catalogManager.catalogLocation` defaults to
 * the real, persistent `${userHome}/cfs/<version>/.catalog`: an existing
 * catalog there would bypass the fixture import entirely, while an empty
 * one would get populated with this fixture's synthetic data. Isolating it
 * per-run means these tests neither depend on nor modify a developer's
 * real catalog.
 */
const CATALOG_FIXTURE_DIR = path.join(FIXTURE_APP_DATA_ROOT, "catalog");

/**
 * Other real packages on the same public cfs-public remote, installed
 * alongside {@link PUBLIC_FIXTURE_PACKAGE} for broader real-package test
 * coverage. Versions are the latest stable release of each at the time of
 * writing - check `https://api.cloudsmith.io/v1/packages/adi/codefusion-public/`
 * if one of these stops resolving.
 *
 * Deliberately excludes msdk and zephyr: both fail deterministically on
 * Windows for reasons outside seeding's control (msdk hits a
 * path-extraction bug in its own recipe, zephyr's finalize() needs a
 * `bash` the conan subprocess can't find) - not flaky, and not worth the
 * download time or noise since nothing here asserts on them. gperf only
 * needed `acceptLicense: true` (see GPERF_INSTALL_OPTIONS below), so it's
 * included.
 */
const ADDITIONAL_PUBLIC_PACKAGES = [
  { name: "cfs_base_data_models", version: "2.3.0" },
  { name: "zephyr_arm_toolchain", version: "1.0.1" },
];

/** gperf's recipe requires accepting its license before installing. */
const GPERF_PACKAGE = { name: "gperf", version: "3.1.0" };
const GPERF_INSTALL_OPTIONS = { acceptLicense: true };

/**
 * Path to a real myAnalog session file, pre-authenticated once via an
 * interactive login (see `(CFS) myAnalog Login` or `cfsutil myanalog login`)
 * and saved outside the repo. When set, it is copied into the fixture's
 * app-data root so the spawned VS Code instance starts already signed in.
 *
 * This file contains live OAuth tokens - never commit it, and treat it like
 * any other secret (e.g. inject it from a CI secret store).
 */
const CACHED_SESSION_FILE = process.env.CFS_TEST_SESSION_FILE;

/**
 * Mirrors auth-config.ts's computation of the myAnalog session file path, so
 * a cached session lands exactly where the extension (running inside the
 * spawned VS Code instance) will look for it.
 */
function computeSessionFilePath(appDataRoot: string): string {
  return computeAppDataPath(appDataRoot, "session", "Preferences");
}

/**
 * Copies a pre-authenticated session file into the fixture's app-data root,
 * if one was provided via {@link CACHED_SESSION_FILE}, so the Package
 * Manager webview starts already signed in instead of showing its
 * "Sign in to view all packages" banner.
 */
async function seedCachedSession(): Promise<void> {
  if (!CACHED_SESSION_FILE) {
    console.warn(
      "CFS_TEST_SESSION_FILE is not set - the Package Manager will start " +
        "signed out and show its 'Sign in' banner.",
    );
    return;
  }

  const destination = computeSessionFilePath(FIXTURE_APP_DATA_ROOT);
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  await fs.promises.copyFile(CACHED_SESSION_FILE, destination);
  console.log(`Seeded cached myAnalog session at ${destination}`);
}

async function waitForConanServer(timeoutMs = 10000): Promise<void> {
  try {
    await waitForTcpServer(CONAN_SERVER_URL, timeoutMs);
  } catch {
    throw new Error(
      `conan_server is not reachable at ${CONAN_SERVER_URL}. Start it first:\n` +
        "  pip install conan conan-server\n" +
        "  conan_server -d packages/cfs-package-manager/test/.conan_server\n" +
        "See packages/cfs-package-manager/README.md for details.",
    );
  }
}

/**
 * Seeds a throwaway conan cache with a couple of license-free fixture
 * packages, so the Package Manager webview has something real to show
 * without needing a myAnalog login or a developer's local package cache.
 */
async function seedConanFixture(): Promise<void> {
  await waitForConanServer();

  const pkgMgrAppDataPath = computePkgMgrAppDataPath(FIXTURE_APP_DATA_ROOT);
  const conanHome = path.join(pkgMgrAppDataPath, "conan");

  const api = await createConanEnvironment({
    conanHome,
    indexDir: pkgMgrAppDataPath,
    remote: {
      name: CONAN_REMOTE_NAME,
      url: CONAN_SERVER_URL,
      user: CONAN_REMOTE_USER,
      password: CONAN_REMOTE_PASSWORD,
    },
  });

  // Core fixtures: not network-dependent, so a failure here is a real bug
  // worth failing the whole seeding step over.
  await installPackages(api, FIXTURE_PACKAGES, { bestEffort: false });

  // Best-effort: these all come from a real network-dependent remote -
  // don't fail the whole seeding step over one package's install hiccup.
  const bestEffortPublicInstalls = [
    PUBLIC_FIXTURE_PACKAGE,
    ...PUBLIC_FIXTURE_PACKAGE_OTHER_VERSIONS.map((version) => ({
      name: PUBLIC_FIXTURE_PACKAGE.name,
      version,
    })),
    { ...GPERF_PACKAGE, installOptions: GPERF_INSTALL_OPTIONS },
    ...ADDITIONAL_PUBLIC_PACKAGES,
  ];
  const { failed } = await installPackages(api, bestEffortPublicInstalls);
  for (const { package: pkg, error } of failed) {
    console.warn(
      `Could not install ${pkg.name}/${pkg.version} from cfs-public (network issue?): ${error}`,
    );
  }

  await seedCachedSession();

  await buildSwPackageCatalogZip(
    SW_PACKAGE_CATALOG_BACKUP_ZIP,
    PUBLIC_FIXTURE_PACKAGE.name,
    [PUBLIC_FIXTURE_PACKAGE.version, ...PUBLIC_FIXTURE_PACKAGE_OTHER_VERSIONS],
    CONAN_SERVER_URL,
  );

  await buildSocCatalogZip(SOC_CATALOG_BACKUP_ZIP);
}

async function main() {
  const settingsPath =
    process.env.SETTINGS_PATH ?? path.join(EXTENSIONS_DIR, "settings.json");

  try {
    console.log("🌱 Seeding conan fixture cache...");
    await seedConanFixture();
    console.log("✅ Conan fixture cache seeded!\n");

    const commonSettingsRaw = await fs.promises.readFile(
      COMMON_SETTINGS_PATH,
      "utf-8",
    );
    const settingsObj = JSON.parse(commonSettingsRaw) as Record<
      string,
      unknown
    >;
    // Keep catalog fetching offline: the online catalog returns no data
    // without a real myAnalog session anyway, and a refresh attempt here
    // would wipe the offline backups imported below. Description/Type/CFS
    // Compatibility/Supported SoCs instead come from the catalog backup
    // zips seeded in seedConanFixture(), imported into the isolated,
    // per-run CATALOG_FIXTURE_DIR.
    settingsObj["cfs.catalogManager.checkForUpdates"] = false;
    settingsObj["cfs.catalogManager.catalogLocation"] = CATALOG_FIXTURE_DIR;
    settingsObj["cfs.sdk.path"] = SDK_FIXTURE_ROOT;

    // EXTENSIONS_DIR may not exist yet on a fresh checkout.
    await fs.promises.mkdir(EXTENSIONS_DIR, { recursive: true });
    await fs.promises.writeFile(
      settingsPath,
      JSON.stringify(settingsObj, null, 2),
      "utf-8",
    );

    console.log("Settings file successfully created at", settingsPath);

    // Support TEST_PATTERN environment variable for grouping tests by folder.
    // Multiple patterns can be comma-separated, e.g.
    // TEST_PATTERN="suite/package-manager/home-page.test.js,suite/package-manager/packman-end-end.test.js"
    // To run locally pls use the ENV variable TEST_PATTERN="suite/package-manager/home-page.test.js"
    const testPatternRaw = process.env.TEST_PATTERN ?? "**/*test*.js";
    const testPatterns = testPatternRaw
      .split(",")
      .map((pattern) => pattern.trim())
      .filter(Boolean);
    console.log(`Using test pattern(s): ${testPatterns.join(", ")}`);

    const tester = new ExTester(undefined, undefined, EXTENSIONS_DIR);

    console.log(
      "⬇️  Downloading VS Code and ChromeDriver (cached after first run)...",
    );
    await tester.downloadCode();
    await tester.downloadChromeDriver();
    console.log("✅ VS Code and ChromeDriver ready!\n");

    console.log("📥 Installing extension...");
    const vsixPath = await findVsix();
    console.log(`Found extension: ${vsixPath}`);
    await tester.installVsix({ vsixFile: vsixPath });
    console.log("✅ Extension installed!\n");

    const testGlob = testPatterns.map((pattern) =>
      path
        .resolve(__dirname, pattern)
        // glob treats backslashes as escape characters, so Windows absolute
        // paths must use forward slashes or wildcards silently match nothing.
        .split(path.sep)
        .join("/"),
    );
    console.log(`Running tests matching: ${testPatterns.join(", ")}\n`);

    await tester.runTests(testGlob, {
      config: path.resolve(process.cwd(), ".mocharc.js"),
      resources: [],
      settings: settingsPath,
      cleanup: true,
      logLevel: "debug" as any,
      vscodeVersion: "max",
    });

    const reportPath = path.resolve(
      process.cwd(),
      "coverage",
      "test-results.json",
    );

    try {
      if (fs.existsSync(reportPath)) {
        const reportRaw = await fs.promises.readFile(reportPath, "utf-8");
        const report = JSON.parse(reportRaw);

        console.log("\n\n🎯 Test Summary:");
        console.log(`✔ Passed:   ${report.passes?.length || 0}`);
        console.log(`✖ Failed:   ${report.failures?.length || 0}`);
        console.log(`⏳ Pending:  ${report.pending?.length || 0}`);
        console.log(`⏱ Duration: ${report.stats?.duration || 0}ms`);
      } else {
        console.warn("⚠️  No report found at:", reportPath);
      }
    } catch (e) {
      console.error("❌ Failed to parse test summary report:", e);
    }
  } catch (err) {
    console.error("Failed to run test", err);
    process.exit(1);
  } finally {
    await fs.promises.unlink(settingsPath).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
