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

import {isJsonRequestedInArgv} from '../../src/utils/json-argv.js';

describe('isJsonRequestedInArgv', () => {
  for (const argv of [
    ['--format', 'json'],
    ['-f', 'json'],
    ['--format=json'],
    ['-f=json'],
    ['-fjson'],
    ['--json'],
    ['-j'],
    ['-vj'],
    ['-jv'],
    ['-qj'],
    ['-vfjson'],
    ['-qf=json'],
    ['-vf', 'json'],
    ['foo', '--format', 'json', '--', 'bar']
  ]) {
    it(`detects JSON in ${JSON.stringify(argv)}`, () => {
      expect(isJsonRequestedInArgv(argv)).to.equal(true);
    });
  }

  for (const argv of [
    [],
    ['--format', 'text'],
    ['--format'],
    ['--', '--format', 'json'],
    ['--', '--json'],
    ['--', '-fjson'],
    ['--', '-vj'],
    ['-ftext'],
    ['-vf', 'text'],
    // `f` consumes the rest of the group, so `j` is its value here
    ['-fj'],
    // `x` is not a base boolean flag, so the group is not walked
    ['-xj'],
    ['--formatjson']
  ]) {
    it(`does not detect JSON in ${JSON.stringify(argv)}`, () => {
      expect(isJsonRequestedInArgv(argv)).to.equal(false);
    });
  }
});
