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

import * as semver from "semver";

/**
 * Find the latest version string from a list of semantic version strings.
 * @param versions - Array of version strings (e.g., ["1.0.0", "1.2.0"])
 * @returns The highest (latest) version string, or undefined if no valid versions found.
 */
export function findLatestVersion(
	versions: string[]
): string | undefined {
	if (versions.length === 0) {
		return undefined;
	}

	// Filter out invalid versions and sort descending
	const validVersions = versions.filter((v) => semver.valid(v));

	if (validVersions.length === 0) {
		return undefined;
	}

	const sorted = semver.rsort([...validVersions]);

	return sorted[0];
}

/**
 * Find a matching version from available versions based on a version or range specification.
 *
 * @param versionOrRange - Either an exact version or a valid semver range
 * See: https://www.npmjs.com/package/semver for a list of all valid range formats
 *
 * @param availableVersions - Array of available version strings to match against
 * @returns The matching version string if found, undefined otherwise
 *
 * @example
 * // Exact version - requires exact match
 * findMatchingVersion("1.2.0", ["1.0.0", "1.2.0", "1.3.0"]) // "1.2.0"
 *
 * @example
 * // Semver ranges - finds highest compatible version.
 * findMatchingVersion("^1.0.0", ["1.0.0", "1.2.0", "2.0.0"]) // "1.2.0"
 * findMatchingVersion("~1.2.0", ["1.2.0", "1.2.5", "1.3.0"]) // "1.2.5"
 * findMatchingVersion(">=1.1.0 <2.0.0", ["1.0.0", "1.2.0", "1.5.0", "2.0.0"]) // "1.5.0"
 *
 * @example
 * // No match found
 * findMatchingVersion("3.0.0", ["1.0.0", "2.0.0"]) // undefined
 */
export function findMatchingVersion(
	versionOrRange: string,
	availableVersions: string[]
): string | undefined {
	// Filter to only valid semver versions
	const validVersions = availableVersions.filter((v) =>
		semver.valid(v)
	);

	// Check if input is an exact valid version
	if (semver.valid(versionOrRange)) {
		// Exact version - require exact match
		const exactMatch = validVersions.find((v) =>
			semver.eq(v, versionOrRange)
		);

		return exactMatch;
	}

	// Check if input is a valid range
	if (semver.validRange(versionOrRange)) {
		// Range - find highest satisfying version
		return (
			semver.maxSatisfying(validVersions, versionOrRange) ?? undefined
		);
	}

	// Invalid version/range format
	return undefined;
}

// The package manager's range syntax (`has_version_range` in cmd_cfs.py). Any
// other expression, such as `1.x` or a hyphen range, is an exact version there
// that only an identical string satisfies.
const RANGE_OPERATOR_PATTERN = /[~^><|*]/;

/**
 * Checks whether an installed version fulfils the version a manifest asks for,
 * the way the package manager's install plan does. An identical string always
 * does. A plain version (including prerelease tags and build metadata) never
 * matches a different string. Ranges using the package manager's range syntax
 * (^, ~, >, <, ||, *) are evaluated with semver. Other expressions, such as
 * `1.x` or hyphen ranges, and anything that cannot be evaluated count as
 * unsatisfied, so callers fall back to the authoritative install plan.
 * @param installedVersion - The version that is installed
 * @param requestedVersion - The exact version or range declared by a manifest
 * @returns True when the installed version satisfies the request
 */
export function isVersionSatisfied(
	installedVersion: string,
	requestedVersion: string
): boolean {
	if (installedVersion === requestedVersion) {
		return true;
	}

	if (
		semver.valid(requestedVersion) ||
		!RANGE_OPERATOR_PATTERN.test(requestedVersion)
	) {
		return false;
	}

	return (
		findMatchingVersion(requestedVersion, [installedVersion]) !==
		undefined
	);
}

/**
 * Drops the requirements that an installed package already satisfies.
 * @param requirements - Packages declared by workspace manifests
 * @param installed - Installed packages, at most one version per name
 * @returns The requirements still needing a check, in their original order
 */
export function filterUnsatisfiedPackages<
	T extends { name: string; version: string }
>(
	requirements: readonly T[],
	installed: readonly { name: string; version: string }[]
): T[] {
	const installedVersions = new Map(
		installed.map((pkg) => [pkg.name, pkg.version])
	);

	return requirements.filter((pkg) => {
		const installedVersion = installedVersions.get(pkg.name);

		return (
			installedVersion === undefined ||
			!isVersionSatisfied(installedVersion, pkg.version)
		);
	});
}
