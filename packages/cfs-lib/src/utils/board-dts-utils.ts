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
import { existsSync } from "node:fs";
import path from "node:path";
import { DtParser } from "../parsers/dt-parser/DtParser.js";

function getAdiZephyrSdkBase(zephyrBase: string): string {
	return path.join(zephyrBase, "..", "adi-zephyr-sdk");
}

/**
 * Result of {@link parseBoardDts}.
 *
 * - `ok`: the board DTS was parsed successfully.
 * - `not-found`: no board DTS exists at the resolved path.
 * - `parse-error`: the board DTS exists but could not be parsed
 *   (e.g. syntax error or unresolved `#include`).
 */
export type ParseBoardDtsResult =
	| {
			status: "ok";
			dtsPath: string;
			tree: Record<string, unknown>;
	  }
	| { status: "not-found"; dtsPath: string }
	| { status: "parse-error"; dtsPath: string; error: unknown };

/**
 * Resolves the path to the board's `.dts` file from the
 * Zephyr base directory and the Zephyr board name.
 * A board file in the sibling `adi-zephyr-sdk` directory
 * takes precedence over the one in the Zephyr base.
 *
 * @param zephyrBase - The Zephyr base directory
 *   (e.g. `C:/analog/cfs/2.3.0/SDK/zephyr/zephyr`)
 * @param zephyrBoardName - The board name from
 *   PlatformConfig (e.g. `max32655evkit/max32655/m4`)
 * @returns The resolved path to the board `.dts` file
 */
export function resolveBoardDtsPath(
	zephyrBase: string,
	zephyrBoardName: string
): string {
	const boardDir = zephyrBoardName.split("/")[0];
	const dtsName = zephyrBoardName.replace(/\//g, "_") + ".dts";
	const boardDtsSubPath = path.join(
		"boards",
		"adi",
		boardDir,
		dtsName
	);
	const adiSdkDtsPath = path.join(
		getAdiZephyrSdkBase(zephyrBase),
		boardDtsSubPath
	);

	if (existsSync(adiSdkDtsPath)) {
		return adiSdkDtsPath;
	}

	return path.join(zephyrBase, boardDtsSubPath);
}

/**
 * Builds the standard include directories needed by
 * the DtParser when parsing Zephyr board DTS files.
 * Boards from the sibling `adi-zephyr-sdk` directory
 * also get the Zephyr base include directories.
 *
 * @param zephyrBase - The Zephyr base directory
 * @param dtsPath - The resolved board `.dts` path
 */
function buildIncludeDirs(
	zephyrBase: string,
	dtsPath: string
): string[] {
	const dtsDirs = (base: string): string[] =>
		["", "arm", "common", "vendor", "xtensa"].map((sub) =>
			path.join(base, "dts", sub)
		);
	const adiSdkBase = getAdiZephyrSdkBase(zephyrBase);

	if (dtsPath.startsWith(adiSdkBase + path.sep)) {
		return [...dtsDirs(adiSdkBase), ...dtsDirs(zephyrBase)];
	}

	return dtsDirs(zephyrBase);
}

/**
 * Parses a board's `.dts` file with `DtParser` (which
 * resolves all `#include` directives) and returns the
 * raw parsed JSON tree.
 *
 * @param zephyrBase - The Zephyr base directory
 * @param zephyrBoardName - The board name from
 *   PlatformConfig (e.g. `max32655evkit/max32655/m4`)
 * @returns A {@link ParseBoardDtsResult} describing whether the
 *   board DTS was parsed, not found, or failed to parse
 */
export async function parseBoardDts(
	zephyrBase: string,
	zephyrBoardName: string
): Promise<ParseBoardDtsResult> {
	const dtsPath = resolveBoardDtsPath(zephyrBase, zephyrBoardName);
	const includeDirs = buildIncludeDirs(zephyrBase, dtsPath);

	try {
		await fs.access(dtsPath);
	} catch {
		return { status: "not-found", dtsPath };
	}

	try {
		const parser = new DtParser({ includeDirs });

		const tree = (await parser.jsonFromFile(dtsPath)) as Record<
			string,
			unknown
		>;

		return { status: "ok", dtsPath, tree };
	} catch (error) {
		console.warn(
			`Failed to parse board DTS ${dtsPath} with include dirs ${includeDirs}:`,
			error
		);
		return { status: "parse-error", dtsPath, error };
	}
}
