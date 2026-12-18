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

import { CfsToolManager } from "../managers/cfs-tool-manager.js";

/**
 * A parsed `${name}` or `${name:argument}` variable token.
 */
export interface VariableToken {
	/** Full token text, e.g. `${config:cfs.project.target}`. */
	raw: string;
	/** Part before the first `:`, or the whole name if there is no colon. */
	name: string;
	/**
	 * Everything after the first `:`, unsplit. `undefined` for `${name}`
	 * tokens. Resolvers that need several arguments split and parse this
	 * themselves.
	 */
	argument?: string;
}

/**
 * Function signature for host-specific variable resolvers.
 *
 * A resolver receives a single parsed token and returns its value, or
 * `undefined` if it does not handle the token or cannot resolve it.
 * The returned value may itself contain further tokens; those are
 * resolved by {@link CfsVariableResolver}, not by the resolver.
 */
export type VariableResolver = (
	token: VariableToken
) => Promise<string | undefined> | string | undefined;

/**
 * Per-call resolution state. Created for each top-level resolve call and
 * never stored on the instance, since resolver results may change between
 * calls (e.g. when the CLI switches the workspace folder).
 */
interface ResolutionContext {
	/** Raw token → fully resolved value. */
	cache: Map<string, string>;
	/** Raw tokens currently being resolved, used for cycle detection. */
	stack: string[];
	/** Characters substituted for tokens so far, checked against the budget. */
	expandedLength: number;
}

/**
 * Options for {@link CfsVariableResolver}.
 */
export interface CfsVariableResolverOptions {
	/**
	 * Maximum number of characters a single resolve call may substitute
	 * for tokens, summed over all substitutions. Guards against acyclic
	 * chains that grow exponentially, e.g. `x0 = ${x1}${x1}`,
	 * `x1 = ${x2}${x2}`, and so on. Defaults to
	 * {@link DEFAULT_MAX_EXPANSION_LENGTH}.
	 */
	maxExpansionLength?: number;
}

/** Default for {@link CfsVariableResolverOptions.maxExpansionLength}. */
export const DEFAULT_MAX_EXPANSION_LENGTH = 1_000_000;

/**
 * Matches the argument of a `${cfs:managerId.methodId.idToProcess}` token.
 * The first two groups allow only letters; the third allows letters,
 * numbers, underscore, period, and hyphen.
 */
const CFS_ARGUMENT_PATTERN =
	/^([a-zA-Z]+)\.([a-zA-Z]+)\.([a-zA-Z0-9_.-]+)$/;

/**
 * Utility class to resolve template variables in strings and
 * configuration objects.
 *
 * Strings are parsed once into `${name}` / `${name:argument}` tokens.
 * Each token is passed to the registered resolvers in registration order
 * and the first non-`undefined` result wins. Values that contain further
 * tokens are resolved recursively. Tokens that no resolver handles are
 * left unchanged. Tokens may be nested, e.g.
 * `${cfs:tool.path.${config:cfs.project.toolchain.id}}`; inner tokens are
 * resolved first.
 *
 * Cyclic references (e.g. `a → b → a`) are detected and reported with the
 * full chain. Within a single resolve call, each distinct token is
 * resolved only once, and the total number of characters substituted
 * for tokens is limited (see
 * {@link CfsVariableResolverOptions.maxExpansionLength}).
 *
 * Out of the box only `${cfs:managerId.methodId.idToProcess}` is
 * supported; hosts register additional resolvers via
 * {@link registerResolver}.
 */
export class CfsVariableResolver {
	/**
	 * Dictionary of managers that provide resolution methods.
	 *
	 * Structure:
	 * {
	 *   "managerName": {
	 *     "methodName": Function
	 *   }
	 * }
	 *
	 * Example:
	 * {
	 *   "tool": {
	 *     "path": resolveTemplatePathsFunction
	 *   }
	 * }
	 */
	private managerDict: Record<
		string,
		Record<string, (i: string) => Promise<string>> | undefined
	> = {};
	private resolvers: VariableResolver[] = [];
	private readonly maxExpansionLength: number;

	/**
	 * @param toolManager - Resolves `${cfs:tool.path.*}` tokens.
	 * @param options - Optional resolution limits.
	 */
	constructor(
		toolManager: CfsToolManager,
		options: CfsVariableResolverOptions = {}
	) {
		this.maxExpansionLength =
			options.maxExpansionLength ?? DEFAULT_MAX_EXPANSION_LENGTH;

		this.managerDict.tool = {
			path: toolManager.resolveTemplatePaths.bind(toolManager)
		};

		// Core resolver behavior in cfs-lib: only cfs-scoped variables.
		this.registerResolver(this.resolveCfsVariable.bind(this));
	}

	/**
	 * Registers a host-specific resolver.
	 *
	 * Resolvers are asked in registration order; the first one returning
	 * a value other than `undefined` wins.
	 *
	 * @param resolver - The resolver to register.
	 */
	public registerResolver(resolver: VariableResolver): void {
		this.resolvers.push(resolver);
	}

