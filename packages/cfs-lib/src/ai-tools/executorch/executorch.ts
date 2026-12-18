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

import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import * as path from "path";
import type {
	AiBackend,
	AiCommandResult,
	VerifiedConfig
} from "cfs-types";
import { AiCommandError } from "../ai-command-error.js";
import {
	assertFileExists,
	cleanPythonEnv,
	getPythonExecutablePath
} from "../python-utils.js";
import {
	addFileCreatedEvent,
	escapeBlockComment,
	formatTargetComment
} from "../ai-tools-utils.js";
import { writeByteArray } from "../tflm/tflm.js";
import { resolveConfig } from "../vela/vela.js";
import { hashFile } from "../../utils/file-utils.js";
import { sanitizeToCIdentifier } from "../../utils/c-utils.js";

const MAX_STDERR_LINES = 20;

/**
 * Everything needed to compile a `.pt` model into a `.pte` program.
 */
export interface ExecutorchCompiler {
	cfsAiPath: string;
	cwd: string;
	resolveConfigPath: (soc: string) => Promise<string>;
}

/**
 * Generates C/C++ sources embedding each ExecuTorch `.pte` program as a
 * byte array, so it can be loaded by the ExecuTorch runtime from memory.
 * A `.pt` model is first compiled into a `.pte` program for the target.
 *
 * @param backend - The ExecuTorch backend definition.
 * @param vcfgs - Verified configurations, one per model.
 * @param compiler - Used to compile `.pt` models.
 * @returns The command result with the generated files.
 */
export async function generateExecutorch(
	backend: AiBackend,
	vcfgs: VerifiedConfig[],
	compiler: ExecutorchCompiler
): Promise<AiCommandResult> {
	const dirName = `cfs-executorch-${String(Date.now())}`;
	const tmpRoot = await fs.mkdtemp(path.join(tmpdir(), dirName));

	try {
		const compileOutput: AiCommandResult = {
			code: 0,
			validCodes: [0],
			events: [],
			artifacts: { files: [] }
		};
		// Maps a compiled .pte back to the .pt it came from
		const originals = new Map<string, string>();
		const items: VerifiedConfig[] = [];

		for (const [index, cfg] of vcfgs.entries()) {
			const model = cfg.files["Model"];

			if (path.extname(model).toLowerCase() !== ".pt") {
				items.push(cfg);
				continue;
			}

			const pteFile = path.join(tmpRoot, String(index), "model.pte");
			await fs.mkdir(path.dirname(pteFile));
			await compileModel(
				backend,
				cfg,
				compileOutput,
				compiler,
				pteFile
			);
			originals.set(pteFile, model);
			items.push({ ...cfg, files: { ...cfg.files, Model: pteFile } });
		}

		const result = await embedModels(backend, items, originals);
		result.events.unshift(...compileOutput.events);

		return result;
	} finally {
		await fs.rm(tmpRoot, { recursive: true, force: true });
	}
}

async function compileModel(
	backend: AiBackend,
	cfg: VerifiedConfig,
	output: AiCommandResult,
	compiler: ExecutorchCompiler,
	pteFile: string
): Promise<void> {
	// The IDE stores File controls in the model's Files, the CLI passes
	// --input-tensor as a backend extension.
	const inputTensor =
		cfg.files["InputTensor"] ??
		cfg.backend.Extensions?.["InputTensor"];

	if (!inputTensor) {
		output.code = 1;
		output.events.push({
			type: "ERROR",
			message: `Model "${cfg.name}" is a .pt file, provide an "InputTensor" (example input) to compile it, for example with --input-tensor <file>.`
		});
		throw new AiCommandError(output);
	}

	const pythonPath = await assertFileExists(
		getPythonExecutablePath(compiler.cfsAiPath, "cfsai"),
		"ExecuTorch compiler not found"
	);

	const { acceleratorConfig, systemConfig, memoryMode } =
		resolveConfig(backend, cfg.target, output);

	const modelPath = path.resolve(compiler.cwd, cfg.files["Model"]);
	const args = [
		"-m",
		"cfsai_backend_executorch",
		"--model",
		modelPath,
		"--model-input",
		path.resolve(compiler.cwd, String(inputTensor)),
		"--output",
		pteFile,
		"--target",
		acceleratorConfig,
		"--config",
		await compiler.resolveConfigPath(cfg.target.Soc ?? ""),
		"--system-config",
		systemConfig,
		"--memory-mode",
		memoryMode
	];

	await runCompiler(
		pythonPath,
		args,
		compiler.cwd,
		path.dirname(modelPath)
	);
}

