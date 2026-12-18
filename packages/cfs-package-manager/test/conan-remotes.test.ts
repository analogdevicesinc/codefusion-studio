/**
 *
 * Copyright (c) 2025-2026 Analog Devices, Inc.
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

import { expect, use } from "chai";
import chaiAsPromised from "chai-as-promised";
import fs from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";
import { DatabaseSync } from "node:sqlite";
import sinon from "sinon";
import { ConanPkgManager } from "../src/conan-backend/conan-backend.js";
import { ConanRunner } from "../src/conan-backend/conan-runner.js";
import type {
	CfsManagedPackageRemote,
	CfsPackageRemoteCredential,
	CfsPackageRemoteCredentialClient,
	CfsPackageRemotesProvider
} from "../src/index.js";

use(chaiAsPromised);

interface ConanRemoteConfig {
	name: string;
	url: string;
	provider?: string;
}

interface UserRemoteConfig {
	name: string;
	disabled: boolean;
}

interface RemotesJson {
	remotes: { name: string; url: string }[];
}

type ManagedProviderRemote =
	| (CfsManagedPackageRemote & { auth: { public: true } })
	| (CfsManagedPackageRemote & CfsPackageRemoteCredentialClient);

const conanURL = `http://${process.env.CONAN_SERVER_HOST ?? "localhost"}:${process.env.CONAN_SERVER_PORT ?? "9300"}`;

class MockCfsRemotesProvider implements CfsPackageRemotesProvider {
	public readonly name = "mock-remotes-provider";

	private remotes: ManagedProviderRemote[] = [];

	public getRemotesCalls = 0;

	setRemotes(remotes: ManagedProviderRemote[]): void {
		this.remotes = remotes;
	}

	async getRemotes(): Promise<ManagedProviderRemote[]> {
		this.getRemotesCalls += 1;
		return Promise.resolve(this.remotes);
	}
}

class MockCredentialClient implements CfsPackageRemoteCredentialClient {
	public readonly auth: { public: false; credentialProvider: string };

	public getCredentialCalls = 0;
	public refreshCredentialCalls = 0;

	constructor(
		providerName: string,
		private readonly credential?: CfsPackageRemoteCredential,
		private readonly options: {
			throwOnGetCredential?: boolean;
		} = {}
	) {
		this.auth = { public: false, credentialProvider: providerName };
	}

	async getCredential(): Promise<
		CfsPackageRemoteCredential | undefined
	> {
		this.getCredentialCalls += 1;
		if (this.options.throwOnGetCredential) {
			throw new Error("Failed to fetch remote credential");
		}
		return Promise.resolve(this.credential);
	}

	async refreshCredential(): Promise<void> {
		this.refreshCredentialCalls += 1;
		return Promise.resolve();
	}
}

function managedRemote(
	name: string,
	url: string,
	disabled = false
): CfsManagedPackageRemote & { auth: { public: true } } {
	return {
		name,
		url: new URL(url),
		provider: "mock-remotes-provider",
		custom: false,
		disabled,
		auth: { public: true }
	};
}

function managedRemoteWithAuth(
	name: string,
	url: string,
	credentialClient: MockCredentialClient,
	disabled = false
): CfsManagedPackageRemote & CfsPackageRemoteCredentialClient {
	return {
		...managedRemote(name, url, disabled),
		auth: {
			public: false,
			credentialProvider: credentialClient.auth.credentialProvider
		},
		getCredential: () => credentialClient.getCredential(),
		refreshCredential: () => credentialClient.refreshCredential()
	};
}

/**
 * Replaces the login token Conan stored for a remote, as if it had expired:
 * Conan still reports the remote as logged in, but the server rejects it.
 * @param conanHome - the Conan home holding the `.conan.db` login database
 * @param url - the remote URL
 * @param token - the token to store
 */
function setStoredToken(
	conanHome: string,
	url: string,
	token: string
) {
	const db = new DatabaseSync(path.join(conanHome, ".conan.db"));
	try {
		const { changes } = db
			.prepare(
				"UPDATE users_remotes SET token = ?, refresh_token = NULL WHERE remote_url IN (?, ?)"
			)
			.run(token, url, `${url}/`);
		expect(changes, "stored logins for the remote").to.equal(1);
	} finally {
		db.close();
	}
}

