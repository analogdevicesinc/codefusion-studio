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
import path, { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
	resolveBoardDtsPath,
	parseBoardDts
} from "../../src/utils/board-dts-utils.js";

const zephyrBaseFixture = path.resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../fixtures/board-dts/zephyr-base"
);

describe("board-dts-utils", () => {
	describe("resolveBoardDtsPath", () => {
		it("builds the boards/adi/<dir> path and converts '/' to '_'", () => {
			const result = resolveBoardDtsPath(
				"/zephyr",
				"max32655evkit/max32655/m4"
			);

			expect(result).to.equal(
				path.join(
					"/zephyr",
					"boards",
					"adi",
					"max32655evkit",
					"max32655evkit_max32655_m4.dts"
				)
			);
		});

		it("handles a single-segment board name", () => {
			const result = resolveBoardDtsPath("/zephyr", "myboard");

			expect(result).to.equal(
				path.join(
					"/zephyr",
					"boards",
					"adi",
					"myboard",
					"myboard.dts"
				)
			);
		});

		describe("with a sibling adi-zephyr-sdk directory", () => {
			let sdkRoot: string;
			let zephyrBase: string;
			let adiSdkBoardDir: string;

			beforeEach(() => {
				sdkRoot = mkdtempSync(path.join(tmpdir(), "board-dts-"));
				zephyrBase = path.join(sdkRoot, "zephyr");
				adiSdkBoardDir = path.join(
					sdkRoot,
					"adi-zephyr-sdk",
					"boards",
					"adi",
					"max32655evkit"
				);
				mkdirSync(zephyrBase, { recursive: true });
				mkdirSync(adiSdkBoardDir, { recursive: true });
			});

			afterEach(() => {
				rmSync(sdkRoot, { recursive: true, force: true });
			});

			it("prefers the adi-zephyr-sdk board DTS when it exists", () => {
				const adiSdkDtsPath = path.join(
					adiSdkBoardDir,
					"max32655evkit_max32655_m4.dts"
				);
				writeFileSync(adiSdkDtsPath, "/dts-v1/;\n/ {};\n");

				const result = resolveBoardDtsPath(
					zephyrBase,
					"max32655evkit/max32655/m4"
				);

				expect(result).to.equal(adiSdkDtsPath);
			});

			it("falls back to the Zephyr base when the adi-zephyr-sdk board DTS is missing", () => {
				const result = resolveBoardDtsPath(
					zephyrBase,
					"max32655evkit/max32655/m4"
				);

				expect(result).to.equal(
					path.join(
						zephyrBase,
						"boards",
						"adi",
						"max32655evkit",
						"max32655evkit_max32655_m4.dts"
					)
				);
			});
		});
	});

	describe("parseBoardDts", () => {
		it("returns not-found when the board DTS path does not exist", async () => {
			const result = await parseBoardDts(
				"/nonexistent-zephyr-base",
				"missingboard/missingsoc/m4"
			);

			expect(result.status).to.equal("not-found");
		});

		it("returns parse-error when the board DTS cannot be parsed", async () => {
			const result = await parseBoardDts(
				zephyrBaseFixture,
				"brokenboard/testsoc/m4"
			);

			expect(result.status).to.equal("parse-error");
			if (result.status !== "parse-error") return;
			expect(result.error).to.be.instanceOf(Error);
		});

		it("parses a mapped-partition board DTS into a tree", async () => {
			const result = await parseBoardDts(
				zephyrBaseFixture,
				"mappedboard/testsoc/m4"
			);

			expect(result.status).to.equal("ok");
			if (result.status !== "ok") return;
			expect(result.tree).to.be.an("object");
			expect(JSON.stringify(result.tree)).to.include(
				"zephyr,mapped-partition"
			);
		});

		it("parses a fixed-partition board DTS distinctly from a mapped one", async () => {
			const result = await parseBoardDts(
				zephyrBaseFixture,
				"fixedboard/testsoc/m4"
			);

			expect(result.status).to.equal("ok");
			if (result.status !== "ok") return;
			expect(result.tree).to.be.an("object");

			const serialized = JSON.stringify(result.tree);

			expect(serialized).to.not.include("zephyr,mapped-partition");
			expect(serialized).to.include("image-0");
		});
	});
});
