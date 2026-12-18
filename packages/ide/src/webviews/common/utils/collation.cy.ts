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

import {expect} from 'chai';
import {getCollator} from './collation';

describe('getCollator', () => {
	it('sorts numbers inside names numerically for the natural preset', () => {
		const sorted = ['TMR10', 'TMR2', 'TMR1'].sort(
			getCollator('natural').compare
		);

		expect(sorted).to.deep.equal(['TMR1', 'TMR2', 'TMR10']);
	});

	it('ignores case and accents for the natural preset', () => {
		// Pin the locale: accents are distinct base letters in e.g. sv-SE.
		const {compare} = getCollator('natural', 'en-US');

		expect(compare('uart1', 'UART1')).to.equal(0);
		expect(compare('a', 'ä')).to.equal(0);
	});

	it('returns the same instance for the same preset and locale', () => {
		expect(getCollator('natural')).to.equal(getCollator('natural'));
		expect(getCollator('natural', 'en-US')).to.equal(
			getCollator('natural', 'en-US')
		);
	});

	it('returns separate instances for different locales', () => {
		expect(getCollator('natural', 'en')).to.not.equal(
			getCollator('natural', 'en-US')
		);
		expect(getCollator('natural', 'en-US')).to.not.equal(
			getCollator('natural')
		);
	});

	it('applies the requested locale', () => {
		expect(
			getCollator('natural', 'en-US').resolvedOptions().locale
		).to.equal('en-US');

		expect(
			getCollator('natural', 'en-US').compare('a', 'ä')
		).to.equal(0);
		expect(
			getCollator('natural', 'sv-SE').compare('a', 'ä')
		).to.not.equal(0);
	});
});
