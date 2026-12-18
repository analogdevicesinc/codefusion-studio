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
	filterUnsatisfiedPackages,
	findLatestVersion,
	findMatchingVersion,
	isVersionSatisfied
} from "../../src/utils/semantic-versioning.js";
import { expect } from "chai";

describe("Semantic Versioning utilities", () => {
	describe("findLatestVersion", () => {
		it("should return undefined for empty array", () => {
			expect(findLatestVersion([])).to.be.undefined;
		});

		it("should return undefined when no valid versions exist", () => {
			expect(findLatestVersion(["invalid", "not-a-version", "bad"]))
				.to.be.undefined;
		});

		it("should filter out invalid versions and return valid one", () => {
			expect(
				findLatestVersion(["invalid", "1.0.0", "not-a-version"])
			).to.equal("1.0.0");
		});
	});

	describe("findMatchingVersion", () => {
		const availableVersions = ["1.0.0", "1.1.0", "1.2.0", "2.0.0"];

		it("should return matching version for exact version match", () => {
			const result = findMatchingVersion("1.1.0", availableVersions);
			expect(result).to.equal("1.1.0");
		});

		it("should return highest matching version for range", () => {
			const result = findMatchingVersion("^1.0.0", availableVersions);
			expect(result).to.equal("1.2.0");
		});

		it("should return undefined when exact version not found", () => {
			const result = findMatchingVersion("3.0.0", availableVersions);
			expect(result).to.be.undefined;
		});

		it("should return undefined when no version satisfies range", () => {
			const result = findMatchingVersion("^3.0.0", availableVersions);
			expect(result).to.be.undefined;
		});

		it("should return undefined for empty available versions array", () => {
			const result = findMatchingVersion("1.0.0", []);
			expect(result).to.be.undefined;
		});

		it("should return undefined for invalid version string", () => {
			const result = findMatchingVersion(
				"not-valid",
				availableVersions
			);
			expect(result).to.be.undefined;
		});

		it("should return undefined for invalid range string", () => {
			const result = findMatchingVersion(
				"totally-invalid-range",
				availableVersions
			);
			expect(result).to.be.undefined;
		});

		it("should filter invalid versions and match against valid ones", () => {
			const result = findMatchingVersion("1.0.0", [
				"invalid",
				"1.0.0",
				"bad"
			]);
			expect(result).to.equal("1.0.0");
		});
	});

	describe("isVersionSatisfied", () => {
		it("should accept an identical version string", () => {
			expect(isVersionSatisfied("1.2.3", "1.2.3")).to.be.true;
			expect(isVersionSatisfied("custom-build", "custom-build")).to.be
				.true;
		});

		it("should reject a different exact version", () => {
			expect(isVersionSatisfied("1.2.3", "1.2.4")).to.be.false;
			expect(isVersionSatisfied("1.2.3", "1.2.3+build5")).to.be.false;
			expect(isVersionSatisfied("1.2", "1.2.3")).to.be.false;
			expect(isVersionSatisfied("1.2.3", "1.2")).to.be.false;
		});

		it("should never treat an exact version containing x as a range", () => {
			expect(
				isVersionSatisfied("1.2.3+other", "1.2.3+exp.sha.5114f85")
			).to.be.false;
			expect(isVersionSatisfied("1.0.0", "1.0.0-linux")).to.be.false;
			expect(isVersionSatisfied("1.0.0-linux", "1.0.0-linux")).to.be
				.true;
		});

		it("should evaluate caret and tilde ranges", () => {
			expect(isVersionSatisfied("1.4.2", "^1.2.0")).to.be.true;
			expect(isVersionSatisfied("2.0.0", "^1.2.0")).to.be.false;
			expect(isVersionSatisfied("1.2.9", "~1.2.0")).to.be.true;
			expect(isVersionSatisfied("1.3.0", "~1.2.0")).to.be.false;
		});

		it("should evaluate comparator, wildcard and OR ranges", () => {
			expect(isVersionSatisfied("1.5.0", ">=1.0.0 <2.0.0")).to.be
				.true;
			expect(isVersionSatisfied("2.0.0", ">=1.0.0 <2.0.0")).to.be
				.false;
			expect(isVersionSatisfied("2.0.0", "*")).to.be.true;
			expect(isVersionSatisfied("3.1.0", "^1.0.0 || ^3.0.0")).to.be
				.true;
			expect(isVersionSatisfied("2.0.0", "^1.0.0 || ^3.0.0")).to.be
				.false;
		});

		it("should defer syntax the install plan treats as an exact version", () => {
			expect(isVersionSatisfied("1.9.9", "1.x")).to.be.false;
			expect(isVersionSatisfied("1.9.9", "1.X")).to.be.false;
			expect(isVersionSatisfied("1.5.0", "1.0.0 - 2.0.0")).to.be
				.false;
			expect(isVersionSatisfied("1.x", "1.x")).to.be.true;
		});

		it("should not match prereleases against a plain range", () => {
			expect(isVersionSatisfied("1.2.0-beta.1", "^1.0.0")).to.be
				.false;
		});

		it("should treat unparsable input as unsatisfied", () => {
			expect(isVersionSatisfied("1.2.3", "^not-a-version")).to.be
				.false;
			expect(isVersionSatisfied("not-semver", "^1.0.0")).to.be.false;
		});
	});

	describe("filterUnsatisfiedPackages", () => {
		it("should drop packages whose installed version satisfies the requirement", () => {
			const result = filterUnsatisfiedPackages(
				[
					{ name: "msdk", version: "1.2.3" },
					{ name: "zephyr", version: "^3.0.0" }
				],
				[
					{ name: "msdk", version: "1.2.3" },
					{ name: "zephyr", version: "3.7.1" }
				]
			);

			expect(result).to.deep.equal([]);
		});

		it("should keep packages that are not installed", () => {
			const result = filterUnsatisfiedPackages(
				[{ name: "msdk", version: "1.2.3" }],
				[{ name: "zephyr", version: "3.7.1" }]
			);

			expect(result).to.deep.equal([
				{ name: "msdk", version: "1.2.3" }
			]);
		});

		it("should keep packages installed at an unsatisfying version", () => {
			const result = filterUnsatisfiedPackages(
				[
					{ name: "msdk", version: "1.2.3" },
					{ name: "zephyr", version: "^4.0.0" }
				],
				[
					{ name: "msdk", version: "1.2.2" },
					{ name: "zephyr", version: "3.7.1" }
				]
			);

			expect(result.map((p) => p.name)).to.deep.equal([
				"msdk",
				"zephyr"
			]);
		});

		it("should keep requirements the install plan treats as exact versions", () => {
			const requirements = [
				{ name: "msdk", version: "1.x" },
				{ name: "zephyr", version: "1.0.0 - 2.0.0" }
			];

			expect(
				filterUnsatisfiedPackages(requirements, [
					{ name: "msdk", version: "1.9.9" },
					{ name: "zephyr", version: "1.5.0" }
				])
			).to.deep.equal(requirements);
		});

		it("should keep everything when nothing is installed", () => {
			const requirements = [
				{ name: "msdk", version: "1.2.3" },
				{ name: "zephyr", version: "^3.0.0" }
			];

			expect(
				filterUnsatisfiedPackages(requirements, [])
			).to.deep.equal(requirements);
		});

		it("should preserve order and the original objects", () => {
			const first = { name: "a", version: "1.0.0", extra: true };
			const second = { name: "b", version: "1.0.0" };
			const third = { name: "c", version: "1.0.0" };

			const result = filterUnsatisfiedPackages(
				[first, second, third],
				[{ name: "b", version: "1.0.0" }]
			);

			expect(result).to.have.length(2);
			expect(result[0]).to.equal(first);
			expect(result[1]).to.equal(third);
		});
	});
});
