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

import {
	Ajv2020,
	JSONSchemaType,
	Schema,
	ValidateFunction
} from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const ajv = new Ajv2020({
	allErrors: true,
	strict: false,
	verbose: true,
	useDefaults: true
});
addFormats.default(ajv);

type SchemaVersionFilter<Targs extends any[] = []> = (
	data: any,
	...args: Targs
) => boolean;

interface SchemaContext<OutputType, TArgs extends any[] = []> {
	validator: (data: any, ...args: TArgs) => OutputType;
	filter: (data: any, ...args: TArgs) => boolean;
}

/**
 * Validates JSON data against one of several registered JSON schemas
 * (draft 2020-12) and maps the result to a common output type.
 *
 * Each class instance must register one or more schemas via addSchema method.
 * These schemas are lazily loaded only when they are first needed.
 *
 * A validator instance is tied to a specific output type which is the return
 * type for all validation methods. In order to provide support for schemas
 * that do not match with that type, a mapping function between the not-matching
 * schema and the output type must be provided. For more info check addSchema method.
 *
 * @typeParam OutputType - The type returned after successful validation.
 * @typeParam TArgs - Type of extra arguments forwarded to schema filters and
 * mapping functions. The validator instance does not interpret these arguments.
 */
export class CfsSchemaValidator<
	OutputType,
	TArgs extends any[] = []
