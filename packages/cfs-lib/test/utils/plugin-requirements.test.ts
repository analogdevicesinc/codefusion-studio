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
import type { CfsConfig, CfsWorkspace } from "cfs-types";
import {
	getRequiredConfigPlugins,
	getRequiredWorkspacePlugins,
	normalizePluginVersion
} from "../../src/utils/plugin-requirements.js";

describe("normalizePluginVersion()", () => {
	it("should treat a missing version or the string 'undefined' as the latest version", () => {
		expect(normalizePluginVersion(undefined)).to.equal(undefined);
		expect(normalizePluginVersion("")).to.equal(undefined);
		expect(normalizePluginVersion("undefined")).to.equal(undefined);
	});

	it("should keep versions and ranges", () => {
		expect(normalizePluginVersion("1.0.0")).to.equal("1.0.0");
		expect(normalizePluginVersion("^2")).to.equal("^2");
	});
});

describe("getRequiredWorkspacePlugins()", () => {
	const project = (overrides: Record<string, unknown> = {}) => ({
		id: "proj",
		name: "proj",
		isEnabled: true,
		pluginId: "com.example.plugin",
		pluginVersion: "1.0.0",
		...overrides
	});

	const required = (
		projects: Record<string, unknown>[] | undefined
	) =>
		getRequiredWorkspacePlugins({
			workspaceName: "test-workspace",
			location: "./test",
			projects
		} as unknown as CfsWorkspace);

	it("should return the plugin of every enabled project", () => {
		expect(
			required([
				project(),
				project({
					pluginId: "com.example.other",
					pluginVersion: "^2"
				})
			])
		).to.deep.equal([
			{ id: "com.example.plugin", version: "1.0.0" },
			{ id: "com.example.other", version: "^2" }
		]);
	});

	it("should skip disabled projects, except the primary one", () => {
		expect(
			required([
				project({ pluginId: "com.example.a", isEnabled: false }),
				project({
					pluginId: "com.example.b",
					isEnabled: undefined
				}),
				project({
					pluginId: "com.example.c",
					isEnabled: false,
					isPrimary: true
				})
			])
		).to.deep.equal([{ id: "com.example.c", version: "1.0.0" }]);
	});

	it("should treat a missing version or the string 'undefined' as the latest version", () => {
		expect(
			required([
				project({ pluginVersion: undefined }),
				project({ pluginVersion: "undefined" }),
				project({ pluginVersion: "" })
			]).map((plugin) => plugin.version)
		).to.deep.equal([undefined, undefined, undefined]);
	});

	it("should only include the first primary project if it is disabled", () => {
		expect(
			required([
				project({
					pluginId: "com.example.secure",
					isEnabled: false,
					isPrimary: true
				}),
				project({
					pluginId: "com.example.non-secure",
					isEnabled: false,
					isPrimary: true
				})
			])
		).to.deep.equal([{ id: "com.example.secure", version: "1.0.0" }]);
	});

	it("should include every enabled project, even with several primary projects", () => {
		expect(
			required([
				project({
					pluginId: "com.example.secure",
					isPrimary: true
				}),
				project({
					pluginId: "com.example.non-secure",
					isPrimary: true
				})
			]).map((plugin) => plugin.id)
		).to.deep.equal(["com.example.secure", "com.example.non-secure"]);
	});

	it("should ignore projects without a plugin ID", () => {
		expect(
			required([
				project({ pluginId: undefined }),
				project({ pluginId: "" })
			])
		).to.deep.equal([]);
	});

	it("should return nothing for a workspace without projects", () => {
		expect(required([])).to.deep.equal([]);
		expect(required(undefined)).to.deep.equal([]);
	});
});

describe("getRequiredConfigPlugins()", () => {
	const required = (projects: Record<string, unknown>[]) =>
		getRequiredConfigPlugins({
			Projects: projects
		} as unknown as CfsConfig);

	it("should return the plugin of every project", () => {
		expect(
			required([
				{ PluginId: "com.example.a", PluginVersion: "1.0.0" },
				{ PluginId: "com.example.b", PluginVersion: "^2" }
			])
		).to.deep.equal([
			{ id: "com.example.a", version: "1.0.0" },
			{ id: "com.example.b", version: "^2" }
		]);
	});

	it("should skip projects without a plugin ID", () => {
		expect(
			required([
				{ PluginId: undefined, PluginVersion: "1.0.0" },
				{ PluginId: "", PluginVersion: "1.0.0" },
				{ PluginId: "  ", PluginVersion: "1.0.0" }
			])
		).to.deep.equal([]);
	});

	it("should skip externally managed projects", () => {
		expect(
			required([
				{
					PluginId: "com.example.a",
					PluginVersion: "1.0.0",
					ExternallyManaged: true
				}
			])
		).to.deep.equal([]);
	});

	it("should return nothing for a configuration without projects", () => {
		expect(required([])).to.deep.equal([]);
	});
});
