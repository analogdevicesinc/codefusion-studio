/**
 *
 * Copyright (c) 2025-2026 Analog Devices, Inc.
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

import {
	CfsVariableResolver,
	DEFAULT_MAX_EXPANSION_LENGTH,
	type VariableResolver
} from "../../src/utils/cfs-variable-resolver.js";
import { CfsToolManager } from "../../src/managers/cfs-tool-manager.js";
import { expect } from "chai";
import path from "node:path";

// Manual mock implementation for CfsToolManager
class MockToolManager {
	public resolveTemplatePathsCalls: string[] = [];

	resolveTemplatePaths(input: string): Promise<string> {
		this.resolveTemplatePathsCalls.push(input);

		const toolPaths: Record<string, string> = {
			"mock-tool-1": "/path/to/mock-tool-1",
			"mock-tool-2": "/path/to/mock-tool-2",
			"mock-tool-3": "/path/to/mock-tool-3",
			"mock-tool-4": "/path/to/mock-tool-4"
		};

		return Promise.resolve(toolPaths[input] || input);
	}
}

describe("CfsVariableResolver", function () {
	let toolManager: MockToolManager;
	let resolver: CfsVariableResolver;

	beforeEach(function () {
		toolManager = new MockToolManager();
		resolver = new CfsVariableResolver(
			toolManager as unknown as CfsToolManager
		);
	});

	it("should resolve a single template variable", async function () {
		const input =
			"Use ${cfs:tool.path.mock-tool-1} for version control";
		const expected = "Use /path/to/mock-tool-1 for version control";

		const result = await resolver.resolveStringVariables(input);

		expect(result).to.equal(
			expected,
			"Failed to resolve single template variable"
		);
		expect(toolManager.resolveTemplatePathsCalls.length).to.equal(
			1,
			"Expected 1 call to resolveTemplatePaths"
		);
		expect(toolManager.resolveTemplatePathsCalls[0]).to.equal(
			"mock-tool-1",
			"Expected call with mock-tool-1"
		);
	});

	it("should resolve multiple template variables in the same string", async function () {
		const input =
			"${cfs:tool.path.mock-tool-1}/usr/bin;${cfs:tool.path.mock-tool-2};${cfs:tool.path.mock-tool-3};${env:PATH}";
		const expected =
			"/path/to/mock-tool-1/usr/bin;/path/to/mock-tool-2;/path/to/mock-tool-3;${env:PATH}";

		const result = await resolver.resolveStringVariables(input);

		expect(result).to.equal(
			expected,
			"Failed to resolve multiple template variables"
		);
		expect(toolManager.resolveTemplatePathsCalls.length).to.equal(
			3,
			"Expected 3 calls to resolveTemplatePaths"
		);
		expect(toolManager.resolveTemplatePathsCalls).to.include(
			"mock-tool-1",
			"Expected call with mock-tool-1"
		);
		expect(toolManager.resolveTemplatePathsCalls).to.include(
			"mock-tool-2",
			"Expected call with mock-tool-2"
		);
		expect(toolManager.resolveTemplatePathsCalls).to.include(
			"mock-tool-3",
			"Expected call with mock-tool-3"
		);
	});

	it("should leave non-cfs variables untouched", async function () {
		const input =
			"${config:cfs.sdk.path}/MockDir/bin;${cfs:tool.path.mock-tool-3};${env:PATH}";
		const expected =
			"${config:cfs.sdk.path}/MockDir/bin;/path/to/mock-tool-3;${env:PATH}";

		const result = await resolver.resolveStringVariables(input);

		expect(result).to.equal(
			expected,
			"Failed to handle non-cfs variables correctly"
		);
		expect(toolManager.resolveTemplatePathsCalls.length).to.equal(
			1,
			"Expected 1 call to resolveTemplatePaths"
		);
		expect(toolManager.resolveTemplatePathsCalls[0]).to.equal(
			"mock-tool-3",
			"Expected call with mock-tool-3"
		);
	});

	it("should handle nested object resolution with template variables", async function () {
		const input = {
			name: "test-config",
			paths: [
				"${cfs:tool.path.mock-tool-1}/bin",
				"${cfs:tool.path.mock-tool-2}/bin"
			],
			environment: {
				PATH: "${cfs:tool.path.mock-tool-1}/usr/bin;${cfs:tool.path.mock-tool-3};${env:PATH}",
				HOME: "${cfs:tool.path.mock-tool-2}/home"
			}
		};

		const expected = {
			name: "test-config",
			paths: ["/path/to/mock-tool-1/bin", "/path/to/mock-tool-2/bin"],
			environment: {
				PATH: "/path/to/mock-tool-1/usr/bin;/path/to/mock-tool-3;${env:PATH}",
				HOME: "/path/to/mock-tool-2/home"
			}
		};

		await resolver.resolveObjectVariables(input);

		expect(input).to.deep.equal(
			expected,
			"Failed to resolve nested object variables"
		);
		// mock-tool-1 and mock-tool-2 are each used twice but resolved
		// only once per call thanks to the per-call cache.
		expect(toolManager.resolveTemplatePathsCalls.length).to.equal(
			3,
			"Expected 3 calls to resolveTemplatePaths"
		);
	});

	it("should handle mixed strings with multiple variable types", async function () {
		const input =
			"Use ${cfs:tool.path.mock-tool-4} with ${config:cfs.sdk.path} and ${cfs:tool.path.mock-tool-3}";
		const expected =
			"Use /path/to/mock-tool-4 with ${config:cfs.sdk.path} and /path/to/mock-tool-3";

		const result = await resolver.resolveStringVariables(input);

		expect(result).to.equal(
			expected,
			"Failed to handle mixed strings with multiple variable types"
		);
		expect(toolManager.resolveTemplatePathsCalls.length).to.equal(
			2,
			"Expected 2 calls to resolveTemplatePaths"
		);
		expect(toolManager.resolveTemplatePathsCalls).to.include(
			"mock-tool-4",
			"Expected call with mock-tool-4"
		);
		expect(toolManager.resolveTemplatePathsCalls).to.include(
			"mock-tool-3",
			"Expected call with mock-tool-3"
		);
	});
});

/**
 * Creates a resolver for `${name:key}` tokens backed by a lookup table.
 * Records every key it is asked for in `calls`.
 */