> {
	private validatorList: SchemaContext<OutputType, TArgs>[] = [];

	constructor() {}

	/**
	 * Registers a schema whose validated data is already `OutputType`.
	 *
	 * @param schema - The JSON schema to validate against.
	 * @param schemaVersion - Either the exact `schemaVersion` value the
	 * input must have, or a filter function that returns `true` when
	 * this schema applies to the input.
	 * @returns This validator, for chaining.
	 */
	public addSchema(
		schema: Schema | JSONSchemaType<OutputType>,
		schemaVersion: string | SchemaVersionFilter<TArgs>
	): CfsSchemaValidator<OutputType, TArgs>;
	/**
	 * Registers a schema for an intermediate type `T` and a mapping that
	 * converts validated `T` data to `OutputType`.
	 *
	 * Use this to support older schema versions by migrating them to
	 * the current output shape.
	 *
	 * @param schema - The JSON schema to validate against.
	 * @param schemaVersion - Either the exact `schemaVersion` value the
	 * input must have, or a filter function that returns `true` when
	 * this schema applies to the input. If a filter function is used, it receives
	 * the same extra arguments passed to the validation call.
	 * @param typeMapping - Converts validated data to `OutputType`.
	 * Receives the same extra arguments passed to the validation call.
	 * @returns This validator, for chaining.
	 */
	public addSchema<T = OutputType>(
		schema: Schema | JSONSchemaType<T>,
		schemaVersion: string | SchemaVersionFilter<TArgs>,
		typeMapping: (data: T, ...args: TArgs) => OutputType
	): CfsSchemaValidator<OutputType, TArgs>;
	public addSchema<T = OutputType>(
		schema: Schema | JSONSchemaType<T>,
		schemaVersion: string | SchemaVersionFilter<TArgs>,
		typeMapping?: (data: T, ...args: TArgs) => OutputType
	): CfsSchemaValidator<OutputType, TArgs> {
		// The overload above should ensure this is only possible when schema is for OutputType.
		if (!typeMapping) {
			typeMapping = (data: T, ..._: TArgs): any => data;
		}

		let ajvValidator: ValidateFunction<T> | undefined;

		const newValidator = (data: any, ...args: TArgs) => {
			// Use lazy compilation to avoid compiling schemas that are never used
			if (!ajvValidator) {
				ajvValidator = ajv.compile<T>(schema);
			}
			if (!ajvValidator(data)) {
				const errors = ajvValidator.errors;
				throw new CfsSchemaValidationError(
					"SCHEMA_VALIDATION_FAILED",
					`Schema validation failed:\n- ${ajv.errorsText(errors, { separator: "\n- " })}`,
					errors ?? undefined
				);
			}
			return typeMapping(data, ...args);
		};

		const finalSchemaFilter =
			typeof schemaVersion === "string"
				? (data: any, ..._: TArgs) => {
						return (
							typeof data === "object" &&
							data &&
							"schemaVersion" in data &&
							data.schemaVersion === schemaVersion
						);
					}
				: (data: any, ..._: TArgs) => schemaVersion(data, ..._);

		this.validatorList.push({
			validator: newValidator,
			filter: finalSchemaFilter
		});

		return this;
	}

	/**
	 * Validates an already-parsed data against all known schemas
	 * and applies the appropriate type mapping. If multiple schemas
	 * match or no schema matches, an error is thrown.
	 *
	 * Schema defaults are applied to `data` in place.
	 *
	 * @param data - The data to validate.
	 * @param args - Extra arguments forwarded to filters and mappings.
	 * @returns The validated data, mapped to `OutputType`.
	 * @throws {CfsSchemaValidationError} With type `SCHEMA_NOT_FOUND` if
	 * no schema matches, `MULTIPLE_SCHEMA_MATCH` if more than one does,
	 * or `SCHEMA_VALIDATION_FAILED` if the data does not conform.
	 */
	public validate(data: any, ...args: TArgs): OutputType {
		const potentialValidators = this.validatorList
			.filter((v) => v.filter(data, ...args))
			.map((v) => v.validator);
		if (potentialValidators.length === 0) {
			throw new CfsSchemaValidationError(
				"SCHEMA_NOT_FOUND",
				`Could not find a matching schema for the provided data`
			);
		} else if (potentialValidators.length > 1) {
			throw new CfsSchemaValidationError(
				"MULTIPLE_SCHEMA_MATCH",
				`Multiple schemas matched the provided data`
			);
		}

		return potentialValidators[0](data, ...args);
	}

	/**
	 * Parses a JSON string and validates the result with
	 * {@link CfsSchemaValidator.validate}.
	 *
	 * @param jsonContent - The raw JSON text.
	 * @param args - Extra arguments forwarded to filters and mappings.
	 * @returns The validated data, mapped to `OutputType`.
	 * @throws {CfsSchemaValidationError} With type `INVALID_JSON` if the
	 * text cannot be parsed, or any error `validate` throws.
	 */
	public parseJson(jsonContent: string, ...args: TArgs): OutputType {
		let parsedFile;

		try {
			parsedFile = JSON.parse(jsonContent);
		} catch (error) {
			const message =
				error instanceof Error ? error.message : String(error);

			// Throw an error if the JSON structure is incorrect
			throw new CfsSchemaValidationError(
				"INVALID_JSON",
				`Invalid JSON: ${message}`
			);
		}

		return this.validate(parsedFile, ...args);
	}
}

/** A single schema violation as reported by Ajv. */
export type CfsSchemaError = NonNullable<
	ValidateFunction["errors"]
>[number];

/** The category of failure reported by {@link CfsSchemaValidationError}. */
export type CfsSchemaValidatorErrorType =
	| "INVALID_JSON"
	| "SCHEMA_NOT_FOUND"
	| "MULTIPLE_SCHEMA_MATCH"
	| "SCHEMA_VALIDATION_FAILED";

/**
 * Error thrown by {@link CfsSchemaValidator} when input cannot be
 * parsed, matched to a schema, or validated.
 */
export class CfsSchemaValidationError extends Error {
	/**
	 * @param type - The category of failure.
	 * @param message - A human-readable description.
	 * @param errors - The individual schema violations, present only
	 * when `type` is `SCHEMA_VALIDATION_FAILED`.
	 */
	constructor(
		readonly type: CfsSchemaValidatorErrorType,
		message: string,
		readonly schemaErrors?: CfsSchemaError[]
	) {
		super(message);
	}
}