	/**
	 * Recursively resolves template variables in object properties.
	 *
	 * This method handles the recursion through objects and arrays,
	 * processing all string values found within. Tokens shared by several
	 * values are resolved only once per call.
	 *
	 * @param obj - The object whose properties need to be processed
	 * @throws Error if a cyclic variable reference is detected or the
	 * expansion budget is exceeded
	 */
	public async resolveObjectVariables(
		obj: Record<string, unknown>
	): Promise<void> {
		await this.resolveObject(obj, this.createContext());
	}

	/**
	 * Resolves all template variables in a single string.
	 *
	 * @param value - The string that may contain template variables
	 * @returns The string with all resolvable variables replaced
	 * @throws Error if a cyclic variable reference is detected or the
	 * expansion budget is exceeded
	 */
	public async resolveStringVariables(
		value: string
	): Promise<string> {
		return this.resolveString(value, this.createContext());
	}

	private createContext(): ResolutionContext {
		return { cache: new Map(), stack: [], expandedLength: 0 };
	}

	private async resolveObject(
		obj: Record<string, unknown>,
		ctx: ResolutionContext
	): Promise<void> {
		for (const [key, value] of Object.entries(obj)) {
			const resolvedValue = await this.resolveValue(value, ctx);
			if (resolvedValue !== value) {
				obj[key] = resolvedValue;
			}
		}
	}

	/**
	 * Resolves template variables in a value of any type
	 *
	 * This helper method handles different value types:
	 * - Arrays: Process each element
	 * - Objects: Process recursively
	 * - Strings: Process template variables
	 * - Other types: Return unchanged
	 *
	 * @param value - The value to process
	 * @param ctx - The resolution context of the current call
	 * @returns The resolved value
	 */
	private async resolveValue(
		value: unknown,
		ctx: ResolutionContext
	): Promise<unknown> {
		// Handle arrays
		if (Array.isArray(value)) {
			const result = [...(value as unknown[])];
			for (let i = 0; i < result.length; i++) {
				result[i] = await this.resolveValue(result[i], ctx);
			}

			return result;
		}

		// Handle objects
		if (typeof value === "object" && value !== null) {
			const objValue = value as Record<string, unknown>;
			await this.resolveObject(objValue, ctx);
			return objValue;
		}

		// Handle strings with template variables
		if (typeof value === "string") {
			return this.resolveString(value, ctx);
		}

		// Return other types unchanged
		return value;
	}

	/**
	 * Replaces every token in `value` with its fully resolved value.
	 *
	 * Tokens are resolved strictly one after another. This is required for
	 * correctness, not only for predictable side effects: all tokens share
	 * `ctx.stack`, so resolving siblings concurrently (e.g. with
	 * `Promise.all`) would make them see each other on the stack and
	 * report false cycles.
	 */
	private async resolveString(
		value: string,
		ctx: ResolutionContext
	): Promise<string> {
		// Short-circuit if there are no template variable patterns to resolve
		if (!value.includes("${")) {
			return value;
		}

		return this.resolveRange(
			value,
			0,
			value.length,
			this.matchTokens(value),
			ctx
		);
	}

	/**
	 * Resolves the tokens in `value` between `from` (inclusive) and `to`
	 * (exclusive). Nested tokens are resolved by recursing into the
	 * token's range of the same string, so each character is visited once
	 * per call of {@link matchTokens}, however deeply tokens are nested.
	 *
	 * @param value - The string being resolved.
	 * @param from - Start of the range.
	 * @param to - End of the range.
	 * @param closers - Result of {@link matchTokens} for `value`.
	 * @param ctx - The resolution context of the current call.
	 * @returns The range with all resolvable tokens replaced.
	 */
	private async resolveRange(
		value: string,
		from: number,
		to: number,
		closers: Map<number, number>,
		ctx: ResolutionContext
	): Promise<string> {
		let result = "";
		let textStart = from;
		let i = from;
		while (i < to) {
			const end = closers.get(i);
			// Unclosed `${` has no entry and is kept as text.
			if (end === undefined) {
				i++;
				continue;
			}

			result += value.slice(textStart, i);
			// Resolve nested tokens first, e.g. `${env:X}` in
			// `${config:${env:X}}`, then the token they form.
			const body = await this.resolveRange(
				value,
				i + 2,
				end,
				closers,
				ctx
			);
			const resolved = await this.resolveBody(body, ctx);
			if (resolved !== `\${${body}}`) {
				this.consumeBudget(resolved.length, ctx);
			}
			result += resolved;
			i = end + 1;
			textStart = i;
		}

		return result + value.slice(textStart, to);
	}

