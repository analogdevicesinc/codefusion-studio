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

import {type Image} from '../types/application-packages';
import {
	checkContainerCapacity,
	countContainerCapacityErrors,
	formatContainerCapacityMessage,
	validatePackageImages
} from './application-package-validation';

const SLOT_8K = 8192;

function createImage(overrides: Partial<Image> = {}): Image {
	return {
		id: crypto.randomUUID(),
		name: 'Image',
		locationType: 'hexAddress',
		locationAddress: '10000',
		slotSize: SLOT_8K,
		padHeader: true,
		path: '/path/app.bin',
		headerSize: 32,
		swapAlignment: '4',
		imageVersion: '1.0.0',
		bootable: true,
		...overrides
	};
}

// estimate = 0x20 + 0x400 + 0x630 + Σ(file size + header + custom TLVs + 0x400); fixed part = 2640.
describe('checkContainerCapacity', () => {
	it('should pass when two signed images fit', () => {
		const images = [
			createImage({binFileSize: 1000}),
			createImage({binFileSize: 1000})
		];

		expect(checkContainerCapacity(images)).to.equal(undefined);
		expect(countContainerCapacityErrors(images)).to.equal(0);
	});

	it('should return an error when the estimate exceeds the largest slot size', () => {
		const images = [
			createImage({binFileSize: 2000}),
			createImage({binFileSize: 2000})
		];

		expect(checkContainerCapacity(images)).to.deep.equal({
			estimate: 8752,
			limit: SLOT_8K
		});
		expect(countContainerCapacityErrors(images)).to.equal(1);
	});

	it('should pass when the estimate equals the limit', () => {
		const images = [
			createImage({binFileSize: 1720}),
			createImage({binFileSize: 1720})
		];

		expect(checkContainerCapacity(images)).to.equal(undefined);
	});

	it('should skip the check for a single image', () => {
		const images = [createImage({binFileSize: 100000})];

		expect(checkContainerCapacity(images)).to.equal(undefined);
		expect(countContainerCapacityErrors(images)).to.equal(0);
	});

	it('should skip images whose file size is unknown', () => {
		const images = [
			createImage({binFileSize: 2000}),
			createImage({binFileSize: undefined})
		];

		expect(checkContainerCapacity(images)).to.equal(undefined);
	});

	it('should use the largest slot size as the limit', () => {
		const images = [
			createImage({slotSize: 4096, binFileSize: 2000}),
			createImage({slotSize: 16384, binFileSize: 2000})
		];

		expect(checkContainerCapacity(images)).to.equal(undefined);
	});

	it('should default header size to 0x20 when unset', () => {
		const images = [
			createImage({headerSize: 0, binFileSize: 2000}),
			createImage({headerSize: 0, binFileSize: 2000})
		];

		expect(checkContainerCapacity(images)).to.deep.equal({
			estimate: 8752,
			limit: SLOT_8K
		});
	});

	it('should include custom TLV sizes in the estimate', () => {
		// Each TLV: 5000-byte value + 4-byte overhead = 5004 bytes.
		const customTLVs = [
			{id: 'tlv', name: 'TLV', tag: 0xa0, value: 'a'.repeat(5000)}
		];
		const images = [
			createImage({binFileSize: 1000, customTLVs}),
			createImage({binFileSize: 1000, customTLVs})
		];

		// 2640 + 2 × (1000 + 32 + 5004 + 1024) = 16760
		expect(checkContainerCapacity(images)).to.deep.equal({
			estimate: 16760,
			limit: SLOT_8K
		});
		expect(countContainerCapacityErrors(images)).to.equal(1);
	});

	it('should skip the check when no image has a slot size', () => {
		const images = [
			createImage({slotSize: 0, binFileSize: 5000}),
			createImage({slotSize: 0, binFileSize: 5000})
		];

		expect(checkContainerCapacity(images)).to.equal(undefined);
	});
});

describe('formatContainerCapacityMessage', () => {
	it('should fill estimate and limit into the error message', () => {
		const message = formatContainerCapacityMessage({
			estimate: 8752,
			limit: SLOT_8K
		});

		expect(message).to.equal(
			'Signed images need an estimated 8752 bytes including headers, signatures and trailer, which exceeds the container slot size of 8192 bytes (the largest image slot size). Increase the largest image slot size or remove images.'
		);
	});
});

describe('validatePackageImages', () => {
	it('should return an error when images are undefined or empty', () => {
		expect(validatePackageImages(undefined)).to.equal(
			'At least one image is required.'
		);
		expect(validatePackageImages([], 'custom')).to.equal('custom');
	});

	it('should pass when at least one image exists', () => {
		expect(validatePackageImages([createImage()])).to.equal(
			undefined
		);
	});
});
