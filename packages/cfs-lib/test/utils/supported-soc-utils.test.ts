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

import { supportsModelFile } from "../../src/utils/supported-soc-utils.js";

describe("supported-soc-utils", function () {
	describe("supportsModelFile", function () {
		const withTypes = (supportedModelTypes?: string[]) => ({
			features: { aiprof: { supportedModelTypes } }
		});

		it("GIVEN a plugin without supportedModelTypes WHEN checking any model THEN return true", function () {
			expect(
				supportsModelFile({ features: {} }, "model.onnx")
			).to.equal(true);
			expect(supportsModelFile(withTypes(), "model.onnx")).to.equal(
				true
			);
		});

		it("GIVEN supportedModelTypes WHEN the model extension is listed THEN return true", function () {
			expect(
				supportsModelFile(
					withTypes([".tflite"]),
					"/models/model.tflite"
				)
			).to.equal(true);
		});

		it("GIVEN supportedModelTypes WHEN the model extension is not listed THEN return false", function () {
			expect(
				supportsModelFile(
					withTypes([".tflite"]),
					"/models/model.onnx"
				)
			).to.equal(false);
			expect(
				supportsModelFile(withTypes([]), "model.tflite")
			).to.equal(false);
		});

		it("GIVEN supportedModelTypes WHEN case or leading dot differ THEN return true", function () {
			expect(
				supportsModelFile(
					withTypes(["TFLITE"]),
					"C:\\models\\Model.TfLite"
				)
			).to.equal(true);
		});

		it("GIVEN a model URL WHEN it has a query string THEN ignore the query", function () {
			expect(
				supportsModelFile(
					withTypes([".tflite"]),
					"https://example.com/model.tflite?raw=true#x"
				)
			).to.equal(true);
		});

		it("GIVEN a file URL WHEN checking the model THEN use its path", function () {
			expect(
				supportsModelFile(
					withTypes([".tflite"]),
					"file:///models/model.tflite"
				)
			).to.equal(true);
		});

		it("GIVEN an unparseable URL WHEN checking the model THEN treat it as a path", function () {
			expect(
				supportsModelFile(
					withTypes([".tflite"]),
					"http://exa mple.com/model.tflite"
				)
			).to.equal(true);
		});

		it("GIVEN a local path WHEN it contains '#' THEN keep the whole path", function () {
			expect(
				supportsModelFile(
					withTypes([".tflite"]),
					"/my#dir/model.tflite"
				)
			).to.equal(true);
		});
	});
});
