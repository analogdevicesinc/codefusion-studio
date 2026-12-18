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
import type { Task } from "cfs-types";
import { expect } from "chai";
import {
	getCommandForPlatform,
	getPlatformOverride,
	normalizeTaskArgs,
	quoteShellArg
} from "../../src/utils/task-utils.js";

describe("task-utils", function () {
	const originalPlatform = Object.getOwnPropertyDescriptor(
		process,
		"platform"
	)!;

	function setPlatform(platform: string) {
		Object.defineProperty(process, "platform", { value: platform });
	}

	afterEach(function () {
		Object.defineProperty(process, "platform", originalPlatform);
	});

	const overrides = {
		windows: { command: "win-cmd" },
		osx: { command: "osx-cmd" },
		linux: { command: "linux-cmd" }
	};

	describe("getPlatformOverride", function () {
		const task = { label: "t", ...overrides } as Task.Definition;

		for (const [platform, key] of [
			["win32", "windows"],
			["darwin", "osx"],
			["linux", "linux"]
		] as const) {
			it(`returns the ${key} override on ${platform}`, function () {
				setPlatform(platform);
				expect(getPlatformOverride(task)).to.equal(overrides[key]);
			});
		}

		it("returns undefined on an unsupported platform", function () {
			setPlatform("freebsd");
			expect(getPlatformOverride(task)).to.be.undefined;
		});
	});

	describe("getCommandForPlatform", function () {
		it("prefers the base command over platform overrides", function () {
			setPlatform("win32");
			const task = {
				label: "t",
				command: "base",
				...overrides
			} as Task.Definition;
			expect(getCommandForPlatform(task)).to.equal("base");
		});

		for (const [platform, expected] of [
			["win32", "win-cmd"],
			["darwin", "osx-cmd"],
			["linux", "linux-cmd"]
		]) {
			it(`falls back to the ${platform} override command`, function () {
				setPlatform(platform);
				const task = { label: "t", ...overrides } as Task.Definition;
				expect(getCommandForPlatform(task)).to.equal(expected);
			});
		}

		it("treats an empty base command as not set", function () {
			setPlatform("linux");
			const task = {
				label: "t",
				command: "",
				...overrides
			} as Task.Definition;
			expect(getCommandForPlatform(task)).to.equal("linux-cmd");
		});

		it("returns undefined when no command is available", function () {
			setPlatform("linux");
			const task = { label: "t" } as Task.Definition;
			expect(getCommandForPlatform(task)).to.be.undefined;
		});
	});

	describe("normalizeTaskArgs", function () {
		it("returns undefined when args is not an array", function () {
			expect(normalizeTaskArgs(undefined)).to.be.undefined;
			expect(normalizeTaskArgs("--flag")).to.be.undefined;
		});

		it("returns string args unchanged", function () {
			expect(normalizeTaskArgs(["a", "b c"])).to.deep.equal([
				"a",
				"b c"
			]);
		});

		it("stringifies non-string args", function () {
			expect(normalizeTaskArgs([1, true, null])).to.deep.equal([
				"1",
				"true",
				"null"
			]);
		});
	});

	describe("quoteShellArg", function () {
		describe("win32 (cmd.exe)", function () {
			beforeEach(function () {
				setPlatform("win32");
			});

			it("leaves plain args and paths unchanged", function () {
				expect(quoteShellArg("--soc")).to.equal("--soc");
				expect(quoteShellArg("C:\\Users\\me\\file")).to.equal(
					"C:\\Users\\me\\file"
				);
			});

			it("quotes empty args", function () {
				expect(quoteShellArg("")).to.equal('""');
			});

			it("quotes args with spaces and metacharacters", function () {
				expect(quoteShellArg("c:/Program Files/x")).to.equal(
					'"c:/Program Files/x"'
				);
				expect(quoteShellArg("a&b")).to.equal('"a&b"');
			});

			it("doubles embedded quotes", function () {
				expect(quoteShellArg('say "hi"')).to.equal('"say ""hi"""');
			});

			it("doubles trailing backslashes but keeps inner ones", function () {
				expect(quoteShellArg("C:\\My Dir\\")).to.equal(
					'"C:\\My Dir\\\\"'
				);
			});

			it("doubles every backslash in a trailing run", function () {
				expect(quoteShellArg("a b\\\\\\")).to.equal(
					'"a b\\\\\\\\\\\\"'
				);
			});

			it("doubles quotes and trailing backslashes together", function () {
				expect(quoteShellArg('"a"\\')).to.equal('"""a""\\\\"');
			});

			it("quotes unresolved ${...} placeholders", function () {
				expect(
					quoteShellArg("${workspaceFolder}/image.bin")
				).to.equal('"${workspaceFolder}/image.bin"');
				expect(
					quoteShellArg("--out=${workspaceFolder}\\out")
				).to.equal('"--out=${workspaceFolder}\\out"');
			});

			it("keeps a workspace path with spaces as one argument after expansion", function () {
				const quoted = quoteShellArg("${workspaceFolder}/image.bin");
				// The host expands the placeholder after quoting
				const expanded = quoted.replace(
					"${workspaceFolder}",
					"C:\\Users\\me\\My Project"
				);

				expect(expanded).to.equal(
					'"C:\\Users\\me\\My Project/image.bin"'
				);
			});

			it("handles a long backslash run quickly", function () {
				const run = "\\".repeat(200_000);

				// Backslashes in the middle are left alone
				expect(quoteShellArg(`${run} x`)).to.equal(`"${run} x"`);
				// A trailing run is doubled
				expect(quoteShellArg(`a b${run}`)).to.equal(
					`"a b${run}${run}"`
				);
			});
		});

		describe("POSIX", function () {
			for (const platform of ["linux", "darwin"]) {
				describe(platform, function () {
					beforeEach(function () {
						setPlatform(platform);
					});

					it("leaves safe args unchanged", function () {
						expect(quoteShellArg("--image=a/b:c,d.e-f")).to.equal(
							"--image=a/b:c,d.e-f"
						);
					});

					it("quotes empty args", function () {
						expect(quoteShellArg("")).to.equal("''");
					});

					it("single-quotes args with spaces", function () {
						expect(quoteShellArg("a b")).to.equal("'a b'");
					});

					it("neutralizes shell expansion", function () {
						expect(quoteShellArg("$(rm -rf x)")).to.equal(
							"'$(rm -rf x)'"
						);
						expect(quoteShellArg("`id`")).to.equal("'`id`'");
						expect(quoteShellArg("$HOME")).to.equal("'$HOME'");
					});

					it("quotes unresolved ${...} placeholders", function () {
						expect(
							quoteShellArg("${workspaceFolder}/image.bin")
						).to.equal("'${workspaceFolder}/image.bin'");
					});

					it("escapes embedded single quotes", function () {
						expect(quoteShellArg("it's")).to.equal("'it'\\''s'");
					});
				});
			}
		});
	});
});