function tableResolver(
	name: string,
	table: Record<string, string>,
	calls: string[] = []
): VariableResolver {
	return (token) => {
		if (token.name !== name || token.argument === undefined) {
			return undefined;
		}

		calls.push(token.argument);
		return table[token.argument];
	};
}

/** Runs `fn` and returns the error it rejects with. */
async function captureError(
	fn: () => Promise<unknown>
): Promise<Error> {
	try {
		await fn();
	} catch (error) {
		return error as Error;
	}

	throw new Error("Expected function to throw");
}

describe("Custom resolver extensions", function () {
	let toolManager: MockToolManager;
	let resolver: CfsVariableResolver;

	beforeEach(function () {
		toolManager = new MockToolManager();
		resolver = new CfsVariableResolver(
			toolManager as unknown as CfsToolManager
		);
	});

	it("should resolve ${config:KEY} via registered resolver", async function () {
		resolver.registerResolver(
			tableResolver("config", { "cfs.project.target": "MAX32655" })
		);

		const result = await resolver.resolveStringVariables(
			"Target: ${config:cfs.project.target}"
		);

		expect(result).to.equal("Target: MAX32655");
	});

	it("should leave IDE-native variables untouched by default", async function () {
		const result = await resolver.resolveStringVariables(
			"${workspaceFolder}/build/${workspaceFolderBasename}.elf"
		);

		expect(result).to.equal(
			"${workspaceFolder}/build/${workspaceFolderBasename}.elf"
		);
	});

	it("should resolve ${command:CMD} via async registered resolver", async function () {
		resolver.registerResolver(async (token) =>
			token.name === "command" &&
			token.argument === "cfs.tool.path.msdk"
				? Promise.resolve("/opt/msdk")
				: undefined
		);

		const result = await resolver.resolveStringVariables(
			"SDK: ${command:cfs.tool.path.msdk}"
		);

		expect(result).to.equal("SDK: /opt/msdk");
	});

	it("should resolve chained custom variables", async function () {
		const workspaceFolder = "/workspace/78000-multi-msdk-hw/m4";

		resolver.registerResolver(
			tableResolver("config", {
				"cfs.programFile":
					"${workspaceFolder}/build/${workspaceFolderBasename}.elf"
			})
		);
		resolver.registerResolver((token) =>
			token.name === "workspaceFolder" ? workspaceFolder : undefined
		);
		resolver.registerResolver((token) =>
			token.name === "workspaceFolderBasename"
				? path.basename(workspaceFolder)
				: undefined
		);

		const result = await resolver.resolveStringVariables(
			"Program: ${config:cfs.programFile}"
		);

		expect(result).to.equal(
			"Program: /workspace/78000-multi-msdk-hw/m4/build/m4.elf"
		);
	});

	it("should resolve tokens produced by a resolver registered earlier", async function () {
		// config is registered before env, so the old whole-string
		// passes needed an extra pass for env → config.
		resolver.registerResolver(
			tableResolver("config", { target: "MAX32690" })
		);
		resolver.registerResolver(
			tableResolver("env", { TARGET: "${config:target}" })
		);

		const result =
			await resolver.resolveStringVariables("${env:TARGET}");

		expect(result).to.equal("MAX32690");
	});

	it("should resolve a token nested inside another token's argument", async function () {
		resolver.registerResolver(
			tableResolver("config", {
				"cfs.project.toolchain.id": "mock-tool-1"
			})
		);

		const result = await resolver.resolveStringVariables(
			"${cfs:tool.path.${config:cfs.project.toolchain.id}}/bin"
		);

		expect(result).to.equal("/path/to/mock-tool-1/bin");
		expect(toolManager.resolveTemplatePathsCalls).to.deep.equal([
			"mock-tool-1"
		]);
	});

	it("should resolve four layers of nested tokens", async function () {
		resolver.registerResolver(
			tableResolver("config", { "toolchain.key": "arm" })
		);
		resolver.registerResolver(
			tableResolver("env", { arm: "TOOL_ID" })
		);
		resolver.registerResolver(
			tableResolver("var", { TOOL_ID: "mock-tool-2" })
		);

		const result = await resolver.resolveStringVariables(
			"${cfs:tool.path.${var:${env:${config:toolchain.key}}}}/bin"
		);

		expect(result).to.equal("/path/to/mock-tool-2/bin");
		expect(toolManager.resolveTemplatePathsCalls).to.deep.equal([
			"mock-tool-2"
		]);
	});

	it("should leave a token unchanged when its nested token is unresolved", async function () {
		const result = await resolver.resolveStringVariables(
			"${cfs:tool.path.${env:TOOLCHAIN}}/bin"
		);

		expect(result).to.equal("${cfs:tool.path.${env:TOOLCHAIN}}/bin");
		expect(toolManager.resolveTemplatePathsCalls).to.deep.equal([]);
	});

	it("should keep an unclosed ${ as text and resolve later tokens", async function () {
		resolver.registerResolver(tableResolver("var", { a: "A" }));

		const result = await resolver.resolveStringVariables(
			"${broken ${var:a}"
		);

		expect(result).to.equal("${broken A");
	});

	it("should scan many unclosed openers in linear time", async function () {
		resolver.registerResolver(tableResolver("var", { a: "A" }));
		// 100,000 unclosed openers took billions of steps when each one
		// rescanned the rest of the string.
		const openers = "${".repeat(100_000);

		const startTime = performance.now();
		const result = await resolver.resolveStringVariables(
			`${openers}\${var:a}`
		);
		const elapsed = performance.now() - startTime;

		expect(result).to.equal(`${openers}A`);
		expect(elapsed).to.be.below(1000);
	});

	it("should resolve deeply nested tokens", async function () {
		// `${var:${var:...${var:x}...}}` where every level resolves to
		// `x`, so each body stays one character long.
		resolver.registerResolver((token) =>
			token.name === "var" ? "x" : undefined
		);
		const depth = 500;
		const input = "${var:".repeat(depth) + "x" + "}".repeat(depth);

		const result = await resolver.resolveStringVariables(input);

		expect(result).to.equal("x");
	});

	it("should return strings without variables unchanged", async function () {
		const result = await resolver.resolveStringVariables(
			"no variables here"
		);

		expect(result).to.equal("no variables here");
	});

	it("should use the first resolver that returns a value", async function () {
		const calls: string[] = [];
		resolver.registerResolver(tableResolver("var", {}, calls));
		resolver.registerResolver(tableResolver("var", { a: "second" }));
		resolver.registerResolver(tableResolver("var", { a: "third" }));

		const result = await resolver.resolveStringVariables("${var:a}");

		expect(result).to.equal("second");
		expect(calls).to.deep.equal(["a"]);
	});

	it("should leave tokens unchanged when the resolver returns undefined", async function () {
		resolver.registerResolver(tableResolver("var", { a: "A" }));

		const result = await resolver.resolveStringVariables(
			"${var:a}-${var:missing}-${other:x}"
		);

		expect(result).to.equal("A-${var:missing}-${other:x}");
	});

	it("should parse tokens without an argument and only split on the first colon", async function () {
		const tokens: unknown[] = [];
		resolver.registerResolver((token) => {
			tokens.push(token);
			return undefined;
		});

		await resolver.resolveStringVariables(
			"${/}${userHome}${resolver:a:b}"
		);

		expect(tokens).to.deep.equal([
			{ raw: "${/}", name: "/", argument: undefined },
			{ raw: "${userHome}", name: "userHome", argument: undefined },
			{ raw: "${resolver:a:b}", name: "resolver", argument: "a:b" }
		]);
	});

	it("should resolve a deep acyclic chain without a depth limit", async function () {
		const table: Record<string, string> = { "50": "end" };
		for (let i = 0; i < 50; i++) {
			table[String(i)] = `${String(i)}>` + `\${var:${String(i + 1)}}`;
		}
		resolver.registerResolver(tableResolver("var", table));

		const result = await resolver.resolveStringVariables("${var:0}");

		const expected =
			Array.from({ length: 50 }, (_, i) => `${String(i)}>`).join("") +
			"end";
		expect(result).to.equal(expected);
	});
});

