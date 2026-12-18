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
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { CfsShellEnvProvider } from "../../src/providers/cfs-shell-env-provider.js";
import type { ToolInfo } from "../../src/managers/cfs-tool-manager.js";

describe("CfsShellEnvProvider", function () {
	let provider: CfsShellEnvProvider;

	beforeEach(function () {
		provider = new CfsShellEnvProvider();
	});

	describe("getToolEnvVars", function () {
		it("should compose env vars from tools with isPath=true", function () {
			const tools: ToolInfo[] = [
				{
					name: "arm-gcc",
					description: "ARM GCC Toolchain",
					id: "arm-gcc",
					vendor: "ARM",
					version: "1.0.0",
					path: "/opt/tools/arm-gcc",
					variables: {
						binaryPath: path.normalize("/opt/tools/arm-gcc/bin")
					},
					env: [
						{
							name: "ARM_GCC_HOME",
							value: path.normalize("/opt/tools/arm-gcc/lib/gcc"),
							append: false
						}
					]
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result).to.have.property("ARM_GCC_HOME");
			expect(result.ARM_GCC_HOME).to.equal(
				path.join("/opt/tools/arm-gcc", "lib/gcc")
			);
		});

		it("should use raw value for non-path env vars", function () {
			const tools: ToolInfo[] = [
				{
					name: "cmake",
					description: "CMake Build System",
					id: "cmake",
					vendor: "Kitware",
					version: "3.28.0",
					path: "/opt/tools/cmake",
					variables: { binaryPath: "/opt/tools/cmake/bin" },
					env: [
						{
							name: "CMAKE_VERSION",
							value: "3.28.0",
							append: false
						}
					]
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result).to.have.property("CMAKE_VERSION", "3.28.0");
		});

		it("should handle tools with no env", function () {
			const tools: ToolInfo[] = [
				{
					name: "ninja",
					description: "Ninja Build System",
					id: "ninja",
					vendor: "Ninja",
					version: "1.0.0",
					path: "/opt/tools/ninja",
					variables: {
						binaryPath: "/opt/tools/ninja/bin"
					}
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result).to.deep.equal({});
		});

		it("should handle empty tools array", function () {
			const result = provider.getToolEnvVars([]);

			expect(result).to.deep.equal({});
		});

		it("should set env var directly when append=true and no prior value", function () {
			const tools: ToolInfo[] = [
				{
					name: "arm-gcc",
					description: "ARM GCC Toolchain",
					id: "arm-gcc",
					vendor: "ARM",
					version: "1.0.0",
					path: "/opt/tools/arm-gcc",
					env: [
						{
							name: "MY_VAR",
							value: "first_value",
							append: true
						}
					]
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result).to.have.property("MY_VAR", "first_value");
		});

		it("should append env var with delimiter when append=true and value already exists", function () {
			const tools: ToolInfo[] = [
				{
					name: "tool-a",
					description: "Tool A",
					id: "tool-a",
					vendor: "Vendor",
					version: "1.0.0",
					path: "/opt/tools/tool-a",
					env: [
						{
							name: "SHARED_VAR",
							value: "value_a",
							append: true
						}
					]
				},
				{
					name: "tool-b",
					description: "Tool B",
					id: "tool-b",
					vendor: "Vendor",
					version: "1.0.0",
					path: "/opt/tools/tool-b",
					env: [
						{
							name: "SHARED_VAR",
							value: "value_b",
							append: true
						}
					]
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result.SHARED_VAR).to.equal(
				`value_a${path.delimiter}value_b`
			);
		});

		it("should set env var directly when append is a custom delimiter string and no prior value", function () {
			const tools: ToolInfo[] = [
				{
					name: "tool-a",
					description: "Tool A",
					id: "tool-a",
					vendor: "Vendor",
					version: "1.0.0",
					path: "/opt/tools/tool-a",
					env: [
						{
							name: "MY_VAR",
							value: "only_value",
							append: ","
						}
					]
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result).to.have.property("MY_VAR", "only_value");
		});

		it("should use custom delimiter string when appending across tools", function () {
			const tools: ToolInfo[] = [
				{
					name: "tool-a",
					description: "Tool A",
					id: "tool-a",
					vendor: "Vendor",
					version: "1.0.0",
					path: "/opt/tools/tool-a",
					env: [
						{
							name: "FLAGS",
							value: "valueA",
							append: ","
						}
					]
				},
				{
					name: "tool-b",
					description: "Tool B",
					id: "tool-b",
					vendor: "Vendor",
					version: "1.0.0",
					path: "/opt/tools/tool-b",
					env: [
						{
							name: "FLAGS",
							value: "valueB",
							append: ","
						}
					]
				}
			];

			const result = provider.getToolEnvVars(tools);

			expect(result).to.have.property("FLAGS", "valueA,valueB");
		});
	});

	describe("getShellPath", function () {
		const normalizePathSeparators = (value: string): string =>
			value.replace(/\\/g, "/");

		it("should compose PATH from tool binary paths", function () {
			const tools: ToolInfo[] = [
				{
					name: "arm-gcc",
					description: "ARM GCC Toolchain",
					id: "arm-gcc",
					vendor: "ARM",
					version: "1.0.0",
					path: "/opt/tools/arm-gcc",
					variables: { binaryPath: "/opt/tools/arm-gcc/bin" }
				}
			];

			const result = provider.getShellPath(tools);
			const normalizedResult = normalizePathSeparators(result);

			expect(normalizedResult).to.include("/opt/tools/arm-gcc/bin");
		});

		it("should include JLink path when provided", function () {
			const result = provider.getShellPath([], {
				jlinkPath: "/opt/jlink"
			});

			expect(result).to.match(/^\/opt\/jlink/);
		});

		it("should include SDK path", function () {
			const result = provider.getShellPath([], {
				sdkPath: "/opt/cfs-sdk"
			});

			expect(result).to.include("/opt/cfs-sdk");
		});

		it("should append system PATH", function () {
			const systemPath = process.env.PATH ?? "";
			const result = provider.getShellPath([]);

			expect(result).to.include(systemPath);
		});

		it("should use additionalPaths when defined", function () {
			const tools: ToolInfo[] = [
				{
					name: "openocd",
					description: "OpenOCD Debugger",
					id: "openocd",
					vendor: "OpenOCD",
					version: "1.0.0",
					path: "/opt/tools/openocd",
					variables: { binaryPath: "/opt/tools/openocd/bin" },
					env: [
						{
							name: "PATH",
							value: "/opt/tools/openocd/bin",
							append: true
						},
						{
							name: "PATH",
							value: "/opt/tools/openocd/scripts",
							append: true
						}
					]
				}
			];

			const result = provider.getShellPath(tools);
			const normalizedResult = normalizePathSeparators(result);

			expect(normalizedResult).to.include("/opt/tools/openocd/bin");
			expect(normalizedResult).to.include(
				"/opt/tools/openocd/scripts"
			);
			// When additionalPaths is present, binaryPath alone is NOT added
			const segments = result
				.split(path.delimiter)
				.map(normalizePathSeparators);
			const openocdBinCount = segments.filter(
				(s) => s === "/opt/tools/openocd/bin"
			).length;

			expect(openocdBinCount).to.equal(1);
		});
	});

	describe("getBaseShellEnvironment", function () {
		it("should include tool env vars in output", function () {
			const tools: ToolInfo[] = [
				{
					name: "arm-gcc",
					description: "ARM GCC Toolchain",
					id: "arm-gcc",
					vendor: "ARM",
					version: "1.0.0",
					path: "/opt/tools/arm-gcc",
					variables: { binaryPath: "/opt/tools/arm-gcc/bin" },
					env: [
						{
							name: "ARM_HOME",
							value: "/opt/tools/arm-gcc",
							append: false
						}
					]
				}
			];

			const env = provider.getBaseShellEnvironment(tools);

			expect(env).to.have.property("ARM_HOME");
		});

		it("should include ZEPHYR_BASE when provided", function () {
			const env = provider.getBaseShellEnvironment([], {
				zephyrBase: "/opt/zephyr/zephyr"
			});

			expect(env).to.have.property(
				"ZEPHYR_BASE",
				"/opt/zephyr/zephyr"
			);
		});

		it("should include CMAKE_PREFIX_PATH with existing env appended", function () {
			const originalCmakePrefixPath = process.env.CMAKE_PREFIX_PATH;

			try {
				process.env.CMAKE_PREFIX_PATH = "/existing/cmake/path";

				const env = provider.getBaseShellEnvironment([], {
					cmakePrefixPath: "/new/cmake/path"
				});

				expect(env).to.have.property("CMAKE_PREFIX_PATH");
				expect(env.CMAKE_PREFIX_PATH).to.include("/new/cmake/path");
				expect(env.CMAKE_PREFIX_PATH).to.include(
					"/existing/cmake/path"
				);
			} finally {
				if (originalCmakePrefixPath === undefined) {
					delete process.env.CMAKE_PREFIX_PATH;
				} else {
					process.env.CMAKE_PREFIX_PATH = originalCmakePrefixPath;
				}
			}
		});

		it("should derive ZEPHYR_SDK_INSTALL_DIR from sdkPath when zephyrSdkPath not provided", function () {
			const sdkPath = fs.mkdtempSync(
				path.join(os.tmpdir(), "cfs-sdk-")
			);
			const installerSdk = path.join(sdkPath, "Tools", "zephyr-sdk");
			fs.mkdirSync(installerSdk, { recursive: true });

			try {
				const env = provider.getBaseShellEnvironment([], {
					sdkPath
				});

				expect(env).to.have.property(
					"ZEPHYR_SDK_INSTALL_DIR",
					installerSdk
				);
			} finally {
				fs.rmSync(sdkPath, { recursive: true, force: true });
			}
		});

		it("should not set ZEPHYR_SDK_INSTALL_DIR when the installer zephyr-sdk directory does not exist", function () {
			// Use a real temp dir but point sdkPath at a guaranteed-missing
			// subdirectory so the test does not depend on machine state.
			const tmpDir = fs.mkdtempSync(
				path.join(os.tmpdir(), "cfs-sdk-")
			);

			try {
				const env = provider.getBaseShellEnvironment([], {
					sdkPath: path.join(tmpDir, "missing")
				});

				expect(env).to.not.have.property("ZEPHYR_SDK_INSTALL_DIR");
			} finally {
				fs.rmSync(tmpDir, { recursive: true, force: true });
			}
		});

		it("should use zephyrSdkPath for ZEPHYR_SDK_INSTALL_DIR when sdkPath is provided", function () {
			const env = provider.getBaseShellEnvironment([], {
				sdkPath: "/opt/cfs-sdk",
				zephyrSdkPath: "/opt/packages/zephyr-sdk/1.0.1"
			});

			expect(env).to.have.property(
				"ZEPHYR_SDK_INSTALL_DIR",
				"/opt/packages/zephyr-sdk/1.0.1"
			);
		});

		it("should use zephyrSdkPath even when sdkPath is not provided", function () {
			const env = provider.getBaseShellEnvironment([], {
				zephyrSdkPath: "/opt/packages/zephyr-sdk/1.0.1"
			});

			expect(env).to.have.property(
				"ZEPHYR_SDK_INSTALL_DIR",
				"/opt/packages/zephyr-sdk/1.0.1"
			);
		});

		it("should not set ZEPHYR_SDK_INSTALL_DIR when neither sdkPath nor zephyrSdkPath provided", function () {
			const env = provider.getBaseShellEnvironment([], {});

			expect(env).to.not.have.property("ZEPHYR_SDK_INSTALL_DIR");
		});

		it("should include GIT_EXEC_PATH when provided", function () {
			const env = provider.getBaseShellEnvironment([], {
				gitExecPath: "/usr/lib/git-core"
			});

			expect(env).to.have.property(
				"GIT_EXEC_PATH",
				"/usr/lib/git-core"
			);
		});

		it("should include CFSAI_PATH with normalized slashes", function () {
			const env = provider.getBaseShellEnvironment([], {
				cfsaiPath: "C:\\Users\\dev\\cfsai"
			});

			expect(env).to.have.property(
				"CFSAI_PATH",
				"C:/Users/dev/cfsai"
			);
		});

		it("should merge additionalEnv", function () {
			const env = provider.getBaseShellEnvironment([], {
				additionalEnv: {
					CUSTOM_VAR: "custom_value"
				}
			});

			expect(env).to.have.property("CUSTOM_VAR", "custom_value");
		});

		it("should prepend additionalEnv PATH without discarding composed PATH", function () {
			const originalPath = process.env.PATH;

			try {
				process.env.PATH = "/system/path";

				const tools: ToolInfo[] = [
					{
						name: "arm-gcc",
						description: "ARM GCC Toolchain",
						id: "arm-gcc",
						vendor: "ARM",
						version: "1.0.0",
						path: "/opt/tools/arm-gcc",
						variables: { binaryPath: "/opt/tools/arm-gcc/bin" }
					}
				];

				const env = provider.getBaseShellEnvironment(tools, {
					additionalEnv: {
						PATH: "/caller/path"
					}
				});

				const segments = env.PATH.split(path.delimiter);
				expect(segments[0]).to.equal("/caller/path");
				expect(env.PATH).to.include("/opt/tools/arm-gcc/bin");
				expect(env.PATH).to.include("/system/path");
			} finally {
				if (originalPath === undefined) {
					delete process.env.PATH;
				} else {
					process.env.PATH = originalPath;
				}
			}
		});

		it("should treat Path key as PATH when merging additionalEnv", function () {
			const env = provider.getBaseShellEnvironment([], {
				additionalEnv: {
					Path: "/caller/path"
				}
			});

			expect(env.PATH.split(path.delimiter)[0]).to.equal(
				"/caller/path"
			);
			expect(env).to.not.have.property("Path");
		});

		it("should always set PYTHON_CMD to none", function () {
			const env = provider.getBaseShellEnvironment([]);

			expect(env).to.have.property("PYTHON_CMD", "none");
		});
	});
});