	/**
	 * Pairs every `${` in `value` with the `}` that closes it, in a single
	 * pass. Each nested `${` must be closed by its own `}` first, so
	 * `${a:${b}}` closes at the last `}`. Openers that are never closed
	 * get no entry, and a `}` without an opener is ignored.
	 *
	 * @param value - The string to scan.
	 * @returns Map from the index of each closed `${` to the index of its
	 * `}`.
	 */
	private matchTokens(value: string): Map<number, number> {
		const closers = new Map<number, number>();
		const openers: number[] = [];
		let i = 0;
		while (i < value.length) {
			if (value.startsWith("${", i)) {
				openers.push(i);
				i += 2;
				continue;
			}

			if (value[i] === "}") {
				const open = openers.pop();
				if (open !== undefined) {
					closers.set(open, i);
				}
			}

			i++;
		}

		return closers;
	}

	/**
	 * Counts `length` substituted characters against the per-call budget.
	 * Cache hits are counted too, since they still copy their value into
	 * the output.
	 *
	 * @throws Error if the budget is exceeded
	 */
	private consumeBudget(
		length: number,
		ctx: ResolutionContext
	): void {
		ctx.expandedLength += length;
		if (ctx.expandedLength <= this.maxExpansionLength) {
			return;
		}

		const origin =
			ctx.stack.length > 0 ? ` while resolving ${ctx.stack[0]}` : "";
		throw new Error(
			`Variable expansion exceeded the limit of ` +
				`${String(this.maxExpansionLength)} characters${origin}`
		);
	}

	/**
	 * Parses the body of a token (the text between `${` and `}`, with
	 * nested tokens already resolved) and resolves it.
	 *
	 * The body is left as an unresolved `${body}` if its name is empty or
	 * it still contains braces, e.g. because a nested token was not
	 * handled by any resolver.
	 */
	private async resolveBody(
		body: string,
		ctx: ResolutionContext
	): Promise<string> {
		const raw = `\${${body}}`;
		const separator = body.indexOf(":");
		const name = separator === -1 ? body : body.slice(0, separator);
		if (name === "" || /[{}]/.test(body)) {
			return raw;
		}

		const argument =
			separator === -1 ? undefined : body.slice(separator + 1);
		return this.resolveToken({ raw, name, argument }, ctx);
	}

	/**
	 * Resolves a single token, including any tokens contained in its value.
	 *
	 * `ctx.stack` holds only the chain of tokens currently being resolved,
	 * not every token seen so far. A token that is repeated or reached via
	 * different paths is therefore not a cycle; only a token appearing
	 * inside its own expansion is.
	 */
	private async resolveToken(
		token: VariableToken,
		ctx: ResolutionContext
	): Promise<string> {
		const cached = ctx.cache.get(token.raw);
		if (cached !== undefined) {
			return cached;
		}

		if (ctx.stack.includes(token.raw)) {
			const chain = [...ctx.stack, token.raw].join(" → ");
			throw new Error(`Cyclic variable reference: ${chain}`);
		}

		ctx.stack.push(token.raw);
		let result: string;
		try {
			const value = await this.runResolvers(token);
			// Unhandled tokens are left in place, e.g. so VS Code can resolve
			// its native variables later.
			result =
				value === undefined
					? token.raw
					: await this.resolveString(value, ctx);
		} finally {
			ctx.stack.pop();
		}

		ctx.cache.set(token.raw, result);
		return result;
	}

	private async runResolvers(
		token: VariableToken
	): Promise<string | undefined> {
		for (const resolver of this.resolvers) {
			const value = await resolver(token);
			if (value !== undefined) {
				return value;
			}
		}

		return undefined;
	}

	/**
	 * Resolves a CFS-scoped `${cfs:managerId.methodId.idToProcess}` token.
	 *
	 * Looks up `managerId` and `methodId` in `managerDict` and invokes the
	 * mapped async method with `idToProcess`. Returns `undefined` for
	 * non-cfs tokens, unknown managers or methods, and when the mapped
	 * method throws (the error is logged).
	 *
	 * @param token - The token to resolve.
	 * @returns The resolved value, or `undefined` if not resolvable.
	 */
	private async resolveCfsVariable(
		token: VariableToken
	): Promise<string | undefined> {
		if (token.name !== "cfs" || token.argument === undefined) {
			return undefined;
		}

		const match = CFS_ARGUMENT_PATTERN.exec(token.argument);
		if (!match) {
			return undefined;
		}

		const [, managerId, methodId, idToProcess] = match;
		// Own-property checks keep prototype members such as
		// `constructor` from being reachable through the token.
		const manager = Object.hasOwn(this.managerDict, managerId)
			? this.managerDict[managerId]
			: undefined;
		const method =
			manager && Object.hasOwn(manager, methodId)
				? manager[methodId]
				: undefined;
		if (!(method instanceof Function)) {
			return undefined;
		}

		try {
			return await method(idToProcess);
		} catch (error) {
			console.error(
				`Error resolving template variable ${token.raw}:`,
				error
			);
			return undefined;
		}
	}
}
