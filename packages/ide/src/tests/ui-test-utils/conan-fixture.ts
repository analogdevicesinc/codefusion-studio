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
import * as net from "net";
import * as path from "path";

/**
 * Minimal local shapes mirroring cfs-package-manager's own types. A static
 * `import type` of that ESM-only package from this CommonJS project needs a
 * `resolution-mode` attribute, and dynamic `import()` (used below, where the
 * real class is loaded) doesn't carry type information back with it - so
 * these are declared locally rather than imported.
 */
export interface CfsPackageReference {
  name: string;
  version: string;
}

export interface CfsPackageInstallOptions {
  acceptLicense?: boolean;
  [key: string]: unknown;
}

export interface CfsPackageManagerProvider {
  install(
    reference: CfsPackageReference,
    options?: CfsPackageInstallOptions,
  ): Promise<CfsPackageReference[]>;
  listCache(pattern?: string): Promise<Array<{ reference: CfsPackageReference }>>;
  disableRemote(name: string): Promise<void>;
}

/**
 * Waits for a TCP endpoint to accept connections, polling every 500ms.
 * Used to wait for a local conan_server fixture to finish starting up.
 * @param url - the endpoint, e.g. `http://localhost:9300`
 * @param timeoutMs - how long to wait before giving up. Default is 10000ms.
 * @throws if the endpoint is still unreachable after `timeoutMs`.
 */
