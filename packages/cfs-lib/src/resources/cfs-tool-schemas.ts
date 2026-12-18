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

export namespace v1 {
	export const toolJsonSchema = {
		type: "object",
		required: [
			"name",
			"description",
			"id",
			"vendor",
			"version",
			"schemaVersion"
		],
		properties: {
			name: {
				type: "string",
				description: "Tool name"
			},
			description: {
				type: "string",
				description: "Tool description"
			},
			id: {
				type: "string",
				description:
					"Unique tool ID used for identifying the tool and comparing tool versions"
			},
			vendor: {
				type: "string",
				description: "Tool vendor"
			},
			version: {
				type: "string",
				description: "Tool version"
			},
			schemaVersion: {
				type: "string",
				description: "`tool.json` schema version",
				pattern: "^1\\.0$"
			},
			license: {
				type: "string",
				description: "The relative path to the software license"
			},
			paths: {
				type: "array",
				items: { type: "string" },
				description: "Paths to add to the Path environment variable"
			},
			envVars: {
				type: "array",
				items: {
					type: "object",
					properties: {
						name: { type: "string" },
						value: { type: "string" },
						isPath: { type: "boolean", default: false },
						append: { type: ["boolean", "string"], default: false }
					},
					required: ["name", "value"]
				},
				description: "Environment variables to set"
			},
			compilerPath: {
				type: "string",
				description:
					"Relative path to the toolchain compiler, e.g. gcc"
			},
			debuggerPath: {
				type: "string",
				description: "Relative path to the debugger, e.g. gdb"
			}
		}
	};

	export interface ToolJson {
		/** Tool name */
		name: string;
		/** Tool description */
		description: string;
		/** Unique tool ID used for identifying the tool and comparing tool versions */
		id: string;
		/** Tool vendor */
		vendor: string;
		/** Tool version */
		version: string;
		/** `tool.json` schema version */
		schemaVersion: string;
		/** The relative path to the software license */
		license?: string;
		/** Paths to add to the Path environment variable */
		paths?: string[];
		/** Environment variables to set */
		envVars?: {
			name: string;
			value: string;
			isPath: boolean;
			append: boolean | string;
		}[];
		/** Relative path to the toolchain compiler, e.g. gcc */
		compilerPath?: string;
		/** Relative path to the debugger, e.g. gdb */
		debuggerPath?: string;
	}
}

export namespace v2 {
	export const toolJsonSchema = {
		type: "object",
		required: [
			"name",
			"description",
			"id",
			"vendor",
			"version",
			"schemaVersion"
		],
		properties: {
			name: {
				type: "string",
				description: "Tool name"
			},
			description: {
				type: "string",
				description: "Tool description"
			},
			id: {
				type: "string",
				description:
					"Unique tool ID used for identifying the tool and comparing tool versions"
			},
			vendor: {
				type: "string",
				description: "Tool vendor"
			},
			version: {
				type: "string",
				description: "Tool version"
			},
			schemaVersion: {
				type: "string",
				description: "`tool.json` schema version",
				pattern: "^2\\.0$"
			},
			license: {
				type: "string",
				description: "The relative path to the software license"
			},
			env: {
				type: "array",
				items: {
					type: "object",
					properties: {
						name: { type: "string" },
						value: { type: "string" },
						relativePath: { type: "boolean", default: false },
						append: { type: ["boolean", "string"], default: false }
					},
					required: ["name", "value"]
				},
				description: "Environment variables contributed by the tool"
			},
			variables: {
				type: "object",
				additionalProperties: {
					anyOf: [
						{ type: "string" },
						{
							type: "object",
							properties: {
								value: { type: "string" },
								relativePath: { type: "boolean", default: false }
							},
							required: ["value"]
						}
					]
				},
				description: "Custom variables defined by the tool"
			}
		}
	};

	interface EnvironmentVariable {
		name: string;
		value: string;
		relativePath: boolean;
		/** When set to true, the value will be appended to values provided by other tools using
		 * OS path separator.
		 * A string can be passed to be used as a custom separator.
		 * If set to false or undefined, the value will override any values provided by other tools. */
		append: boolean | string;
	}

	interface Variable {
		value: string;
		relativePath: boolean;
	}

	export interface ToolJson {
		/** Tool name */
		name: string;
		/** Tool description */
		description: string;
		/** Unique tool ID used for identifying the tool and comparing tool versions */
		id: string;
		/** Tool vendor */
		vendor: string;
		/** Tool version */
		version: string;
		/** `tool.json` schema version */
		schemaVersion: string;
		/** The relative path to the software license */
		license?: string;
		/** Environment variables contributed by the tool */
		env?: EnvironmentVariable[];
		/** Custom variables defined by the tool */
		variables?: Record<string, Variable | string>;
	}
}