// A pickled .pt model needs its model module to be importable, so its folder is put on PYTHONPATH.
function runCompiler(
	pythonPath: string,
	args: string[],
	cwd: string,
	modelDir: string
): Promise<void> {
	return new Promise((resolve, reject) => {
		execFile(
			pythonPath,
			args,
			{ env: { ...cleanPythonEnv(), PYTHONPATH: modelDir }, cwd },
			(error, _stdout, stderr) => {
				if (error) {
					const lines = stderr.trim().split(/\r?\n/);
					reject(
						new AiCommandError({
							code: typeof error.code === "number" ? error.code : 1,
							validCodes: [0],
							events: [
								{
									type: "ERROR",
									message:
										lines
											.filter(
												(line, index) =>
													index === 0 ||
													/^(\w+\.)*\w*(Error|Exception):/.test(
														line
													) ||
													index >= lines.length - MAX_STDERR_LINES
											)
											.join("\n") ||
										error.message ||
										"ExecuTorch compilation failed."
								}
							]
						})
					);
				} else {
					resolve();
				}
			}
		);
	});
}

async function embedModels(
	backend: AiBackend,
	vcfgs: VerifiedConfig[],
	originals: Map<string, string>
): Promise<AiCommandResult> {
	const output: AiCommandResult = {
		code: 0,
		validCodes: [0],
		events: [],
		artifacts: { files: [] }
	};

	if (vcfgs.length > backend.MaxModels) {
		output.code = 1;
		output.events.push({
			type: "ERROR",
			message: `Too many models provided. Backend '${backend.Name}' supports a maximum of ${String(backend.MaxModels)} models.`
		});
		throw new AiCommandError(output);
	}

	for (const cfg of vcfgs) {
		const { workspace, name, out_dir: outDir } = cfg.prj_info;
		let buildDir = path.isAbsolute(outDir)
			? outDir
			: path.join(workspace, name, outDir);
		let reportDir = outDir;

		if (outDir === ".") {
			reportDir = path.join(name, "src", "adi_et");
			buildDir = path.join(buildDir, "src", "adi_et");
		}

		await fs.mkdir(buildDir, { recursive: true });

		const modelPath = await assertFileExists(
			path.resolve(cfg.files["Model"]),
			"ExecuTorch model not found"
		);
		const symbol = sanitizeToCIdentifier(
			cfg.backend.Extensions?.Symbol
				? String(cfg.backend.Extensions.Symbol)
				: cfg.name
		);
		const sectionAttr = (id: string) =>
			cfg.backend.Extensions?.[id]
				? `section("${String(cfg.backend.Extensions[id])}"), `
				: "";
		const upper = symbol.toUpperCase();
		const date = new Date().toString();

		const blobs = [
			{
				symbol,
				section: sectionAttr("Section"),
				path: modelPath
			}
		];

		if (cfg.files.Dataset) {
			blobs.push({
				symbol: `${symbol}_dataset`,
				section: sectionAttr("DatasetSection"),
				path: await assertFileExists(
					path.resolve(cfg.files.Dataset),
					"ExecuTorch dataset not found"
				)
			});
		}

		let cText = `/*\n * Generated C representation of ${symbol} on ${date}. Do not modify.\n${formatTargetComment(cfg.target)} */\n
#include "${symbol}.hpp"\n\n`;
		let macros = "";
		let externs = "";
		let sources = "";

		const cFile = await fs.open(
			path.join(buildDir, `${symbol}.cpp`),
			"w"
		);

		try {
			await cFile.write(cText);
			for (const blob of blobs) {
				await cFile.write(
					`alignas(16) const unsigned char ${blob.symbol}[] = {\n`
				);
				const size = await writeByteArray(cFile, blob.path, 16);
				await cFile.write(`\n};\n\n`);

				const hash = await hashFile(blob.path);
				macros += `#define ${blob.symbol.toUpperCase()}_LEN (${String(size)})\n`;
				externs += `extern const unsigned char ${blob.symbol}[] __attribute__((${blob.section}aligned(16)));\n`;
				const original = originals.get(blob.path);
				sources += original
					? ` * ${escapeBlockComment(original)} (compiled .pte sha256: ${hash})\n`
					: ` * ${escapeBlockComment(blob.path)} (sha256: ${hash})\n`;
			}
			cText = `const unsigned int ${symbol}_len = ${upper}_LEN;\n`;
			await cFile.write(cText);
		} finally {
			await cFile.close();
		}

		await fs.writeFile(
			path.join(buildDir, `${symbol}.hpp`),
			`/*\n * Generated C representation of ${symbol} on ${date}. Do not modify.\n
 * Generated from:\n${sources} */\n
#pragma once\n
${macros}
${externs}extern const unsigned int ${symbol}_len;\n`
		);

		addFileCreatedEvent(output, buildDir, reportDir, `${symbol}.cpp`);
		addFileCreatedEvent(output, buildDir, reportDir, `${symbol}.hpp`);
	}

	return output;
}