describe("Cycle detection", function () {
	let resolver: CfsVariableResolver;

	beforeEach(function () {
		resolver = new CfsVariableResolver(
			new MockToolManager() as unknown as CfsToolManager
		);
	});

	it("should throw with the full chain for a two-token cycle", async function () {
		resolver.registerResolver(
			tableResolver("var", { a: "x${var:b}", b: "${var:a}" })
		);

		const error = await captureError(() =>
			resolver.resolveStringVariables("Value: ${var:a}")
		);

		expect(error.message).to.equal(
			"Cyclic variable reference: ${var:a} → ${var:b} → ${var:a}"
		);
	});

	it("should throw for a self-reference that grows the string", async function () {
		resolver.registerResolver(
			tableResolver("var", { a: "${var:a}/sub" })
		);

		const error = await captureError(() =>
			resolver.resolveStringVariables("${var:a}")
		);

		expect(error.message).to.equal(
			"Cyclic variable reference: ${var:a} → ${var:a}"
		);
	});

	it("should detect a cycle through a nested token", async function () {
		resolver.registerResolver(
			tableResolver("var", { a: "${var:${var:key}}", key: "a" })
		);

		const error = await captureError(() =>
			resolver.resolveStringVariables("${var:a}")
		);

		expect(error.message).to.equal(
			"Cyclic variable reference: ${var:a} → ${var:a}"
		);
	});

	it("should not treat a token repeated in one string as a cycle", async function () {
		resolver.registerResolver(tableResolver("env", { abc: "/foo" }));

		const result = await resolver.resolveStringVariables(
			"someString${env:abc}abc${env:abc}"
		);

		expect(result).to.equal("someString/fooabc/foo");
	});

	it("should not treat a token reached via two paths as a cycle", async function () {
		resolver.registerResolver(
			tableResolver("var", { a: "${var:b}-${var:b}", b: "B" })
		);

		const result = await resolver.resolveStringVariables("${var:a}");

		expect(result).to.equal("B-B");
	});

	it("should allow resolving again after a cycle error", async function () {
		resolver.registerResolver(
			tableResolver("var", { a: "${var:a}", ok: "fine" })
		);

		await captureError(() =>
			resolver.resolveStringVariables("${var:a}")
		);
		const result = await resolver.resolveStringVariables("${var:ok}");

		expect(result).to.equal("fine");
	});
});

