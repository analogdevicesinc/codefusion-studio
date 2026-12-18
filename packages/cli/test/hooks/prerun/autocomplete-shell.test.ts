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

import hook, {
  normalizeShell,
  POWERSHELL_VERSION_WARNING
} from '../../../src/hooks/prerun/autocomplete-shell.js';

function makeHookOptions(
  commandId: string | undefined,
  argv: string[] = [],
  shell?: string
) {
  return {
    Command: {id: commandId},
    argv,
    config: {shell}
  };
}

/** Runs the hook and returns the warnings it reported. */
async function runHook(
  commandId: string | undefined,
  argv: string[] = [],
  shell?: string
): Promise<string[]> {
  const warnings: string[] = [];
  await hook.call(
    {warn: (message: string) => warnings.push(message)} as never,
    makeHookOptions(commandId, argv, shell) as never
  );
  return warnings;
}

describe('prerun hook: autocomplete-shell', () => {
  describe('normalizeShell', () => {
    it('treats bash.exe paths as bash', () => {
      expect(
        normalizeShell('C:\\Program Files\\Git\\bin\\bash.exe')
      ).to.equal('bash');
    });

    it('leaves other shells unchanged', () => {
      expect(normalizeShell('zsh')).to.equal('zsh');
      expect(normalizeShell('fish')).to.equal('fish');
    });
  });

  for (const commandId of ['autocomplete', 'autocomplete:script']) {
    describe(commandId, () => {
      for (const shell of ['bash', 'zsh', 'powershell']) {
        it(`accepts ${shell} as an argument`, async () => {
          await runHook(commandId, [shell], 'fish');
        });

        it(`accepts a detected ${shell} shell`, async () => {
          await runHook(commandId, [], shell);
        });
      }

      for (const shell of ['bash', 'zsh']) {
        it(`doesn't warn about the PowerShell version for ${shell}`, async () => {
          expect(await runHook(commandId, [shell])).to.deep.equal([]);
        });
      }

      it('accepts Git Bash on Windows as bash', async () => {
        await runHook(commandId, [], 'C:\\Git\\usr\\bin\\bash.exe');
      });

      it('rejects an unsupported shell given as an argument', async () => {
        let message = '';
        try {
          await runHook(commandId, ['fish'], 'bash');
        } catch (error) {
          message = (error as Error).message;
        }

        expect(message).to.equal(
          "Shell 'fish' isn't supported. Supported shells: bash, zsh, powershell."
        );
      });

      for (const shell of ['fish', 'sh', 'cmd.exe']) {
        it(`rejects the detected unsupported shell ${shell}`, async () => {
          let message = '';
          try {
            await runHook(commandId, [], shell);
          } catch (error) {
            message = (error as Error).message;
          }

          expect(message).to.contain(
            `Shell '${shell}' isn't supported`
          );
        });
      }

      it('ignores flags when looking for the shell argument', async () => {
        let message = '';
        try {
          await runHook(commandId, ['--other', 'fish']);
        } catch (error) {
          message = (error as Error).message;
        }

        expect(message).to.contain("Shell 'fish' isn't supported");
      });

      it('leaves a missing shell to the plugin', async () => {
        await runHook(commandId, [], undefined);
      });
    });
  }

  describe('PowerShell version warning', () => {
    it('warns that PowerShell 7 is required for the instructions', async () => {
      expect(
        await runHook('autocomplete', ['powershell'])
      ).to.deep.equal([POWERSHELL_VERSION_WARNING]);
      expect(
        await runHook('autocomplete', [], 'powershell')
      ).to.deep.equal([POWERSHELL_VERSION_WARNING]);
    });

    it('mentions PowerShell 7 and that 5.1 is not supported', () => {
      expect(POWERSHELL_VERSION_WARNING).to.contain('PowerShell 7');
      expect(POWERSHELL_VERSION_WARNING).to.contain('5.1');
    });

    it("doesn't warn for autocomplete script, whose output is captured", async () => {
      expect(
        await runHook('autocomplete:script', ['powershell'])
      ).to.deep.equal([]);
    });

    it("doesn't warn when only refreshing the cache", async () => {
      expect(
        await runHook(
          'autocomplete',
          ['--refresh-cache'],
          'powershell'
        )
      ).to.deep.equal([]);
    });
  });

  for (const flag of ['--refresh-cache', '-r']) {
    it(`doesn't check the shell with ${flag}`, async () => {
      await runHook('autocomplete', [flag], 'cmd.exe');
    });
  }

  it('ignores other commands', async () => {
    await runHook('socs:list', ['fish'], 'fish');
    await runHook(undefined, [], 'fish');
  });
});
