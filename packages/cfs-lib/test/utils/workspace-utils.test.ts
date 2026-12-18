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
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { hasZephyrProject } from "../../src/utils/workspace-utils.js";

describe("hasZephyrProject", () => {
	let workspacePath: string;

	/** Write a project folder whose settings declare the given firmware platform. */
	function writeProject(name: string, settings: string): string {
		const projectPath = join(workspacePath, name);
		mkdirSync(join(projectPath, ".vscode"), { recursive: true });
		writeFileSync(
			join(projectPath, ".vscode", "settings.json"),
			settings
		);
		return projectPath;
	}

	beforeEach(() => {
		workspacePath = mkdtempSync(
			join(tmpdir(), "cfs-workspace-zephyr-")
		);
		mkdirSync(join(workspacePath, ".cfs"), { recursive: true });
		writeFileSync(join(workspacePath, ".cfs", ".cfsworkspace"), "{}");
	});

	afterEach(() => {
		rmSync(workspacePath, { recursive: true, force: true });
	});

	it("returns true when any project has the Zephyr firmware platform", () => {
		writeProject("m4", '{"cfs.project.firmwarePlatform": "MSDK"}');
		writeProject(
			"riscv",
			'{"cfs.project.firmwarePlatform": "Zephyr"}'
		);

		expect(hasZephyrProject(workspacePath)).to.be.true;
	});

	it("checks every project when called from a non-Zephyr project path", () => {
		const msdkProject = writeProject(
			"m4",
			'{"cfs.project.firmwarePlatform": "MSDK"}'
		);
		writeProject(
			"riscv",
			'{"cfs.project.firmwarePlatform": "Zephyr"}'
		);

		expect(hasZephyrProject(msdkProject)).to.be.true;
	});

	it("matches the firmware platform case-insensitively in JSONC settings", () => {
		writeProject(
			"m4",
			'{\n  // generated\n  "cfs.project.firmwarePlatform": "zephyr",\n}'
		);

		expect(hasZephyrProject(workspacePath)).to.be.true;
	});

	it("returns true for a project with Zephyr markers but no platform setting", () => {
		const projectPath = join(workspacePath, "app");
		mkdirSync(projectPath);
		writeFileSync(join(projectPath, "prj.conf"), "");

		expect(hasZephyrProject(workspacePath)).to.be.true;
	});

	it("does not treat an ADI SDK project with prj.conf as a Zephyr project", () => {
		const projectPath = join(workspacePath, "sdk-app");
		mkdirSync(join(projectPath, "linker"), { recursive: true });
		writeFileSync(join(projectPath, "prj.conf"), "");
		writeFileSync(join(projectPath, "linker", "memory.ld"), "");

		expect(hasZephyrProject(workspacePath)).to.be.false;
	});

	it("returns false when no project has the Zephyr firmware platform", () => {
		writeProject("m4", '{"cfs.project.firmwarePlatform": "MSDK"}');
		writeProject("empty", "{}");
		mkdirSync(join(workspacePath, "no-settings"));

		expect(hasZephyrProject(workspacePath)).to.be.false;
	});

	it("returns false for unreadable project settings", () => {
		writeProject("m4", "not json");

		expect(hasZephyrProject(workspacePath)).to.be.false;
	});

	it("checks the path itself when it is not inside a CFS workspace", () => {
		const outsidePath = mkdtempSync(
			join(tmpdir(), "cfs-outside-workspace-")
		);

		try {
			mkdirSync(join(outsidePath, ".vscode"));
			writeFileSync(
				join(outsidePath, ".vscode", "settings.json"),
				'{"cfs.project.firmwarePlatform": "Zephyr"}'
			);

			expect(hasZephyrProject(outsidePath)).to.be.true;
		} finally {
			rmSync(outsidePath, { recursive: true, force: true });
		}
	});
});