describe("Resolution cache", function () {
	let resolver: CfsVariableResolver;

	beforeEach(function () {
		resolver = new CfsVariableResolver(
			new MockToolManager() as unknown as CfsToolManager
		);
	});

	it("should resolve each token once per resolveObjectVariables call", async function () {
		const calls: string[] = [];
		resolver.registerResolver(
			tableResolver(
				"var",
				{ A: "${var:B}", B: "${var:C}", C: "value" },
				calls
			)
		);
		const input = {
			a: "${var:A}",
			nested: { b: "${var:B}" },
			list: ["${var:C}", "${var:A}"]
		};

		await resolver.resolveObjectVariables(input);

		expect(input).to.deep.equal({
			a: "value",
			nested: { b: "value" },
			list: ["value", "value"]
		});
		expect(calls).to.deep.equal(["A", "B", "C"]);
	});

	it("should not reuse cached values across calls", async function () {
		let current = "first";
		resolver.registerResolver((token) =>
			token.name === "var" ? current : undefined
		);

		const first = await resolver.resolveStringVariables("${var:x}");
		current = "second";
		const second = await resolver.resolveStringVariables("${var:x}");

		expect(first).to.equal("first");
		expect(second).to.equal("second");
	});
});

/**
 * Builds `count` config settings where each one references the next
 * twice (`x0 = ${config:x1}${config:x1}`) and the last one is `x`, so
 * `${config:x0}` expands to 2^(count - 1) characters.
 */
