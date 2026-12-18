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
import fs from "node:fs/promises";
import path from "node:path";
import { ConanPkgManager } from "../src/conan-backend/conan-backend.js";

const conanURL = `http://${process.env.CONAN_SERVER_HOST ?? "localhost"}:${process.env.CONAN_SERVER_PORT ?? "9300"}`;

/**
 * Guards addRemote()'s persistence contract: it must record the remote in
 * customRemotes.json (not just run a bare `conan remote add`), so the remote
 * survives a fresh ConanPkgManager instance reconciling its config on
 * init() via applyRemotesConfig() - which removes any current conan remote
 * that isn't present in that resolved config. A regression here (e.g.
 * swapping addRemote() for a raw CLI call) would otherwise only surface as
 * a confusing "remote missing" failure much later, in an unrelated suite
 * that happens to reuse a seeded conanHome across a fresh instance.
 */
describe("Remote persistence across ConanPkgManager instances", function () {
	const testCacheDir = path.join(
		process.cwd(),
		"test_cache_remote_persistence"
	);
	const testConfigDir = path.join(
		process.cwd(),
		"test_config_remote_persistence"
	);
	const testConanHome = path.join(testCacheDir, "conan");
	const remoteName = "local-test-server";

	async function clean() {
		await Promise.all([
			fs.rm(testCacheDir, { recursive: true, force: true }),
			fs.rm(testConfigDir, { recursive: true, force: true })
		]);
	}

	before(async function () {
		await clean();
		await fs.cp(
			path.resolve("./src/conan-backend/config"),
			testConfigDir,
			{
				recursive: true,
				force: true
			}
		);
	});
	after(clean);

	function createApi(): ConanPkgManager {
		return new ConanPkgManager({
			conanHome: testConanHome,
			indexDir: testCacheDir,
			conanConfigPath: testConfigDir
		});
	}

	it("keeps a remote added via addRemote() after a fresh instance reconciles its config", async function () {
		const first = createApi();
		await first.init();
		await first.addRemote(remoteName, conanURL);

		// A brand-new instance pointed at the same conanHome - init() runs
		// applyRemotesConfig(), which would delete the remote here if it
		// weren't actually persisted in customRemotes.json.
		const second = createApi();
		await second.init();

		const remotes = await second.listRemotes();
		expect(remotes.map((r) => r.name)).to.include(remoteName);
	});
});
