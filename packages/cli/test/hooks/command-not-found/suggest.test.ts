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
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stripVTControlCharacters} from 'node:util';
import Sinon from 'sinon';

import hook, {
  commandNotFoundDeps
} from '../../../src/hooks/command-not-found/suggest.js';
import {
  assertValidEnvelope,
  type CliErrorEnvelope
} from '../../utils/assert-json-envelope.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const runBinPath = path.resolve(__dirname, '../../../bin/run.js');

/** Minimal hook options; the hook only reads these fields itself. */
function makeHookOptions(argv: string[]) {
  return {
    id: 'workspac:creat',
    argv,
    config: {bin: 'cfsutil', topicSeparator: ' '}
  };
}

describe('hooks:command_not_found', () => {
  describe('JSON mode', () => {
    for (const jsonFlags of [
      ['--format', 'json'],
      ['-f=json'],
      ['-fjson'],
      ['-vfjson'],
      ['--json']
    ]) {
      it(`prints an error envelope for ${jsonFlags.join(' ')}`, async () => {
        const {error, stdout} = await runCommand(
          ['workspac', 'creat', ...jsonFlags],
          {root: '..'}
        );

        expect(error?.oclif?.exit).to.equal(127);

        const envelope = assertValidEnvelope(
          stdout
        ) as CliErrorEnvelope;
        expect(envelope).to.deep.equal({
          ok: false,
          command: 'workspac creat',
          errors: [
            {
              code: 'COMMAND_NOT_FOUND',
              message:
                'Command "workspac creat" not found. Run cfsutil --help to see available commands.'
            }
          ]
        });
      });
    }

    it('does not delegate to the plugin hook', async () => {
      const sandbox = Sinon.createSandbox();
      try {
        const delegate = sandbox.stub(
          commandNotFoundDeps,
          'notFoundHook'
        );
        const context = {
          log: sandbox.stub(),
          exit: sandbox.stub().throws(new Error('EEXIT: 127'))
        };

        await hook
          .call(
            context as never,
            makeHookOptions(['--format', 'json']) as never
          )
          .catch(() => {});

        expect(delegate.called).to.equal(false);
        expect(context.exit.calledOnceWithExactly(127)).to.equal(
          true
        );
      } finally {
        sandbox.restore();
      }
    });
  });

  describe('text mode', () => {
    let sandbox: Sinon.SinonSandbox;

    beforeEach(() => {
      sandbox = Sinon.createSandbox();
    });

    afterEach(() => {
      sandbox.restore();
    });

    it('forwards its context and options to the plugin hook', async () => {
      const result = {ran: 'workspace:create'};
      const delegate = sandbox
        .stub(commandNotFoundDeps, 'notFoundHook')
        .resolves(result);
      const context = {log: sandbox.stub(), exit: sandbox.stub()};
      const options = makeHookOptions(['--name', 'foo']);

      const returned = await hook.call(
        context as never,
        options as never
      );

      expect(delegate.calledOnce).to.equal(true);
      expect(delegate.firstCall.thisValue).to.equal(context);
      expect(delegate.firstCall.args[0]).to.equal(options);
      expect(returned).to.equal(result);
      expect(context.log.called, 'no JSON output').to.equal(false);
    });

    it('propagates errors thrown by the plugin hook', async () => {
      const failure = new Error('Run cfsutil help');
      sandbox
        .stub(commandNotFoundDeps, 'notFoundHook')
        .rejects(failure);

      const thrown = await hook
        .call({} as never, makeHookOptions([]) as never)
        .then(
          () => undefined,
          (error: unknown) => error
        );

      expect(thrown).to.equal(failure);
    });

    // End-to-end through the built CLI with stdin closed: the plugin's
    // confirmation prompt fails immediately instead of waiting, so this
    // covers the real plugin's warning and error output and exit code.
    it('prints the plugin warning and help hint without prompting', () => {
      const result = spawnSync(
        process.execPath,
        [runBinPath, 'workspac', 'creat'],
        {
          encoding: 'utf8',
          input: '',
          // Below the plugin's 10 s prompt timeout, so a hang fails
          timeout: 9000
        }
      );

      // The plugin colors its output whenever ansis detects color
      // support, which includes CI environments like GitHub Actions
      // even without a TTY, so compare against the plain text.
      const stderr = stripVTControlCharacters(result.stderr);

      expect(result.status, stderr).to.equal(127);
      expect(result.stdout).to.equal('');
      expect(stderr).to.contain(
        'workspac creat is not a cfsutil command.'
      );
      expect(stderr).to.contain(
        'Run cfsutil help for a list of available commands.'
      );
    });
  });
});