function doublingChain(count: number): Record<string, string> {
	const table: Record<string, string> = {};
	for (let i = 0; i < count - 1; i++) {
		const next = `\${config:x${String(i + 1)}}`;
		table[`x${String(i)}`] = next + next;
	}

	table[`x${String(count - 1)}`] = "x";
	return table;
}

describe("Expansion budget", function () {
	it("should stop an exponentially growing acyclic expansion", async function () {
		const resolver = new CfsVariableResolver(
			new MockToolManager() as unknown as CfsToolManager
		);
		const calls: string[] = [];
		// 25 settings would expand to 16,777,216 characters.
		resolver.registerResolver(
			tableResolver("config", doublingChain(25), calls)
		);

		const error = await captureError(() =>
			resolver.resolveStringVariables("${config:x0}")
		);

		expect(error.message).to.equal(
			`Variable expansion exceeded the limit of ${String(DEFAULT_MAX_EXPANSION_LENGTH)} characters while resolving \${config:x0}`
		);
		// The cache keeps lookups linear even though the output is not.
		expect(calls).to.have.length(25);
	});

	it("should allow an expansion that fits within the budget", async function () {
		const resolver = new CfsVariableResolver(
			new MockToolManager() as unknown as CfsToolManager
		);
		// 2^15 = 32,768 characters, well below the default budget.
		resolver.registerResolver(
			tableResolver("config", doublingChain(16))
		);

		const result =
			await resolver.resolveStringVariables("${config:x0}");

		expect(result).to.equal("x".repeat(2 ** 15));
	});

	it("should honour a custom budget", async function () {
		const resolver = new CfsVariableResolver(
			new MockToolManager() as unknown as CfsToolManager,
			{ maxExpansionLength: 10 }
		);
		resolver.registerResolver(
			tableResolver("var", { short: "12345", long: "12345678901" })
		);

		expect(
			await resolver.resolveStringVariables(
				"${var:short}${var:short}"
			)
		).to.equal("1234512345");

		const error = await captureError(() =>
			resolver.resolveStringVariables("${var:long}")
		);
		expect(error.message).to.equal(
			"Variable expansion exceeded the limit of 10 characters"
		);
	});

	it("should share the budget across one resolveObjectVariables call but reset it between calls", async function () {
		const resolver = new CfsVariableResolver(
			new MockToolManager() as unknown as CfsToolManager,
			{ maxExpansionLength: 10 }
		);
		resolver.registerResolver(tableResolver("var", { a: "123456" }));

		await resolver.resolveObjectVariables({ one: "${var:a}" });
		await resolver.resolveObjectVariables({ two: "${var:a}" });

		const error = await captureError(() =>
			resolver.resolveObjectVariables({
				one: "${var:a}",
				two: "${var:a}"
			})
		);
		expect(error.message).to.equal(
			"Variable expansion exceeded the limit of 10 characters"
		);
	});
});
