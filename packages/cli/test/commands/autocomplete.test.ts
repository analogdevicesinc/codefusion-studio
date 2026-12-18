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

import {runCommand} from '@oclif/test';
import {expect} from 'chai';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// These tests run the real CLI (including the autocomplete plugin
// and the prerun hooks), so `dist/` must be built first.
describe('autocomplete', () => {
  let cacheDir: string;
  let originalCacheDir: string | undefined;

  const completionDir = () => path.join(cacheDir, 'autocomplete');
  const readCompletion = (file: string) =>
    fs.readFileSync(path.join(completionDir(), file), 'utf8');

  /** Runs `fn` with the SHELL environment variable set to `shell`. */
  async function withShell(shell: string, fn: () => Promise<void>) {
    const originalShell = process.env.SHELL;
    process.env.SHELL = shell;

    try {
      await fn();
    } finally {
      if (originalShell === undefined) {
        delete process.env.SHELL;
      } else {
        process.env.SHELL = originalShell;
      }
    }
  }

  beforeEach(() => {
    // Keep the generated completion files out of the user's cache.
    cacheDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'cfsutil-autocomplete-')
    );
    originalCacheDir = process.env.CFSUTIL_CACHE_DIR;
    process.env.CFSUTIL_CACHE_DIR = cacheDir;
  });

  afterEach(() => {
    if (originalCacheDir === undefined) {
      delete process.env.CFSUTIL_CACHE_DIR;
    } else {
      process.env.CFSUTIL_CACHE_DIR = originalCacheDir;
    }

    fs.rmSync(cacheDir, {recursive: true, force: true});
  });

  it('is listed by help', async () => {
    const {stdout} = await runCommand(['help'], {root: '..'});

    expect(stdout).to.match(/^\s+autocomplete\s+/m);
  });

  it('keeps the plugin-internal commands out of help', async () => {
    const {stdout} = await runCommand(['help'], {root: '..'});

    expect(stdout).not.to.contain('autocomplete script');
    expect(stdout).not.to.contain('autocomplete:create');
  });

  describe('setup instructions', () => {
    for (const shell of ['bash', 'zsh', 'powershell']) {
      it(`prints instructions for ${shell}`, async () => {
        const {stdout, error} = await runCommand(
          ['autocomplete', shell],
          {root: '..'}
        );

        expect(error).to.equal(undefined);
        expect(stdout).to.contain('Setup Instructions for CFSUTIL');
        expect(stdout).to.contain('cfsutil autocomplete script');
        expect(stdout).to.contain(shell);
      });
    }

    it('warns on stderr that PowerShell 7 is required', async () => {
      const {stdout, stderr} = await runCommand(
        ['autocomplete', 'powershell'],
        {root: '..'}
      );

      expect(stderr).to.contain('requires PowerShell 7 or later');
      expect(stderr).to.contain('5.1 is not supported');
      expect(stdout).not.to.contain('requires PowerShell 7');
    });

    it("doesn't warn about PowerShell for bash and zsh", async () => {
      for (const shell of ['bash', 'zsh']) {
        const {stderr} = await runCommand(['autocomplete', shell], {
          root: '..'
        });

        expect(stderr, shell).not.to.contain('PowerShell');
      }
    });

    it('keeps the output of autocomplete script free of warnings', async () => {
      const {stdout, stderr} = await runCommand(
        ['autocomplete', 'script', 'powershell'],
        {root: '..'}
      );

      expect(stderr).to.equal('');
      expect(stdout.trim()).to.match(/^\. .*cfsutil\.ps1$/);
    });

    for (const shell of ['fish', 'sh', 'cmd.exe']) {
      it(`reports that ${shell} isn't supported`, async () => {
        const {error} = await runCommand(['autocomplete', shell], {
          root: '..'
        });

        expect(error?.message).to.equal(
          `Shell '${shell}' isn't supported. Supported shells: bash, zsh, powershell.`
        );
        expect(fs.existsSync(completionDir())).to.equal(false);
      });
    }

    it('reports an unsupported shell that is detected automatically', async () => {
      await withShell('/usr/bin/fish', async () => {
        const {error, stdout} = await runCommand(['autocomplete'], {
          root: '..'
        });

        expect(error?.message).to.contain(
          "Shell 'fish' isn't supported"
        );
        expect(stdout).not.to.contain('Setup Instructions');
      });
    });

    it('rejects an unsupported shell for the script command', async () => {
      const {error, stdout} = await runCommand(
        ['autocomplete', 'script', 'fish'],
        {root: '..'}
      );

      expect(error?.message).to.contain(
        "Shell 'fish' isn't supported"
      );
      expect(stdout).to.equal('');
    });
  });

  describe('completion cache', () => {
    it('generates completion files for all supported shells', async () => {
      const {error} = await runCommand(
        ['autocomplete', '--refresh-cache'],
        {root: '..'}
      );

      expect(error).to.equal(undefined);
      for (const file of [
        'functions/bash/cfsutil.bash',
        'functions/zsh/_cfsutil',
        'functions/powershell/cfsutil.ps1'
      ]) {
        expect(
          fs.existsSync(path.join(completionDir(), file)),
          file
        ).to.equal(true);
      }
    });

    it('does not print setup instructions when refreshing', async () => {
      const {stdout} = await runCommand(
        ['autocomplete', '--refresh-cache'],
        {root: '..'}
      );

      expect(stdout).not.to.contain('Setup Instructions');
    });

    it('allows refreshing the cache from an unsupported shell', async () => {
      await withShell('/usr/bin/fish', async () => {
        const {error} = await runCommand(
          ['autocomplete', '--refresh-cache'],
          {root: '..'}
        );

        expect(error).to.equal(undefined);
        expect(fs.existsSync(completionDir())).to.equal(true);
      });
    });

    it('lists current commands and their flags', async () => {
      await runCommand(['autocomplete', '--refresh-cache'], {
        root: '..'
      });

      const bash = readCompletion('functions/bash/cfsutil.bash');
      expect(bash).to.match(/^socs:list .*--search-path/m);
      expect(bash).to.match(/^autocomplete .*--refresh-cache/m);
      // Commands are completed for the `cfs` alias, too.
      expect(bash).to.contain(
        'complete -F _cfsutil_autocomplete cfs'
      );
      expect(readCompletion('functions/zsh/_cfsutil')).to.contain(
        'compdef cfs=cfsutil'
      );
      expect(
        readCompletion('functions/powershell/cfsutil.ps1')
      ).to.contain('@("cfs","cfsutil")');
    });

    it('leaves out the hidden commands of the plugin', async () => {
      await runCommand(['autocomplete', '--refresh-cache'], {
        root: '..'
      });

      const bash = readCompletion('functions/bash/cfsutil.bash');
      expect(bash).not.to.match(/^autocomplete:/m);
      expect(bash).not.to.match(/^pkg:login /m);
    });

    it('writes a setup script that sources the cache', async () => {
      const {stdout} = await runCommand(
        ['autocomplete', 'script', 'bash'],
        {root: '..'}
      );

      expect(stdout).to.contain(
        path.join(completionDir(), 'bash_setup')
      );
    });
  });

  describe('existing commands', () => {
    it('behave the same after autocomplete has been set up', async () => {
      const args = ['help', 'socs:list'];
      const before = await runCommand(args, {root: '..'});

      await runCommand(['autocomplete', 'bash'], {root: '..'});
      const after = await runCommand(args, {root: '..'});

      expect(after.error).to.equal(before.error);
      expect(after.stdout).to.equal(before.stdout);
      expect(before.stdout).to.contain('socs list');
    });
  });
});