describe("ConanRemotesManager - provider-based and user-custom remotes", function () {
	const testCacheDir = path.join(
		process.cwd(),
		"test_cache_remotes_provider"
	);
	const testConanHome = path.join(testCacheDir, "conan");
	const remotesFilePath = path.join(testConanHome, "remotes.json");
	const customRemotesFilePath = path.join(
		testConanHome,
		"customRemotes.json"
	);
	const userRemotesConfigPath = path.join(
		testConanHome,
		"userRemotesCfg.json"
	);

	async function cleanCache() {
		await fs.rm(testCacheDir, {
			recursive: true,
			force: true
		});
	}

	async function createCustomRemotesFile(
		remotes: ConanRemoteConfig[]
	) {
		await fs.mkdir(testConanHome, { recursive: true });
		await fs.writeFile(
			customRemotesFilePath,
			JSON.stringify({ remotes }, null, 2),
			"utf-8"
		);
	}

	async function readJsonFile<T>(
		filePath: string
	): Promise<T | undefined> {
		try {
			const content = await fs.readFile(filePath, "utf-8");
			return JSON.parse(content) as T;
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === "ENOENT") {
				return undefined;
			}
			throw err;
		}
	}

	async function createApiWithProvider(
		provider: MockCfsRemotesProvider
	) {
		const api = new ConanPkgManager({
			conanHome: testConanHome,
			indexDir: testCacheDir
		});
		await api.registerRemotesProvider(provider);
		return api;
	}

	beforeEach(cleanCache);
	afterEach(() => {
		sinon.restore();
	});
	after(cleanCache);

	describe("initialization with provider remotes", () => {
		it("should initialize remotes.json from provider remotes", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote("cfs-public", "https://example.com/public"),
				managedRemote(
					"cfs-restricted",
					"https://example.com/restricted",
					true
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotesJson =
				await readJsonFile<RemotesJson>(remotesFilePath);
			expect(remotesJson).to.not.equal(undefined);
			expect(remotesJson?.remotes.map((r) => r.name)).to.have.members(
				["cfs-public", "cfs-restricted"]
			);

			const listedRemotes = await api.listRemotes();
			expect(listedRemotes).to.have.lengthOf(2);
			expect(
				listedRemotes.find((r) => r.name === "cfs-public")?.disabled
			).to.equal(false);
			expect(
				listedRemotes.find((r) => r.name === "cfs-restricted")
					?.disabled
			).to.equal(true);
		});

		it("should keep managed remotes disabled when disabled by default and user config does not override", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"disabled-by-default",
					"https://example.com/disabled",
					true
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotes = await api.listRemotes();
			expect(remotes).to.have.lengthOf(1);
			expect(remotes[0].name).to.equal("disabled-by-default");
			expect(remotes[0].disabled).to.equal(true);
		});

		it("should initialize remotes lazily for remote operations but not for local-only list", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote("lazy-managed", "https://lazy.example.com/repo")
			]);

			const api = await createApiWithProvider(provider);

			// Default init does not initialize remotes.
			await api.init();
			expect(provider.getRemotesCalls).to.equal(0);

			// Local package listing should remain local-only.
			await api.list();
			expect(provider.getRemotesCalls).to.equal(0);

			// A remote operation should trigger lazy remotes initialization.
			await api.listRemotes();
			expect(provider.getRemotesCalls).to.be.greaterThan(0);
		});

		it("should preserve user-enabled state for disabled-by-default managed remotes across reinitialization", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-default-disabled",
					"https://persist-enabled.example.com/repo",
					true
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.enableRemote("managed-default-disabled");

			// Simulate next session to force remotes initialization again.
			const apiNextSession = await createApiWithProvider(provider);
			await apiNextSession.init({ initRemotes: true });

			const remotes = await apiNextSession.listRemotes();
			expect(remotes).to.have.lengthOf(1);
			expect(remotes[0].name).to.equal("managed-default-disabled");
			expect(remotes[0].disabled).to.equal(false);
		});

		it("should remove managed remotes when provider is unregistered and leave custom remotes intact", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-persists",
					url: "https://custom-persists.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-to-remove",
					"https://managed-remove.example.com/repo"
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			let remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include.members([
				"custom-persists",
				"managed-to-remove"
			]);

			await api.unregisterRemotesProvider();

			remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include(
				"custom-persists"
			);
			expect(remotes.map((r) => r.name)).to.not.include(
				"managed-to-remove"
			);
		});

		it("should swap managed remotes when provider is replaced and leave custom remotes intact", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-persists",
					url: "https://custom-persists2.example.com/repo"
				}
			]);

			const firstProvider = new MockCfsRemotesProvider();
			firstProvider.setRemotes([
				managedRemote(
					"first-managed",
					"https://first-managed.example.com/repo"
				)
			]);
			const api = await createApiWithProvider(firstProvider);
			await api.init({ initRemotes: true });

			let remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include.members([
				"custom-persists",
				"first-managed"
			]);

			const secondProvider = new MockCfsRemotesProvider();
			secondProvider.setRemotes([
				managedRemote(
					"second-managed",
					"https://second-managed.example.com/repo"
				)
			]);
			await api.registerRemotesProvider(secondProvider);

			remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include.members([
				"custom-persists",
				"second-managed"
			]);
			expect(remotes.map((r) => r.name)).to.not.include(
				"first-managed"
			);
		});
	});

	describe("migration from older installs", () => {
		it("should keep provider-tagged legacy custom entries but ignore them when resolving remotes", async function () {
			await createCustomRemotesFile([
				{
					name: "old-custom-with-provider",
					url: "https://provider-custom.example.com/repo",
					provider: "legacy-provider"
				},
				{
					name: "legacy-managed",
					url: "https://legacy.example.com/repo",
					provider: "legacy-provider"
				},
				{
					name: "plain-custom",
					url: "https://custom.example.com/repo"
				},
				{
					name: "plain-custom",
					url: "https://custom.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"provider-one",
					"https://provider1.example.com/repo"
				),
				managedRemote(
					"provider-two",
					"https://provider2.example.com/repo",
					true
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const customFile = await readJsonFile<{
				remotes: ConanRemoteConfig[];
			}>(customRemotesFilePath);
			expect(customFile).to.not.equal(undefined);
			expect(customFile?.remotes.map((r) => r.name)).to.have.members([
				"plain-custom",
				"legacy-managed",
				"old-custom-with-provider"
			]);
			expect(
				customFile?.remotes.find((r) => r.name === "legacy-managed")
					?.provider
			).to.equal("legacy-provider");
			expect(
				customFile?.remotes.find(
					(r) => r.name === "old-custom-with-provider"
				)?.provider
			).to.equal("legacy-provider");
			expect(
				customFile?.remotes.find((r) => r.name === "plain-custom")
					?.provider
			).to.equal(undefined);

			const remotesJson =
				await readJsonFile<RemotesJson>(remotesFilePath);
			expect(remotesJson?.remotes.map((r) => r.name)).to.have.members(
				["provider-one", "provider-two", "plain-custom"]
			);

			const remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include.members([
				"provider-one",
				"provider-two",
				"plain-custom"
			]);
			expect(remotes.map((r) => r.name)).to.not.include(
				"legacy-managed"
			);
			expect(remotes.map((r) => r.name)).to.not.include(
				"old-custom-with-provider"
			);
		});

		it("should replace custom remote when provider returns same name", async function () {
			await createCustomRemotesFile([
				{
					name: "shared-name",
					url: "https://custom.example.com/old"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"shared-name",
					"https://provider.example.com/new"
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotes = await api.listRemotes();
			expect(remotes).to.have.lengthOf(1);
			expect(remotes[0].name).to.equal("shared-name");
			expect(remotes[0].url.toString()).to.equal(
				"https://provider.example.com/new"
			);
			expect(remotes[0].custom).to.equal(false);
		});

		it("should replace same-url custom remote with managed and explicitly enable managed remote", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-shared-url",
					url: "https://same-url.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-same-url",
					"https://same-url.example.com/repo",
					true
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotes = await api.listRemotes();
			expect(remotes).to.have.lengthOf(1);
			expect(remotes[0].name).to.equal("managed-same-url");
			expect(remotes[0].disabled).to.equal(false);

			const userCfg = await readJsonFile<
				Record<string, UserRemoteConfig>
			>(userRemotesConfigPath);
			expect(userCfg).to.not.equal(undefined);
			expect(userCfg?.["managed-same-url"]?.disabled).to.equal(false);
		});
	});

	describe("enable, disable and add/remove constraints", () => {
		it("should enable and disable both managed and custom remotes", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-toggle",
					url: "https://custom-toggle.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-toggle",
					"https://managed-toggle.example.com/repo"
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await api.disableRemote("managed-toggle");
			await api.disableRemote("custom-toggle");

			let remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "managed-toggle")?.disabled
			).to.equal(true);
			expect(
				remotes.find((r) => r.name === "custom-toggle")?.disabled
			).to.equal(true);

			await api.enableRemote("managed-toggle");
			await api.enableRemote("custom-toggle");

			remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "managed-toggle")?.disabled
			).to.equal(false);
			expect(
				remotes.find((r) => r.name === "custom-toggle")?.disabled
			).to.equal(false);
		});

		it("should keep only one active remote when custom and managed share URL after migration", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-dup-url",
					url: "https://dup-url.example.com/repo"
				}
			]);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-dup-url",
					"https://dup-url.example.com/repo"
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotes = await api.listRemotes();
			expect(remotes).to.have.lengthOf(1);
			expect(remotes[0].name).to.equal("managed-dup-url");
			expect(remotes[0].disabled).to.equal(false);
		});

		it("should reject adding custom remote when another active remote already has the same URL", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-active",
					"https://shared-active.example.com/repo"
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.addRemote(
					"new-custom",
					"https://shared-active.example.com/repo"
				)
			).to.be.rejectedWith(/already exists/i);
		});

		it("should reject adding custom remote when URL only differs by extra slashes", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-active",
					"https://shared-active.example.com/repo"
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.addRemote(
					"new-custom",
					"https://shared-active.example.com/repo//"
				)
			).to.be.rejectedWith(/already exists/i);
		});

		it("should reject adding custom remote when stored URL only differs by a trailing slash", async function () {
			await createCustomRemotesFile([
				{
					name: "existing-trailing-slash",
					url: "https://shared-stored.example.com/repo/"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.addRemote(
					"new-custom",
					"https://shared-stored.example.com/repo"
				)
			).to.be.rejectedWith(/already exists/i);
		});

		it("should allow adding custom remote with duplicate URL when existing remotes with that URL are disabled", async function () {
			await createCustomRemotesFile([
				{
					name: "existing-disabled",
					url: "https://shared-disabled.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			// Reject while the existing remote is still active.
			await expect(
				api.addRemote(
					"new-enabled",
					"https://shared-disabled.example.com/repo"
				)
			).to.be.rejectedWith(/already exists/i);

			// Disable the existing remote, then the add should succeed.
			await api.disableRemote("existing-disabled");

			await api.addRemote(
				"new-enabled",
				"https://shared-disabled.example.com/repo"
			);

			const remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include.members([
				"existing-disabled",
				"new-enabled"
			]);
			expect(
				remotes.find((r) => r.name === "existing-disabled")?.disabled
			).to.equal(true);
			expect(
				remotes.find((r) => r.name === "new-enabled")?.disabled
			).to.equal(false);
		});

		it("should reject enabling a remote if another active remote already has the same URL", async function () {
			await createCustomRemotesFile([
				{
					name: "first-active",
					url: "https://enable-conflict.example.com/repo"
				},
				{
					name: "second-disabled",
					url: "https://enable-conflict.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.disableRemote("second-disabled");

			await expect(
				api.enableRemote("second-disabled")
			).to.be.rejectedWith(/already exists/i);
		});

		it("should reject adding custom remote when name already exists even if existing remote is disabled", async function () {
			await createCustomRemotesFile([
				{
					name: "existing-custom",
					url: "https://existing-custom.example.com/repo"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.disableRemote("existing-custom");

			await expect(
				api.addRemote(
					"existing-custom",
					"https://new-url.example.com/repo"
				)
			).to.be.rejectedWith(/already exists/i);
		});

		it("should reject deleting a managed remote", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-read-only",
					"https://readonly.example.com/repo"
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.deleteRemote("managed-read-only")
			).to.be.rejectedWith(/Only custom remotes can be deleted/i);
		});

		it("should reject custom remote names with characters other than letters, numbers, underscores and hyphens", async function () {
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.addRemote(
					"name with space",
					"https://namecheck.example.com/repo"
				)
			).to.be.rejectedWith(
				/letters, numbers, underscores, and hyphens/i
			);
		});

		it("should accept custom remote names with letters, numbers, underscores and hyphens", async function () {
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await api.addRemote(
				"valid_name_123",
				"https://valid-name.example.com/repo"
			);
			await api.addRemote(
				"valid-name-456",
				"https://valid-name-hyphen.example.com/repo"
			);

			const remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.include("valid_name_123");
			expect(remotes.map((r) => r.name)).to.include("valid-name-456");
		});

		it("should reject adding custom remotes with invalid URLs", async function () {
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.addRemote("valid_name", "notaurl")
			).to.be.rejectedWith(/Invalid URL/i);
		});

		it("should reject adding custom remotes with URLs that do not use http or https", async function () {
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			for (const url of [
				"localhost:9300",
				"ftp://scheme.example.com/repo",
				"file:///tmp/repo",
				"c:\\conan\\repo"
			]) {
				await expect(
					api.addRemote("valid_name", url)
				).to.be.rejectedWith(/must use http or https/i);
			}

			const remotes = await api.listRemotes();
			expect(remotes.map((r) => r.name)).to.not.include("valid_name");
		});

		it("should overwrite provider-tagged legacy custom entry when adding a new custom remote with the same name", async function () {
			await createCustomRemotesFile([
				{
					name: "legacy-name",
					url: "https://legacy-name.example.com/old",
					provider: "legacy-provider"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await api.addRemote(
				"legacy-name",
				"https://legacy-name.example.com/new"
			);

			const customFile = await readJsonFile<{
				remotes: ConanRemoteConfig[];
			}>(customRemotesFilePath);
			expect(customFile).to.not.equal(undefined);

			expect(
				customFile?.remotes.filter((r) => r.name === "legacy-name")
			).to.have.lengthOf(1);
			expect(
				customFile?.remotes.find((r) => r.name === "legacy-name")?.url
			).to.equal("https://legacy-name.example.com/new");
			expect(
				customFile?.remotes.find((r) => r.name === "legacy-name")
					?.provider
			).to.equal(undefined);
		});

		it("should overwrite provider-tagged legacy custom entry when adding a new custom remote with the same URL", async function () {
			await createCustomRemotesFile([
				{
					name: "legacy-url-name",
					url: "https://legacy-url.example.com/repo",
					provider: "legacy-provider"
				}
			]);

			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await api.addRemote(
				"new-name",
				"https://legacy-url.example.com/repo"
			);

			const customFile = await readJsonFile<{
				remotes: ConanRemoteConfig[];
			}>(customRemotesFilePath);
			expect(customFile).to.not.equal(undefined);

			expect(
				customFile?.remotes.find((r) => r.name === "legacy-url-name")
			).to.equal(undefined);
			expect(
				customFile?.remotes.filter(
					(r) => r.url === "https://legacy-url.example.com/repo"
				)
			).to.have.lengthOf(1);
			expect(
				customFile?.remotes.find((r) => r.name === "new-name")
					?.provider
			).to.equal(undefined);
		});
	});

	describe("authentication behavior", () => {
		it("should call managed credential provider methods during initialization", async function () {
			const credentialClient = new MockCredentialClient(
				"managed-auth-provider",
				{
					user: "test_user",
					password: "test_password"
				}
			);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth",
					conanURL,
					credentialClient
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			expect(provider.getRemotesCalls).to.be.greaterThan(0);
			expect(credentialClient.getCredentialCalls).to.be.greaterThan(
				0
			);
			expect(credentialClient.refreshCredentialCalls).to.equal(0);
		});

		it("should reject manual auth changes on managed remotes", async function () {
			const credentialClient = new MockCredentialClient(
				"managed-auth-provider",
				{
					user: "test_user",
					password: "test_password"
				}
			);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth-read-only",
					conanURL,
					credentialClient
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await expect(
				api.login("managed-auth-read-only", "user", "password")
			).to.be.rejectedWith(
				/Cannot set credentials for default remote .*/i
			);
			await expect(
				api.logout("managed-auth-read-only")
			).to.be.rejectedWith(
				/Cannot set credentials for default remote .*/i
			);
		});

		it("should report provider auth failures via listRemotes configError", async function () {
			const failingCredentialClient = new MockCredentialClient(
				"managed-auth-provider",
				undefined,
				{ throwOnGetCredential: true }
			);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth-failing",
					conanURL,
					failingCredentialClient
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotes = await api.listRemotes();
			const remote = remotes.find(
				(r) => r.name === "managed-auth-failing"
			);
			expect(remote?.configError?.code).to.equal(
				"REMOTE_AUTH_FAILED"
			);
			const configErrorCause = remote?.configError?.cause as Error;
			expect(configErrorCause.message).to.match(
				/Failed to fetch remote credential/i
			);
		});

		it("should clear configError when remote auth later succeeds", async function () {
			const failingCredentialClient = new MockCredentialClient(
				"managed-auth-provider",
				undefined,
				{ throwOnGetCredential: true }
			);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth-recovers",
					conanURL,
					failingCredentialClient
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			let remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "managed-auth-recovers")
					?.configError?.code
			).to.equal("REMOTE_AUTH_FAILED");

			const workingCredentialClient = new MockCredentialClient(
				"managed-auth-provider",
				{
					user: "test_user",
					password: "test_password"
				}
			);
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth-recovers",
					conanURL,
					workingCredentialClient
				)
			]);

			remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "managed-auth-recovers")
					?.configError
			).to.equal(undefined);
		});

		it("should not log in again to a managed remote that is logged in", async function () {
			const credentialClient = new MockCredentialClient(
				"managed-auth-provider",
				{ user: "test_user", password: "test_password" }
			);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth-once",
					conanURL,
					credentialClient
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			const calls = credentialClient.getCredentialCalls;

			await api.listRemotes();

			expect(calls).to.be.greaterThan(0);
			expect(credentialClient.getCredentialCalls).to.equal(calls);
		});

		it("should not reuse a login stored by another session", async function () {
			// Two package managers on one Conan home, like two CLI runs with
			// different accounts: the same remote name, URL and Conan home
			const remote = (client: MockCredentialClient) => {
				const provider = new MockCfsRemotesProvider();
				provider.setRemotes([
					managedRemoteWithAuth(
						"managed-auth-shared",
						conanURL,
						client
					)
				]);
				return provider;
			};
			const firstClient = new MockCredentialClient(
				"managed-auth-provider",
				{ user: "test_user", password: "test_password" }
			);
			const first = await createApiWithProvider(remote(firstClient));
			await first.init({ initRemotes: true });
			expect(firstClient.getCredentialCalls).to.be.greaterThan(0);

			const secondClient = new MockCredentialClient(
				"managed-auth-provider",
				{ user: "test_user", password: "test_password" }
			);
			const second = await createApiWithProvider(
				remote(secondClient)
			);
			await second.init({ initRemotes: true });

			// The first session's login is still stored, but not trusted
			expect(secondClient.getCredentialCalls).to.be.greaterThan(0);
		});

		it("should log in again when the stored login is rejected", async function () {
			const credentialClient = new MockCredentialClient(
				"managed-auth-provider",
				{ user: "test_user", password: "test_password" }
			);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemoteWithAuth(
					"managed-auth-renew",
					conanURL,
					credentialClient
				)
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			setStoredToken(testConanHome, conanURL, "rejected-token");
			const getCalls = credentialClient.getCredentialCalls;
			const refreshCalls = credentialClient.refreshCredentialCalls;

			// Still reported as logged in, so the remote set-up does not log in
			await api.listRemotes();
			expect(credentialClient.getCredentialCalls).to.equal(getCalls);

			// The server rejects the token: the command fails to authenticate,
			// the credential is refreshed, and the command runs again
			const plan = await api.getInstallPlan([
				{ name: "private_pkg", version: "1.0" }
			]);
			expect(plan.toInstall).to.deep.include({
				name: "private_pkg",
				version: "1.0"
			});
			expect(
				credentialClient.refreshCredentialCalls
			).to.be.greaterThan(refreshCalls);
		});

		it("should reject auth changes on disabled custom remotes", async function () {
			await createCustomRemotesFile([
				{ name: "disabled-custom-auth", url: conanURL }
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.disableRemote("disabled-custom-auth");

			await expect(
				api.login(
					"disabled-custom-auth",
					"test_user",
					"test_password"
				)
			).to.be.rejectedWith(/is disabled/i);
			await expect(
				api.logout("disabled-custom-auth")
			).to.be.rejectedWith(/is disabled/i);
		});

		it("should allow custom remote manual auth and clearing auth", async function () {
			await createCustomRemotesFile([
				{ name: "custom-auth", url: conanURL }
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			await api.login("custom-auth", "test_user", "test_password");

			let remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "custom-auth")?.auth
			).to.deep.equal({
				public: false,
				username: "test_user"
			});

			await api.logout("custom-auth");

			remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "custom-auth")?.auth
			).to.deep.equal({ public: true });
		});

		it("should keep reporting the auth of custom remotes once disabled", async function () {
			await createCustomRemotesFile([
				{ name: "disabled-private", url: conanURL },
				{
					name: "disabled-public",
					url: "https://disabled-public.example.com/repo"
				}
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.login(
				"disabled-private",
				"test_user",
				"test_password"
			);

			await api.disableRemote("disabled-private");
			await api.disableRemote("disabled-public");
			// Conan no longer reports the auth, so disabling again must keep it
			await api.disableRemote("disabled-private");

			let remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "disabled-private")?.auth
			).to.deep.equal({ public: false, username: "test_user" });
			expect(
				remotes.find((r) => r.name === "disabled-public")?.auth
			).to.deep.equal({ public: true });

			await api.enableRemote("disabled-private");

			remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "disabled-private")?.auth
			).to.deep.equal({ public: false, username: "test_user" });
		});

		it("should save the auth when disabling a custom remote with a single read of the conan remotes", async function () {
			await createCustomRemotesFile([
				{ name: "disable-once", url: conanURL }
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.login("disable-once", "test_user", "test_password");

			const execute = sinon.spy(ConanRunner.prototype, "execute");
			await api.disableRemote("disable-once");

			// A single `conan remote list` and `conan remote list-users`
			const statusReads = execute.args.filter(
				([args]) =>
					args[0] === "remote" &&
					(args[1] === "list" || args[1] === "list-users")
			);
			expect(statusReads).to.have.lengthOf(2);

			const remote = (await api.listRemotes()).find(
				(r) => r.name === "disable-once"
			);
			expect(remote?.auth).to.deep.equal({
				public: false,
				username: "test_user"
			});
		});

		it("should keep reporting the saved auth when enabling a custom remote fails", async function () {
			await createCustomRemotesFile([
				{ name: "enable-fails", url: conanURL }
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.login("enable-fails", "test_user", "test_password");
			await api.disableRemote("enable-fails");

			const execute = ConanRunner.prototype.execute;
			sinon
				.stub(ConanRunner.prototype, "execute")
				.callsFake(async function (this: ConanRunner, args, options) {
					if (args[0] === "remote" && args[1] === "enable") {
						throw new Error("failed to enable remote");
					}
					return execute.call(this, args, options);
				});

			await expect(api.enableRemote("enable-fails")).to.be.rejected;

			// Listing retries enabling it, which fails again
			const remote = (await api.listRemotes()).find(
				(r) => r.name === "enable-fails"
			);
			expect(remote?.disabled).to.equal(true);
			expect(remote?.configError).to.not.equal(undefined);
			expect(remote?.auth).to.deep.equal({
				public: false,
				username: "test_user"
			});
		});

		it("should keep the saved auth of a custom remote disabled for sharing the URL of another", async function () {
			await createCustomRemotesFile([
				{
					name: "url-first",
					url: "https://shared-url.example.com/repo"
				},
				{
					name: "url-second",
					url: "https://shared-url.example.com/repo"
				}
			]);
			// Enabling a remote keeps the auth saved when it was disabled
			await fs.writeFile(
				userRemotesConfigPath,
				JSON.stringify({
					"url-second": {
						name: "url-second",
						disabled: false,
						lastKnownAuth: { public: false, username: "test_user" }
					}
				}),
				"utf-8"
			);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remote = (await api.listRemotes()).find(
				(r) => r.name === "url-second"
			);
			expect(remote?.disabled).to.equal(true);
			expect(remote?.auth).to.deep.equal({
				public: false,
				username: "test_user"
			});
		});

		it("should not report auth for disabled custom remotes without a valid saved auth", async function () {
			await createCustomRemotesFile([
				{
					name: "unknown-auth",
					url: "https://unknown-auth.example.com/repo"
				},
				{
					name: "malformed-auth",
					url: "https://malformed-auth.example.com/repo"
				}
			]);
			await fs.writeFile(
				userRemotesConfigPath,
				JSON.stringify({
					"unknown-auth": { name: "unknown-auth", disabled: true },
					"malformed-auth": {
						name: "malformed-auth",
						disabled: true,
						lastKnownAuth: { public: false }
					}
				}),
				"utf-8"
			);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "unknown-auth")?.auth
			).to.equal(undefined);
			expect(
				remotes.find((r) => r.name === "malformed-auth")?.auth
			).to.equal(undefined);
		});

		it("should drop the saved auth of a disabled custom remote when its URL changes", async function () {
			await createCustomRemotesFile([
				{ name: "url-changed", url: conanURL }
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.login("url-changed", "test_user", "test_password");
			await api.disableRemote("url-changed");

			// The saved auth belongs to the previous URL
			await createCustomRemotesFile([
				{
					name: "url-changed",
					url: "https://url-changed.example.com/repo"
				}
			]);

			const remote = (await api.listRemotes()).find(
				(r) => r.name === "url-changed"
			);
			expect(remote?.url.href).to.equal(
				"https://url-changed.example.com/repo"
			);
			expect(remote?.disabled).to.equal(true);
			expect(remote?.auth).to.equal(undefined);
		});

		it("should drop the saved auth of a disabled custom remote removed from the config", async function () {
			await createCustomRemotesFile([
				{ name: "re-added", url: conanURL }
			]);
			const provider = new MockCfsRemotesProvider();
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.login("re-added", "test_user", "test_password");
			await api.disableRemote("re-added");

			// Removing the remote from conan clears its credentials
			await createCustomRemotesFile([]);
			await api.listRemotes();
			await createCustomRemotesFile([
				{ name: "re-added", url: conanURL }
			]);

			let remote = (await api.listRemotes()).find(
				(r) => r.name === "re-added"
			);
			expect(remote?.disabled).to.equal(true);
			expect(remote?.auth).to.equal(undefined);

			await api.enableRemote("re-added");

			remote = (await api.listRemotes()).find(
				(r) => r.name === "re-added"
			);
			expect(remote?.auth).to.deep.equal({ public: true });
		});
	});

	describe("listing remote states", () => {
		it("should not fetch the provider remotes", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote("cfs-public", "https://example.com/public")
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			const calls = provider.getRemotesCalls;

			const states = await api.listRemoteStates();

			expect(provider.getRemotesCalls).to.equal(calls);
			expect(states).to.deep.include({
				name: "cfs-public",
				url: new URL("https://example.com/public"),
				disabled: false,
				custom: false
			});
		});

		it("should reflect disabled and custom remotes", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-state",
					url: "https://custom.example.com/repo"
				}
			]);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote("cfs-public", "https://example.com/public")
			]);
			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });
			await api.disableRemote("custom-state");

			const states = await api.listRemoteStates();

			expect(
				states.find((r) => r.name === "custom-state")
			).to.include({
				disabled: true,
				custom: true
			});
			expect(states.find((r) => r.name === "cfs-public")).to.include({
				disabled: false,
				custom: false
			});
		});

		it("should not report a managed remote added by another process as custom", async function () {
			const ours = new MockCfsRemotesProvider();
			ours.setRemotes([
				managedRemote("cfs-public", "https://example.com/public")
			]);
			const api = await createApiWithProvider(ours);
			await api.init({ initRemotes: true });

			// Another process on the same Conan home, whose provider lists
			// other managed remotes (e.g. a CLI run with another account)
			const theirs = new MockCfsRemotesProvider();
			theirs.setRemotes([
				managedRemote("cfs-other", "https://example.com/other")
			]);
			const other = await createApiWithProvider(theirs);
			await other.init({ initRemotes: true });

			const states = await api.listRemoteStates();

			expect(states.find((r) => r.name === "cfs-other")).to.include({
				custom: false
			});
		});

		it("should apply the config once if not applied yet", async function () {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote("cfs-public", "https://example.com/public")
			]);
			const api = await createApiWithProvider(provider);
			await api.init();

			const states = await api.listRemoteStates();

			expect(provider.getRemotesCalls).to.be.greaterThan(0);
			expect(states.map((r) => r.name)).to.include("cfs-public");
		});
	});

	describe("remote listing cache", () => {
		afterEach(() => mock.restoreAll());

		async function createCachedApi() {
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote("cache-first", "https://example.com/first"),
				managedRemote("cache-second", "https://example.com/second")
			]);
			const api = await createApiWithProvider(provider);
			await api.init();
			await createCustomRemotesFile([]);
			await fs.writeFile(userRemotesConfigPath, "{}");
			const execute = mock.method(ConanRunner.prototype, "execute");
			const result = await api.listRemotes();
			expect(result.every((r) => !r.configError)).to.equal(true);
			const calls = execute.mock.callCount();
			expect(await api.listRemotes()).to.deep.equal(result);
			expect(execute.mock.callCount()).to.equal(calls);
			return { api, provider, execute, result };
		}

		for (const filename of [
			"remotes.json",
			"customRemotes.json",
			"userRemotesCfg.json",
			".conan.db"
		]) {
			it(`invalidates the cache when an external writer touches ${filename}`, async () => {
				const { api, execute, result } = await createCachedApi();
				const file = path.join(testConanHome, filename);
				const stat = await fs.stat(file);
				await fs.utimes(
					file,
					stat.atime,
					new Date(stat.mtimeMs + 10_000)
				);
				const calls = execute.mock.callCount();
				expect(await api.listRemotes()).to.deep.equal(result);
				expect(execute.mock.callCount()).to.be.greaterThan(calls);
			});
		}

		it("applies custom remote configuration changed by an external writer", async () => {
			const { api, execute } = await createCachedApi();
			await createCustomRemotesFile([
				{ name: "external-custom", url: "https://example.com/custom" }
			]);
			const calls = execute.mock.callCount();
			const result = await api.listRemotes();
			expect(result.map((r) => r.name)).to.include("external-custom");
			expect(execute.mock.callCount()).to.be.greaterThan(calls);
		});

		it("applies user overrides changed by an external writer", async () => {
			const { api, execute } = await createCachedApi();
			await fs.writeFile(
				userRemotesConfigPath,
				JSON.stringify({
					"cache-first": { name: "cache-first", disabled: true }
				})
			);
			const calls = execute.mock.callCount();
			const result = await api.listRemotes();
			expect(
				result.find((r) => r.name === "cache-first")?.disabled
			).to.equal(true);
			expect(execute.mock.callCount()).to.be.greaterThan(calls);
		});

		it("invalidates the cache when the provider changes during the TTL", async () => {
			const { api, provider, execute } = await createCachedApi();
			provider.setRemotes([
				managedRemote(
					"cache-replacement",
					"https://example.com/replacement"
				)
			]);
			const calls = execute.mock.callCount();
			const result = await api.listRemotes();
			expect(result.map((r) => r.name)).to.deep.equal([
				"cache-replacement"
			]);
			expect(execute.mock.callCount()).to.be.greaterThan(calls);
		});

		it("discards cached results if the provider is replaced while cache validation is pending", async () => {
			const {
				api,
				provider,
				execute,
				result: original
			} = await createCachedApi();
			const originalRemotes = await provider.getRemotes();
			let validationEntered!: () => void;
			const entered = new Promise<void>((resolve) => {
				validationEntered = resolve;
			});
			let resumeValidation!: () => void;
			const resumed = new Promise<void>((resolve) => {
				resumeValidation = resolve;
			});
			mock.method(provider, "getRemotes", async () => {
				validationEntered();
				await resumed;
				return originalRemotes;
			});

			const replacement = new MockCfsRemotesProvider();
			replacement.setRemotes([
				managedRemote(
					"replacement-provider",
					"https://example.com/replacement"
				)
			]);
			const calls = execute.mock.callCount();
			const listing = api.listRemotes();
			try {
				await Promise.race([
					entered,
					listing.then(() => {
						throw new Error(
							"Listing completed before cache validation was paused"
						);
					})
				]);
				await api.registerRemotesProvider(replacement);
			} finally {
				resumeValidation();
				await Promise.allSettled([listing]);
			}

			const remotes = await listing;
			expect(remotes).not.to.deep.equal(original);
			expect(remotes.map((remote) => remote.name)).to.deep.equal([
				"replacement-provider"
			]);
			expect(replacement.getRemotesCalls).to.be.greaterThan(0);
			expect(execute.mock.callCount()).to.be.greaterThan(calls);
		});

		it("keeps the cache when only the provider's list order changes", async () => {
			const { api, provider, execute, result } =
				await createCachedApi();
			provider.setRemotes((await provider.getRemotes()).reverse());
			const calls = execute.mock.callCount();
			expect(await api.listRemotes()).to.deep.equal(result);
			expect(execute.mock.callCount()).to.equal(calls);
		});

		it("constructs independent URLs and auth objects for each listing", async () => {
			const { api, execute, result } = await createCachedApi();
			const expected = result[0].url.href;
			result[0].url.pathname = "/mutated";
			if (result[0].auth) {
				result[0].auth.public = false;
			}
			const calls = execute.mock.callCount();
			const cached = await api.listRemotes();
			expect(cached[0].url.href).to.equal(expected);
			expect(cached[0].auth).to.deep.equal({ public: true });
			cached[0].url.pathname = "/mutated-again";
			const next = await api.listRemotes();
			expect(next[0].url.href).to.equal(expected);
			expect(next[0].auth).not.to.equal(cached[0].auth);
			expect(execute.mock.callCount()).to.equal(calls);
		});

		it("serves an updated result immediately after disabling a remote", async () => {
			const { api, execute } = await createCachedApi();
			await api.disableRemote("cache-first");
			const calls = execute.mock.callCount();
			const remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "cache-first")?.disabled
			).to.equal(true);
			expect(
				remotes.find((r) => r.name === "cache-second")?.disabled
			).to.equal(false);
			expect(execute.mock.callCount()).to.be.greaterThan(calls);
		});

		it("serves an updated result immediately after enabling a remote", async () => {
			const { api, execute } = await createCachedApi();
			await api.disableRemote("cache-first");
			await api.enableRemote("cache-first");
			const calls = execute.mock.callCount();
			const remotes = await api.listRemotes();
			expect(
				remotes.find((r) => r.name === "cache-first")?.disabled
			).to.equal(false);
			expect(
				remotes.find((r) => r.name === "cache-second")?.disabled
			).to.equal(false);
			expect(execute.mock.callCount()).to.be.greaterThan(calls);
		});
	});

	describe("conan config updates", () => {
		it("should write remotes.json with expected managed and custom remotes on initialization", async function () {
			await createCustomRemotesFile([
				{
					name: "custom-config-check",
					url: "https://custom-config.example.com/repo"
				}
			]);
			const provider = new MockCfsRemotesProvider();
			provider.setRemotes([
				managedRemote(
					"managed-config-check",
					"https://managed-config.example.com/repo"
				)
			]);

			const api = await createApiWithProvider(provider);
			await api.init({ initRemotes: true });

			const remotesJson =
				await readJsonFile<RemotesJson>(remotesFilePath);
			expect(remotesJson).to.not.equal(undefined);
			expect(remotesJson?.remotes).to.not.equal(undefined);
			expect(remotesJson?.remotes.map((r) => r.name)).to.have.members(
				["custom-config-check", "managed-config-check"]
			);
		});
	});
});
