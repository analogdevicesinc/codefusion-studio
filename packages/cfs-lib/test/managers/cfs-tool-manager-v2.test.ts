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

import { describe, it } from "mocha";
import { expect } from "chai";

import { CfsToolManager } from "../../src/managers/cfs-tool-manager.js";
import {
	CfsInstalledPackage,
	CfsPackageManagerProvider
} from "cfs-package-manager";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("CfsToolManager - Schema v2.0", () => {
	const testFixturesPath = path.resolve(
		__dirname,
		"../fixtures/tool-mgr"
	);

	describe("Basic v2.0 tool parsing", () => {
		const fakePkgMgr = {
			getInstalledPackageInfo: () =>
				Promise.resolve([
					{
						name: "basic-v2",
						path: path.normalize(
							`${testFixturesPath}/v2-tools/basic`
						),
						version: "2.0.0",
						type: "tool"
					} as CfsInstalledPackage
				])
		} as unknown as CfsPackageManagerProvider;

		const toolMgr = new CfsToolManager(fakePkgMgr);

		before(async () => {
			await toolMgr.discoverToolPackages();
		});

		it("should parse basic v2.0 tool with minimal fields", async () => {
			const tool = await toolMgr.getInstalledToolById("basic.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.name).to.equal("Basic Tool V2");
			expect(tool.id).to.equal("basic.v2");
			expect(tool.version).to.equal("2.0.0");
			expect(tool.vendor).to.equal("ADI");
		});

		it("should have undefined env for basic tool", async () => {
			const tool = await toolMgr.getInstalledToolById("basic.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.env).to.be.undefined;
		});

		it("should have empty variables for basic tool", async () => {
			const tool = await toolMgr.getInstalledToolById("basic.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables).to.be.an("object").that.is.empty;
		});
	});

	describe("Environment variables in v2.0", () => {
		const fakePkgMgr = {
			getInstalledPackageInfo: () =>
				Promise.resolve([
					{
						name: "env-v2",
						path: path.normalize(
							`${testFixturesPath}/v2-tools/env-vars`
						),
						version: "2.1.0",
						type: "tool"
					} as CfsInstalledPackage
				])
		} as unknown as CfsPackageManagerProvider;

		const toolMgr = new CfsToolManager(fakePkgMgr);

		before(async () => {
			await toolMgr.discoverToolPackages();
		});

		it("should parse env array correctly", async () => {
			const tool = await toolMgr.getInstalledToolById("env.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.env).to.be.an("array");
			expect(tool.env).to.have.lengthOf(3);
		});

		it("should resolve relative paths in env variables", async () => {
			const tool = await toolMgr.getInstalledToolById("env.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const pathEnv = tool.env?.find((e) => e.name === "PATH");
			expect(pathEnv).not.to.be.undefined;
			if (!pathEnv) return;

			expect(pathEnv.value).to.include(
				path.normalize("v2-tools/env-vars/bin")
			);
			expect(pathEnv.append).to.be.true;
		});

		it("should not resolve absolute paths in env variables", async () => {
			const tool = await toolMgr.getInstalledToolById("env.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const toolHomeEnv = tool.env?.find(
				(e) => e.name === "TOOL_HOME"
			);
			expect(toolHomeEnv).not.to.be.undefined;
			if (!toolHomeEnv) return;

			expect(toolHomeEnv.value).to.equal("/opt/tool");
			expect(toolHomeEnv.append).to.be.false;
		});

		it("should preserve custom append separator", async () => {
			const tool = await toolMgr.getInstalledToolById("env.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const includePathEnv = tool.env?.find(
				(e) => e.name === "INCLUDE_PATH"
			);
			expect(includePathEnv).not.to.be.undefined;
			if (!includePathEnv) return;

			expect(includePathEnv.append).to.equal("|");
			expect(includePathEnv.value).to.include(
				path.normalize("v2-tools/env-vars/include")
			);
		});
	});

	describe("Variables in v2.0", () => {
		const fakePkgMgr = {
			getInstalledPackageInfo: () =>
				Promise.resolve([
					{
						name: "vars-v2",
						path: path.normalize(
							`${testFixturesPath}/v2-tools/variables`
						),
						version: "2.2.0",
						type: "tool"
					} as CfsInstalledPackage
				])
		} as unknown as CfsPackageManagerProvider;

		const toolMgr = new CfsToolManager(fakePkgMgr);

		before(async () => {
			await toolMgr.discoverToolPackages();
		});

		it("should parse variables object correctly", async () => {
			const tool = await toolMgr.getInstalledToolById("vars.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables).to.be.an("object");
			expect(Object.keys(tool.variables ?? {})).to.have.lengthOf(4);
		});

		it("should resolve relative paths in variables", async () => {
			const tool = await toolMgr.getInstalledToolById("vars.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables?.compilerPath).to.include(
				path.normalize("v2-tools/variables/bin/gcc")
			);
			expect(tool.variables?.debuggerPath).to.include(
				path.normalize("v2-tools/variables/bin/gdb")
			);
		});

		it("should handle string-only variable values", async () => {
			const tool = await toolMgr.getInstalledToolById("vars.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables?.sdkVersion).to.equal("2.2.0");
		});

		it("should not resolve absolute paths in variables", async () => {
			const tool = await toolMgr.getInstalledToolById("vars.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables?.absoluteConfig).to.equal(
				"/etc/tool/config.json"
			);
		});

		it("should resolve template paths for variables", async () => {
			const resolved = await toolMgr.resolveTemplatePaths(
				"vars.v2.compilerPath"
			);
			expect(resolved).to.include(
				path
					.normalize("v2-tools/variables/bin/gcc")
					.split("\\")
					.join("/")
			);
		});

		it("should throw error for non-existent variable", async () => {
			try {
				await toolMgr.resolveTemplatePaths("vars.v2.nonExistent");
				expect.fail("Should have thrown an error");
			} catch (error) {
				expect(error).to.be.instanceOf(Error);
				expect((error as Error).message).to.include(
					"Variable 'nonExistent' not found"
				);
			}
		});
	});

	describe("Complex v2.0 tool with both env and variables", () => {
		const fakePkgMgr = {
			getInstalledPackageInfo: () =>
				Promise.resolve([
					{
						name: "complex-v2",
						path: path.normalize(
							`${testFixturesPath}/v2-tools/complex`
						),
						version: "2.3.0",
						type: "tool"
					} as CfsInstalledPackage
				])
		} as unknown as CfsPackageManagerProvider;

		const toolMgr = new CfsToolManager(fakePkgMgr);

		before(async () => {
			await toolMgr.discoverToolPackages();
		});

		it("should parse tool with both env and variables", async () => {
			const tool = await toolMgr.getInstalledToolById("complex.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.env).to.be.an("array").with.lengthOf(2);
			expect(tool.variables).to.be.an("object");
			expect(Object.keys(tool.variables ?? {})).to.have.lengthOf(4);
		});

		it("should have license field", async () => {
			const tool = await toolMgr.getInstalledToolById("complex.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.license).to.equal("LICENSE.txt");
		});

		it("should resolve multiple PATH entries", async () => {
			const tool = await toolMgr.getInstalledToolById("complex.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const pathEnvs = tool.env?.filter((e) => e.name === "PATH");
			expect(pathEnvs).to.have.lengthOf(1);
		});

		it("should resolve LIB_PATH with append", async () => {
			const tool = await toolMgr.getInstalledToolById("complex.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const libPathEnv = tool.env?.find((e) => e.name === "LIB_PATH");
			expect(libPathEnv).not.to.be.undefined;
			if (!libPathEnv) return;

			expect(libPathEnv.value).to.include(
				path.normalize("v2-tools/complex/lib")
			);
			expect(libPathEnv.append).to.be.true;
		});

		it("should resolve ARM toolchain paths in variables", async () => {
			const tool = await toolMgr.getInstalledToolById("complex.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables?.compilerPath).to.include(
				path.normalize("bin/arm-none-eabi-gcc")
			);
			expect(tool.variables?.debuggerPath).to.include(
				path.normalize("bin/arm-none-eabi-gdb")
			);
		});

		it("should get tool path correctly", async () => {
			const toolPath = await toolMgr.getToolPath("complex.v2");

			expect(toolPath).to.include(path.normalize("v2-tools/complex"));
		});

		it("should resolve root tool path", async () => {
			const resolved =
				await toolMgr.resolveTemplatePaths("complex.v2");

			expect(resolved).to.include(
				path.normalize("v2-tools/complex").split("\\").join("/")
			);
		});
	});

	describe("Schema validation for v2.0", () => {
		it("should reject tool with missing required fields", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "invalid-missing",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/invalid/missing-required`
							),
							version: "1.0.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			// Tool should not be loaded due to validation failure
			const tools = await toolMgr.getInstalledTools();
			expect(tools).to.be.an("array").that.is.empty;
		});

		it("should reject tool with unsupported schema version", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "invalid-schema",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/invalid/wrong-schema`
							),
							version: "1.0.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			const tool =
				await toolMgr.getInstalledToolById("invalid.schema");
			expect(tool).to.be.null;
		});

		it("should reject tool with invalid env structure", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "invalid-env",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/invalid/bad-env`
							),
							version: "1.0.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			const tool = await toolMgr.getInstalledToolById("invalid.env");
			expect(tool).to.be.null;
		});

		it("should reject tool with invalid variables structure", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "invalid-vars",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/invalid/bad-variables`
							),
							version: "1.0.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			const tool = await toolMgr.getInstalledToolById("invalid.vars");
			expect(tool).to.be.null;
		});
	});

	describe("Mixed v1.0 and v2.0 tools", () => {
		const fakePkgMgr = {
			getInstalledPackageInfo: () =>
				Promise.resolve([
					{
						name: "toolx-v1",
						path: path.normalize(
							`${testFixturesPath}/pkg-man-tools/toolx`
						),
						version: "1.0.0",
						type: "tool"
					} as CfsInstalledPackage,
					{
						name: "complex-v2",
						path: path.normalize(
							`${testFixturesPath}/v2-tools/complex`
						),
						version: "2.3.0",
						type: "tool"
					} as CfsInstalledPackage
				])
		} as unknown as CfsPackageManagerProvider;

		const toolMgr = new CfsToolManager(fakePkgMgr);

		before(async () => {
			await toolMgr.discoverToolPackages();
		});

		it("should discover both v1.0 and v2.0 tools", async () => {
			const tools = await toolMgr.getInstalledTools();

			expect(tools.length).to.be.at.least(2);
		});

		it("should correctly parse v1.0 tool", async () => {
			const toolV1 = await toolMgr.getInstalledToolById("tool.x");

			expect(toolV1).not.to.be.null;
			if (!toolV1) return;

			expect(toolV1.version).to.equal("1.0.0");
		});

		it("should correctly parse v2.0 tool", async () => {
			const toolV2 = await toolMgr.getInstalledToolById("complex.v2");

			expect(toolV2).not.to.be.null;
			if (!toolV2) return;

			expect(toolV2.version).to.equal("2.3.0");
		});

		it("should resolve v1.0 tool paths", async () => {
			const resolved = await toolMgr.resolveTemplatePaths(
				"tool.x.debuggerPath"
			);

			expect(resolved).to.include(
				path.normalize("gnu/bin/tool-x-gdb").split("\\").join("/")
			);
		});

		it("should resolve v2.0 tool paths", async () => {
			const resolved = await toolMgr.resolveTemplatePaths(
				"complex.v2.compilerPath"
			);

			expect(resolved).to.include(
				path.normalize("bin/arm-none-eabi-gcc").split("\\").join("/")
			);
		});
	});

	describe("Custom search paths with v2.0 tools", () => {
		const toolMgr = new CfsToolManager(undefined, [
			path.normalize(testFixturesPath + "/v2-tools/basic"),
			path.normalize(testFixturesPath + "/v2-tools/complex")
		]);

		it("should discover v2.0 tools from custom paths", async () => {
			const tools = await toolMgr.getInstalledTools();

			expect(tools.length).to.be.at.least(2);
		});

		it("should find basic.v2 tool", async () => {
			const tool = await toolMgr.getInstalledToolById("basic.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.version).to.equal("2.0.0");
		});

		it("should find complex.v2 tool", async () => {
			const tool = await toolMgr.getInstalledToolById("complex.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.version).to.equal("2.3.0");
		});
	});

	describe("Default values for v2.0", () => {
		const fakePkgMgr = {
			getInstalledPackageInfo: () =>
				Promise.resolve([
					{
						name: "defaults-v2",
						path: path.normalize(
							`${testFixturesPath}/v2-tools/defaults`
						),
						version: "2.4.0",
						type: "tool"
					} as CfsInstalledPackage
				])
		} as unknown as CfsPackageManagerProvider;

		const toolMgr = new CfsToolManager(fakePkgMgr);

		before(async () => {
			await toolMgr.discoverToolPackages();
		});

		it("should apply default relativePath=false for env without explicit value", async () => {
			const tool = await toolMgr.getInstalledToolById("defaults.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const toolRootEnv = tool.env?.find(
				(e) => e.name === "TOOL_ROOT"
			);
			expect(toolRootEnv).not.to.be.undefined;
			if (!toolRootEnv) return;

			// Should remain absolute because relativePath defaults to false
			expect(toolRootEnv.value).to.equal("/absolute/path");
		});

		it("should apply default append=false for env without explicit value", async () => {
			const tool = await toolMgr.getInstalledToolById("defaults.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const toolRootEnv = tool.env?.find(
				(e) => e.name === "TOOL_ROOT"
			);
			expect(toolRootEnv).not.to.be.undefined;
			if (!toolRootEnv) return;

			// Should default to false
			expect(toolRootEnv.append).to.be.false;
		});

		it("should not resolve path when relativePath is omitted (defaults to false)", async () => {
			const tool = await toolMgr.getInstalledToolById("defaults.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			const includeDirEnv = tool.env?.find(
				(e) => e.name === "INCLUDE_DIR"
			);
			expect(includeDirEnv).not.to.be.undefined;
			if (!includeDirEnv) return;

			// Should NOT be resolved to absolute path since relativePath defaults to false
			expect(includeDirEnv.value).to.equal("include");
		});

		it("should handle string-only variable (no relativePath)", async () => {
			const tool = await toolMgr.getInstalledToolById("defaults.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			// String-only format doesn't have relativePath option
			expect(tool.variables?.defaultString).to.equal("simple-value");
		});

		it("should apply default relativePath=false for variables", async () => {
			const tool = await toolMgr.getInstalledToolById("defaults.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			// Object format with no relativePath specified (should default to false)
			expect(tool.variables?.defaultObject).to.equal("object-value");
		});

		it("should respect explicit relativePath=true for variables", async () => {
			const tool = await toolMgr.getInstalledToolById("defaults.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			// Should be resolved because relativePath is explicitly true
			expect(tool.variables?.explicitRelative).to.include(
				path.normalize("v2-tools/defaults/bin/tool")
			);
		});
	});

	describe("Edge cases for v2.0", () => {
		it("should handle tool with no env property", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "no-env",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/basic`
							),
							version: "2.0.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			const tool = await toolMgr.getInstalledToolById("basic.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.env).to.be.undefined;
		});

		it("should handle empty env array", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "empty-env",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/empty-env`
							),
							version: "2.5.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			const tool = await toolMgr.getInstalledToolById("empty.env.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.env).to.be.an("array").that.is.empty;
		});

		it("should handle empty variables object", async () => {
			const fakePkgMgr = {
				getInstalledPackageInfo: () =>
					Promise.resolve([
						{
							name: "empty-vars",
							path: path.normalize(
								`${testFixturesPath}/v2-tools/basic`
							),
							version: "2.0.0",
							type: "tool"
						} as CfsInstalledPackage
					])
			} as unknown as CfsPackageManagerProvider;

			const toolMgr = new CfsToolManager(fakePkgMgr);
			await toolMgr.discoverToolPackages();

			const tool = await toolMgr.getInstalledToolById("basic.v2");

			expect(tool).not.to.be.null;
			if (!tool) return;

			expect(tool.variables).to.be.an("object").that.is.empty;
		});

		it("should return original string for non-existent v2.0 tool", async () => {
			const toolMgr = new CfsToolManager();
			const resolved = await toolMgr.resolveTemplatePaths(
				"nonexistent.v2.tool"
			);

			expect(resolved).to.equal("nonexistent.v2.tool");
		});
	});
});
