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
	CfsSchemaValidationError,
	CfsSchemaValidator,
	type CfsSchemaValidatorErrorType
} from "../../src/validation/schema-validation.js";

interface CurrentDoc {
	schemaVersion: string;
	name: string;
	count: number;
}

interface LegacyDoc {
	schemaVersion: string;
	title: string;
}

const currentSchema = {
	type: "object",
	properties: {
		schemaVersion: { type: "string" },
		name: { type: "string" },
		count: { type: "integer", default: 0 }
	},
	required: ["schemaVersion", "name"]
};

const legacySchema = {
	type: "object",
	properties: {
		schemaVersion: { type: "string" },
		title: { type: "string" }
	},
	required: ["schemaVersion", "title"]
};

function expectValidationError(
	fn: () => unknown,
	type: CfsSchemaValidatorErrorType
): CfsSchemaValidationError {
	try {
		fn();
	} catch (error) {
		expect(error).to.be.instanceOf(CfsSchemaValidationError);
		expect(error).to.be.instanceOf(Error);
		const validationError = error as CfsSchemaValidationError;
		expect(validationError.type).to.equal(type);
		return validationError;
	}
	expect.fail(`Expected a ${type} error to be thrown`);
}

describe("CfsSchemaValidator", () => {
	describe("addSchema", () => {
		it("returns the validator for chaining", () => {
			const validator = new CfsSchemaValidator<CurrentDoc>();

			expect(validator.addSchema(currentSchema, "2.0")).to.equal(
				validator
			);
		});

		it("does not compile the schema until it is used", () => {
			const validator = new CfsSchemaValidator<CurrentDoc>();

			expect(() =>
				validator.addSchema({ type: "not-a-type" }, "2.0")
			).to.not.throw();
			expect(() =>
				validator.validate({ schemaVersion: "2.0" })
			).to.throw();
		});
	});

	describe("validate", () => {
		it("returns data matching a schema selected by version string", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);

			const result = validator.validate({
				schemaVersion: "2.0",
				name: "board",
				count: 3
			});

			expect(result).to.deep.equal({
				schemaVersion: "2.0",
				name: "board",
				count: 3
			});
		});

		it("selects the schema whose version matches the data", () => {
			const validator = new CfsSchemaValidator<CurrentDoc>()
				.addSchema(currentSchema, "2.0")
				.addSchema<LegacyDoc>(legacySchema, "1.0", (data) => ({
					schemaVersion: "2.0",
					name: data.title,
					count: 0
				}));

			expect(
				validator.validate({
					schemaVersion: "1.0",
					title: "legacy"
				})
			).to.deep.equal({
				schemaVersion: "2.0",
				name: "legacy",
				count: 0
			});
			expect(
				validator.validate({
					schemaVersion: "2.0",
					name: "current",
					count: 1
				}).name
			).to.equal("current");
		});

		it("applies schema defaults to the input in place", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);
			const input: Record<string, unknown> = {
				schemaVersion: "2.0",
				name: "board"
			};

			const result = validator.validate(input);

			expect(result.count).to.equal(0);
			expect(input.count).to.equal(0);
		});

		it("selects a schema with a filter function", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					(data) => "name" in data
				);

			expect(
				validator.validate({ schemaVersion: "any", name: "x" }).name
			).to.equal("x");
		});

		it("forwards extra arguments to filters and mappings", () => {
			const filterArgs: unknown[] = [];
			const validator = new CfsSchemaValidator<
				CurrentDoc,
				[string, number]
			>().addSchema<LegacyDoc>(
				legacySchema,
				(_data, prefix, count) => {
					filterArgs.push(prefix, count);
					return true;
				},
				(data, prefix, count) => ({
					schemaVersion: "2.0",
					name: `${prefix}${data.title}`,
					count
				})
			);

			const result = validator.validate(
				{ schemaVersion: "1.0", title: "board" },
				"my-",
				7
			);

			expect(filterArgs).to.deep.equal(["my-", 7]);
			expect(result).to.deep.equal({
				schemaVersion: "2.0",
				name: "my-board",
				count: 7
			});
		});

		it("throws SCHEMA_NOT_FOUND when no schema version matches", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);

			expectValidationError(
				() =>
					validator.validate({
						schemaVersion: "3.0",
						name: "x"
					}),
				"SCHEMA_NOT_FOUND"
			);
		});

		it("throws SCHEMA_NOT_FOUND when no schemas are registered", () => {
			const validator = new CfsSchemaValidator<CurrentDoc>();

			expectValidationError(
				() => validator.validate({ schemaVersion: "2.0" }),
				"SCHEMA_NOT_FOUND"
			);
		});

		for (const input of [
			null,
			"2.0",
			42,
			true,
			{},
			[],
			[{ schemaVersion: "2.0", name: "x" }]
		]) {
			it(`throws SCHEMA_NOT_FOUND for input ${JSON.stringify(input)}`, () => {
				const validator =
					new CfsSchemaValidator<CurrentDoc>().addSchema(
						currentSchema,
						"2.0"
					);

				expectValidationError(
					() => validator.validate(input),
					"SCHEMA_NOT_FOUND"
				);
			});
		}

		it("throws MULTIPLE_SCHEMA_MATCH when several schemas match", () => {
			const validator = new CfsSchemaValidator<CurrentDoc>()
				.addSchema(currentSchema, "2.0")
				.addSchema(currentSchema, () => true);

			expectValidationError(
				() =>
					validator.validate({
						schemaVersion: "2.0",
						name: "x"
					}),
				"MULTIPLE_SCHEMA_MATCH"
			);
		});

		it("throws SCHEMA_VALIDATION_FAILED with every schema error", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);

			const error = expectValidationError(
				() =>
					validator.validate({
						schemaVersion: "2.0",
						count: "three"
					}),
				"SCHEMA_VALIDATION_FAILED"
			);

			expect(error.schemaErrors).to.have.length(2);
			const keywords = error.schemaErrors!.map((e) => e.keyword);
			expect(keywords).to.have.members(["required", "type"]);
			expect(error.message).to.contain("name");
			expect(error.message).to.contain("/count");
		});

		it("does not call the mapping when validation fails", () => {
			let mapped = false;
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema<LegacyDoc>(
					legacySchema,
					"1.0",
					(data) => {
						mapped = true;
						return {
							schemaVersion: "2.0",
							name: data.title,
							count: 0
						};
					}
				);

			expectValidationError(
				() => validator.validate({ schemaVersion: "1.0" }),
				"SCHEMA_VALIDATION_FAILED"
			);
			expect(mapped).to.equal(false);
		});
	});

	describe("parseJson", () => {
		it("parses and validates JSON text", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);

			const result = validator.parseJson(
				'{"schemaVersion": "2.0", "name": "board"}'
			);

			expect(result).to.deep.equal({
				schemaVersion: "2.0",
				name: "board",
				count: 0
			});
		});

		it("forwards extra arguments to validate", () => {
			const validator = new CfsSchemaValidator<
				CurrentDoc,
				[number]
			>().addSchema<LegacyDoc>(
				legacySchema,
				"1.0",
				(data, count) => ({
					schemaVersion: "2.0",
					name: data.title,
					count
				})
			);

			const result = validator.parseJson(
				'{"schemaVersion": "1.0", "title": "board"}',
				5
			);

			expect(result.count).to.equal(5);
		});

		it("throws INVALID_JSON for malformed JSON", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);

			const error = expectValidationError(
				() => validator.parseJson("{ not json"),
				"INVALID_JSON"
			);

			expect(error.message).to.match(/^Invalid JSON: /);
			expect(error.schemaErrors).to.equal(undefined);
		});

		for (const json of [
			"42",
			"3.14",
			'"2.0"',
			"true",
			"false",
			"null",
			"[]",
			'[{"schemaVersion": "2.0", "name": "board"}]',
			'["schemaVersion", "2.0"]'
		]) {
			it(`throws SCHEMA_NOT_FOUND for valid non-object JSON ${json}`, () => {
				const validator =
					new CfsSchemaValidator<CurrentDoc>().addSchema(
						currentSchema,
						"2.0"
					);

				const error = expectValidationError(
					() => validator.parseJson(json),
					"SCHEMA_NOT_FOUND"
				);

				expect(error.schemaErrors).to.equal(undefined);
			});
		}

		it("propagates validation errors from validate", () => {
			const validator =
				new CfsSchemaValidator<CurrentDoc>().addSchema(
					currentSchema,
					"2.0"
				);

			expectValidationError(
				() => validator.parseJson('{"schemaVersion": "9.9"}'),
				"SCHEMA_NOT_FOUND"
			);
		});
	});

	describe("schemas for non-object types", () => {
		const cases: Array<{
			name: string;
			schema: object;
			valid: unknown[];
			invalid: unknown[];
		}> = [
			{
				name: "number",
				schema: { type: "number" },
				valid: [42, 3.14, 0, -1],
				invalid: ["42", true, null, [], {}]
			},
			{
				name: "integer",
				schema: { type: "integer", minimum: 1 },
				valid: [1, 42],
				invalid: [0, 3.14, "1"]
			},
			{
				name: "string",
				schema: { type: "string", minLength: 1 },
				valid: ["hello"],
				invalid: ["", 42, null, ["hello"]]
			},
			{
				name: "boolean",
				schema: { type: "boolean" },
				valid: [true, false],
				invalid: ["true", 0, null]
			},
			{
				name: "null",
				schema: { type: "null" },
				valid: [null],
				invalid: [0, "", false, []]
			},
			{
				name: "array of strings",
				schema: { type: "array", items: { type: "string" } },
				valid: [[], ["a", "b"]],
				invalid: [["a", 1], "a", {}, null]
			},
			{
				name: "array of objects",
				schema: {
					type: "array",
					items: {
						type: "object",
						properties: { id: { type: "integer" } },
						required: ["id"]
					}
				},
				valid: [[], [{ id: 1 }, { id: 2 }]],
				invalid: [[{}], [{ id: "1" }], [1]]
			}
		];

		for (const { name, schema, valid, invalid } of cases) {
			describe(name, () => {
				const createValidator = () =>
					new CfsSchemaValidator<unknown>().addSchema(
						schema,
						() => true
					);

				for (const input of valid) {
					it(`validate accepts ${JSON.stringify(input)}`, () => {
						expect(createValidator().validate(input)).to.deep.equal(
							input
						);
					});

					it(`parseJson accepts ${JSON.stringify(input)}`, () => {
						expect(
							createValidator().parseJson(JSON.stringify(input))
						).to.deep.equal(input);
					});
				}

				for (const input of invalid) {
					it(`validate rejects ${JSON.stringify(input)}`, () => {
						const error = expectValidationError(
							() => createValidator().validate(input),
							"SCHEMA_VALIDATION_FAILED"
						);

						expect(error.schemaErrors).to.not.be.empty;
					});

					it(`parseJson rejects ${JSON.stringify(input)}`, () => {
						expectValidationError(
							() =>
								createValidator().parseJson(JSON.stringify(input)),
							"SCHEMA_VALIDATION_FAILED"
						);
					});
				}
			});
		}

		it("selects between object and array schemas by input type", () => {
			const validator = new CfsSchemaValidator<unknown>()
				.addSchema(currentSchema, (data) => !Array.isArray(data))
				.addSchema(
					{ type: "array", items: { type: "string" } },
					(data) => Array.isArray(data)
				);

			expect(validator.parseJson('["a", "b"]')).to.deep.equal([
				"a",
				"b"
			]);
			expect(
				validator.parseJson('{"schemaVersion": "2.0", "name": "x"}')
			).to.deep.include({ name: "x" });
		});

		it("applies the mapping to non-object data", () => {
			const validator = new CfsSchemaValidator<number>().addSchema<
				string[]
			>(
				{ type: "array", items: { type: "string" } },
				() => true,
				(data) => data.length
			);

			expect(validator.parseJson('["a", "b", "c"]')).to.equal(3);
		});

		it("applies schema defaults to array items", () => {
			const validator = new CfsSchemaValidator<
				Array<{ count: number }>
			>().addSchema(
				{
					type: "array",
					items: {
						type: "object",
						properties: { count: { type: "integer", default: 5 } }
					}
				},
				() => true
			);

			expect(validator.parseJson("[{}, {}]")).to.deep.equal([
				{ count: 5 },
				{ count: 5 }
			]);
		});
	});
});
