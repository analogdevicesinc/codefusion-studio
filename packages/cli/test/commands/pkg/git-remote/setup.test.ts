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
import {runCommand} from '@oclif/test';
import path from 'node:path';

describe('pkg git-remote setup', () => {
  describe('default behavior (no flags)', () => {
    it('returns the git-remote helper path', async () => {
      const {stdout, error} = await runCommand(
        ['pkg', 'git-remote', 'setup'],
        {root: '..'}
      );

      expect(error).to.be.undefined;
      expect(stdout.trim()).to.not.equal('');
      expect(stdout.trim()).to.include('git-remote');
    });

    it('returns a valid absolute path', async () => {
      const {stdout} = await runCommand(
        ['pkg', 'git-remote', 'setup'],
        {
          root: '..'
        }
      );

      const outputPath = stdout.trim();
      expect(path.isAbsolute(outputPath)).to.be.true;
    });
  });

  describe('--bash flag', () => {
    it('outputs bash configuration script', async () => {
      const {stdout, error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--bash'],
        {root: '..'}
      );

      expect(error).to.be.undefined;
      expect(stdout).to.include(
        '# Add CFS git-remote helper to PATH'
      );
      expect(stdout).to.include('export PATH=');
      expect(stdout).to.include(':$PATH');
    });

    it('includes the helper path in the export statement', async () => {
      const {stdout} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--bash'],
        {root: '..'}
      );

      expect(stdout).to.match(/export PATH=".*git-remote:\$PATH"/);
    });
  });

  describe('--zsh flag', () => {
    it('outputs zsh configuration script', async () => {
      const {stdout, error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--zsh'],
        {root: '..'}
      );

      expect(error).to.be.undefined;
      expect(stdout).to.include(
        '# Add CFS git-remote helper to PATH'
      );
      expect(stdout).to.include('export PATH=');
      expect(stdout).to.include(':$PATH');
    });

    it('outputs the same format as bash', async () => {
      const {stdout: bashOut} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--bash'],
        {root: '..'}
      );
      const {stdout: zshOut} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--zsh'],
        {root: '..'}
      );

      // Both should have the same format (export PATH=...)
      expect(bashOut.trim()).to.equal(zshOut.trim());
    });
  });

  describe('--powershell flag', () => {
    it('outputs PowerShell configuration script', async () => {
      const {stdout, error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--powershell'],
        {root: '..'}
      );

      expect(error).to.be.undefined;
      expect(stdout).to.include(
        '# Add CFS git-remote helper to PATH'
      );
      expect(stdout).to.include('$env:PATH =');
      expect(stdout).to.include(';$env:PATH');
    });

    it('includes the helper path in the PowerShell statement', async () => {
      const {stdout} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--powershell'],
        {root: '..'}
      );

      expect(stdout).to.match(
        /\$env:PATH = ".*git-remote;\$env:PATH"/
      );
    });

    it('uses Windows path separator (semicolon)', async () => {
      const {stdout} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--powershell'],
        {root: '..'}
      );

      // PowerShell uses semicolon, not colon
      expect(stdout).to.include(';$env:PATH');
      expect(stdout).to.not.match(/:\$env:PATH/);
    });
  });

  describe('appending to a profile', () => {
    for (const shell of ['bash', 'zsh', 'powershell']) {
      it(`starts the --${shell} script with a blank line`, async () => {
        const {stdout} = await runCommand(
          ['pkg', 'git-remote', 'setup', `--${shell}`],
          {root: '..'}
        );

        // Keeps the comment from being joined to a last profile line
        // that has no trailing newline.
        expect(stdout).to.match(
          /^\r?\n# Add CFS git-remote helper to PATH/
        );
      });
    }

    it('does not start the raw path output with a blank line', async () => {
      const {stdout} = await runCommand(
        ['pkg', 'git-remote', 'setup'],
        {root: '..'}
      );

      expect(stdout).to.not.match(/^\s/);
    });
  });

  describe('inherited base flags', () => {
    const rejectedFlags = [
      ['-f', 'json'],
      ['--format', 'json'],
      ['-f', 'text'],
      ['-q'],
      ['--quiet'],
      ['-v'],
      ['--verbose'],
      ['--json']
    ];

    for (const flag of rejectedFlags) {
      it(`rejects ${flag.join(' ')}`, async () => {
        const {error, stdout} = await runCommand(
          ['pkg', 'git-remote', 'setup', ...flag],
          {root: '..'}
        );

        expect(error).to.not.be.undefined;
        expect(String(error)).to.match(/Nonexistent flag/i);
        expect(stdout.trim()).to.equal('');
      });
    }
  });

  describe('--help', () => {
    it('uses the real command name and lists only shell flags', async () => {
      const {stdout, error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--help'],
        {root: '..'}
      );

      expect(error).to.be.undefined;
      expect(stdout).to.include('cfsutil pkg git-remote setup --zsh');
      expect(stdout).to.not.include('git-helper');
      expect(stdout).to.not.match(
        /--format|--verbose|--quiet|--json/
      );
    });
  });

  describe('flag mutual exclusivity', () => {
    it('rejects --bash and --zsh together', async () => {
      const {error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--bash', '--zsh'],
        {root: '..'}
      );

      expect(error).to.not.be.undefined;
      expect(String(error)).to.include(
        '--bash=true cannot also be provided when using --zsh'
      );
      expect(String(error)).to.include(
        '--zsh=true cannot also be provided when using --bash'
      );
    });

    it('rejects --bash and --powershell together', async () => {
      const {error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--bash', '--powershell'],
        {root: '..'}
      );

      expect(error).to.not.be.undefined;
      expect(String(error)).to.match(
        /errors occurred|exclusive|cannot be used/i
      );
    });

    it('rejects --zsh and --powershell together', async () => {
      const {error} = await runCommand(
        ['pkg', 'git-remote', 'setup', '--zsh', '--powershell'],
        {root: '..'}
      );

      expect(error).to.not.be.undefined;
      expect(String(error)).to.match(
        /errors occurred|exclusive|cannot be used/i
      );
    });
  });
});
