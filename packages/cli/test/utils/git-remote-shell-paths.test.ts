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

import {
  toPosixShellPath,
  toPowerShellPath
} from '../../src/git-remote/shell-paths.js';

describe('git-remote shell paths', () => {
  describe('toPosixShellPath', () => {
    it('converts a Windows drive path to Git Bash form', () => {
      expect(
        toPosixShellPath('C:\\analog\\cfs\\git-remote')
      ).to.equal('/c/analog/cfs/git-remote');
      expect(toPosixShellPath('D:/a b/x')).to.equal('/d/a b/x');
    });

    it('leaves POSIX paths unchanged', () => {
      expect(toPosixShellPath('/opt/cfs/git-remote')).to.equal(
        '/opt/cfs/git-remote'
      );
    });

    it('escapes characters that are special in double quotes', () => {
      expect(toPosixShellPath('/opt/a$b`c"d')).to.equal(
        '/opt/a\\$b\\`c\\"d'
      );
    });

    it('converts UNC paths to forward slashes', () => {
      expect(toPosixShellPath('\\\\server\\share\\x')).to.equal(
        '//server/share/x'
      );
    });

    it('keeps and escapes a backslash in a POSIX path', () => {
      expect(toPosixShellPath('/opt/a\\b')).to.equal('/opt/a\\\\b');
    });

    it('never leaves a colon that would split PATH', () => {
      expect(toPosixShellPath('C:\\x')).to.not.include(':');
    });
  });

  describe('toPowerShellPath', () => {
    it('keeps ASCII paths and backslashes unchanged', () => {
      expect(toPowerShellPath('C:\\analog\\git-remote')).to.equal(
        'C:\\analog\\git-remote'
      );
    });

    it('escapes characters that are special in double quotes', () => {
      expect(toPowerShellPath('C:\\a$b`c"d')).to.equal(
        'C:\\a`$b``c`"d'
      );
    });

    it('replaces non-ASCII characters by [char] expressions', () => {
      expect(toPowerShellPath('C:\\Users\\Müller\\x')).to.equal(
        'C:\\Users\\M$([char]0x00FC)ller\\x'
      );
    });

    it('rebuilds surrogate pairs from both code units', () => {
      expect(toPowerShellPath('C:\\😀')).to.equal(
        'C:\\$([char]0xD83D)$([char]0xDE00)'
      );
    });

    it('produces ASCII-only output', () => {
      expect(toPowerShellPath('C:\\Ünï\\日本\\😀')).to.match(
        /^[ -~]*$/
      );
    });
  });
});
