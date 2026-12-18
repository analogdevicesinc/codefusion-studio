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
import path from "node:path";
import os from "node:os";
import { promises as fs } from "node:fs";
import type { AiBackend, VerifiedConfig } from "cfs-types";
import {
	generateExecutorch,
	type ExecutorchCompiler
} from "../../../src/ai-tools/executorch/executorch.js";

describe("generateExecutorch", () => {
	let tmpDir: string;
	let modelPath: string;

	const backend = {
		Name: "executorch",
		MaxModels: 1
	} as unknown as AiBackend;

	const makeCompiler = (): ExecutorchCompiler => ({
		cfsAiPath: tmpDir,
		cwd: tmpDir,
		resolveConfigPath: async () => ""
	});

	const makeConfig = (): VerifiedConfig => ({
		name: "my-model",
		prj_info: { name: ".", workspace: tmpDir, out_dir: "." },
		files: { Model: modelPath },
		target: { Soc: "MAX32690", Core: "CM4" },
		backend: { Name: "executorch", Extensions: {} }
	});

	beforeEach(async () => {
		tmpDir = await fs.mkdtemp(
			path.join(os.tmpdir(), "cfs-executorch-test-")
		);
		modelPath = path.join(tmpDir, "model.pte");
		await fs.writeFile(modelPath, Buffer.from([0x00, 0xff, 0x10]));
	});

	afterEach(async () => {
		await fs.rm(tmpDir, { recursive: true, force: true });
	});

	it("GIVEN a .pte model WHEN generateExecutorch THEN emits text sources embedding the bytes", async () => {
		const result = await generateExecutorch(
			backend,
			[makeConfig()],
			makeCompiler()
		);

		const dir = path.join(tmpDir, "src", "adi_et");
		const cpp = await fs.readFile(
			path.join(dir, "my_model.cpp"),
			"utf-8"
		);
		const hpp = await fs.readFile(
			path.join(dir, "my_model.hpp"),
			"utf-8"
		);

		expect(result.code).to.equal(0);
		expect(result.artifacts?.files).to.have.length(2);
		expect(cpp).to.include("0x00,0xff,0x10");
		expect(hpp).to.include("#define MY_MODEL_LEN (3)");
	});

	it("GIVEN a dataset WHEN generateExecutorch THEN embeds it with its own symbol and section", async () => {
		const datasetPath = path.join(tmpDir, "data.bin");
		await fs.writeFile(datasetPath, Buffer.from([0x01, 0x02]));
		const cfg = makeConfig();
		cfg.files.Dataset = datasetPath;
		cfg.backend.Extensions = { DatasetSection: ".ds" };

		await generateExecutorch(backend, [cfg], makeCompiler());

		const dir = path.join(tmpDir, "src", "adi_et");
		const cpp = await fs.readFile(
			path.join(dir, "my_model.cpp"),
			"utf-8"
		);
		const hpp = await fs.readFile(
			path.join(dir, "my_model.hpp"),
			"utf-8"
		);

		expect(cpp).to.include("my_model_dataset[]");
		expect(cpp).to.include("0x01,0x02");
		expect(hpp).to.include("#define MY_MODEL_DATASET_LEN (2)");
		expect(hpp).to.include('section(".ds")');
	});

	it("GIVEN a .pt model without InputTensor WHEN generateExecutorch THEN throws asking for it", async () => {
		const cfg = makeConfig();
		cfg.files.Model = path.join(tmpDir, "model.pt");
		await fs.writeFile(cfg.files.Model, Buffer.from([0x01]));

		let error: unknown;
		try {
			await generateExecutorch(backend, [cfg], makeCompiler());
		} catch (e) {
			error = e;
		}

		expect(JSON.stringify(error)).to.include("InputTensor");
	});

	describe("InputTensor lookup for a .pt model", () => {
		const missingMessage = "is a .pt file, provide an";

		const run = async (
			files: Record<string, string>,
			extensions: Record<string, string>
		): Promise<string> => {
			const cfg = makeConfig();
			cfg.files = {
				Model: path.join(tmpDir, "model.pt"),
				...files
			};
			cfg.backend.Extensions = extensions;
			await fs.writeFile(cfg.files.Model, Buffer.from([0x01]));

			try {
				await generateExecutorch(backend, [cfg], makeCompiler());
			} catch (e) {
				return JSON.stringify(e);
			}

			return "";
		};

		it("GIVEN InputTensor in files (IDE) WHEN generateExecutorch THEN does not report it missing", async () => {
			const error = await run({ InputTensor: "input.pt" }, {});

			expect(error).to.not.include(missingMessage);
		});

		it("GIVEN InputTensor in extensions (CLI) WHEN generateExecutorch THEN does not report it missing", async () => {
			const error = await run({}, { InputTensor: "input.pt" });

			expect(error).to.not.include(missingMessage);
		});

		it("GIVEN no InputTensor WHEN generateExecutorch THEN reports it missing", async () => {
			const error = await run({}, {});

			expect(error).to.include(missingMessage);
		});
	});

	it("GIVEN too many models WHEN generateExecutorch THEN throws", async () => {
		let error: unknown;
		try {
			await generateExecutorch(
				backend,
				[makeConfig(), makeConfig()],
				makeCompiler()
			);
		} catch (e) {
			error = e;
		}

		expect(error).to.not.equal(undefined);
	});
});