export async function waitForTcpServer(
  url: string,
  timeoutMs = 10000,
): Promise<void> {
  const { hostname, port } = new URL(url);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const reachable = await new Promise<boolean>((resolve) => {
      const socket = net.createConnection({
        host: hostname,
        port: Number(port),
      });
      const timer = setTimeout(
        () => {
          socket.destroy();
          resolve(false);
        },
        Math.max(0, deadline - Date.now()),
      );
      socket.once("connect", () => {
        clearTimeout(timer);
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => {
        clearTimeout(timer);
        socket.destroy();
        resolve(false);
      });
    });

    if (reachable) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Server at ${url} did not become reachable within ${timeoutMs}ms.`);
}

/** A custom Conan remote to register and log into, alongside the managed Cloudsmith remotes. */
export interface ConanRemoteConfig {
  name: string;
  url: string;
  user: string;
  password: string;
}

export interface ConanEnvironmentOptions {
  /** Where Conan stores its local cache/config - caller-supplied so it can be isolated per suite. */
  conanHome: string;
  /** Where the package manager's own index/`.cfsPackages` file lives. */
  indexDir: string;
  /** Custom remote to register and log into (e.g. a local conan_server test fixture). */
  remote: ConanRemoteConfig;
  /**
   * Managed Cloudsmith remotes (e.g. "cfs-public") to disable after
   * registration, for scenarios that must stay fully local/offline - e.g.
   * a startup-performance test, which should only ever exercise the local
   * conan_server fixture. Remotes not listed here stay enabled (the
   * default - e.g. the Package Manager install-flow suite needs cfs-public
   * enabled to install real public packages).
   */
  disableManagedRemotes?: readonly string[];
}

/**
 * Constructs and initializes a `ConanPkgManager` pointed at an isolated
 * conanHome/indexDir, with the managed Cloudsmith remotes registered and a
 * persistent login to the given custom remote - the common setup any
 * ExTester suite that needs a working Conan backend shares.
 *
 * Logging in (rather than logging out/deleting the remote afterward) keeps
 * it resolvable for later installs/searches in the same test run.
 * @param options - isolated paths and the custom remote to log into
 * @returns an initialized, logged-in package manager instance
 */
export async function createConanEnvironment(
  options: ConanEnvironmentOptions,
): Promise<CfsPackageManagerProvider> {
  // cfs-package-manager is ESM-only; CommonJS test projects must load it via
  // a dynamic import rather than a static one.
  const { ConanPkgManager } = await import("cfs-package-manager");
  const { DefaultConanCloudsmithRemotesProvider } = await import("cfs-lib");

  const api = new ConanPkgManager({
    conanHome: options.conanHome,
    indexDir: options.indexDir,
  });

  await api.init();
  // Managed remotes like "cfs-public" only activate once a remotes provider
  // is registered - the real extension does this via extension.ts; standalone
  // test seeding needs the same call to get the same remotes.
  await api.registerRemotesProvider(
    new DefaultConanCloudsmithRemotesProvider(),
  );
  for (const name of options.disableManagedRemotes ?? []) {
    await api.disableRemote(name);
  }
  await api.addRemote(options.remote.name, options.remote.url);
  await api.login(
    options.remote.name,
    options.remote.user,
    options.remote.password,
  );

  return api;
}

/** A package to install, with its own install options (e.g. license acceptance). */
export type PackageToInstall = CfsPackageReference & {
  installOptions?: CfsPackageInstallOptions;
};

export interface PackageInstallFailure {
  package: CfsPackageReference;
  error: string;
}

export interface InstallPackagesResult {
  installed: CfsPackageReference[];
  failed: PackageInstallFailure[];
}

/**
 * Installs each package reference individually.
 *
 * Defaults to best-effort: a hiccup on one package (e.g. a network-dependent
 * remote) is collected in `failed` rather than thrown, so seeding a broad
 * package list for catalog coverage doesn't fail over one package. Pass
 * `bestEffort: false` to rethrow on the first failure instead - appropriate
 * for packages the caller actually depends on being present.
 * @param api - an initialized package manager (see {@link createConanEnvironment})
 * @param packages - package references to install, one at a time
 * @param options.bestEffort - collect failures instead of throwing. Default true.
 * @returns which packages installed successfully and which failed (with best-effort)
 */
export async function installPackages(
  api: CfsPackageManagerProvider,
  packages: readonly PackageToInstall[],
  options?: { bestEffort?: boolean },
): Promise<InstallPackagesResult> {
  const bestEffort = options?.bestEffort ?? true;
  const installed: CfsPackageReference[] = [];
  const failed: PackageInstallFailure[] = [];

  for (const pkg of packages) {
    const reference = { name: pkg.name, version: pkg.version };
    try {
      await api.install(reference, pkg.installOptions);
      installed.push(reference);
    } catch (error) {
      if (!bestEffort) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      failed.push({ package: reference, error: message });
    }
  }

  return { installed, failed };
}

/**
 * Verifies every given package reference actually landed in Conan's local
 * cache - useful to catch regressions where `install()` resolves without
 * throwing but the package never actually got cached (e.g. lock contention).
 * @param api - an initialized package manager
 * @param packages - package references to check
 * @returns the subset of `packages` that are NOT present in the local cache
 */
export async function verifyPackagesCached(
  api: CfsPackageManagerProvider,
  packages: readonly CfsPackageReference[],
): Promise<CfsPackageReference[]> {
  const missing: CfsPackageReference[] = [];

  for (const pkg of packages) {
    const cached = await api.listCache(`${pkg.name}/${pkg.version}`);
    if (cached.length === 0) {
      missing.push(pkg);
    }
  }

  return missing;
}

/**
 * Mirrors env-paths' per-platform "com.analog.cfs" app-data layout, so
 * fixture files land exactly where the extension (running inside the
 * spawned VS Code instance) will look for them. `macCategory` differs by
 * consumer: cfs-package-manager uses env-paths' "data" category (Application
 * Support), auth-config.ts uses "config" (Preferences).
 * @param appDataRoot - the isolated app-data root for this test run
 * @param leaf - the final path segment (e.g. "packages", "session")
 * @param macCategory - which macOS Library subfolder this consumer uses
 * @returns the computed path
 */
export function computeAppDataPath(
  appDataRoot: string,
  leaf: string,
  macCategory: "Application Support" | "Preferences",
): string {
  const appName = "com.analog.cfs";

  if (process.platform === "win32") {
    return path.join(appDataRoot, appName, "Data", leaf);
  }

  if (process.platform === "darwin") {
    return path.join(appDataRoot, "Library", macCategory, appName, leaf);
  }

  // Linux (and other XDG-compliant platforms)
  return path.join(appDataRoot, appName, leaf);
}

/** Where cfs-package-manager stores its cache/index, under an isolated app-data root. */
export function computePkgMgrAppDataPath(appDataRoot: string): string {
  return computeAppDataPath(appDataRoot, "packages", "Application Support");
}

/** Env var that env-paths reads to resolve the app-data root for the current platform. */
export function appDataEnvVarName(): string | undefined {
  if (process.platform === "win32") return "LOCALAPPDATA";
  if (process.platform === "darwin") return undefined; // not overridable via env
  return "XDG_DATA_HOME";
}
