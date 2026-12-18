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

import {Hook, toConfiguredId} from '@oclif/core';
import notFoundHook from '@oclif/plugin-not-found';

import type {CfsJsonError} from '../../utils/base-command.js';
import {isJsonRequestedInArgv} from '../../utils/json-argv.js';

/** Exit code used for unknown commands (matches the plugin). */
const COMMAND_NOT_FOUND_EXIT_CODE = 127;

/** Replaceable dependencies of the hook, for test stubbing. */
export type CommandNotFoundDeps = {
  /** Text-mode handler: suggests the closest command and prompts. */
  notFoundHook: Hook<'command_not_found'>;
};

export const commandNotFoundDeps: CommandNotFoundDeps = {
  // The plugin is typed against its own nested @oclif/core copy, so
  // the hook context types differ nominally (private class fields)
  // even though the runtime objects are identical.
  notFoundHook: notFoundHook as unknown as Hook<'command_not_found'>
};

/**
 * Handles unknown commands. In text mode it delegates to
 * `@oclif/plugin-not-found`, which suggests the closest command and
 * offers to run it. In JSON mode (`--format json`, `--json`) it prints
 * the standard error envelope instead, so machine consumers never see
 * a prompt.
 *
 * The plugin is a dependency but is intentionally not listed in
 * `oclif.plugins`: oclif runs all hooks for an event concurrently, so
 * the plugin's own hook would still prompt alongside this one.
 */
const hook: Hook<'command_not_found'> = async function (options) {
  if (!isJsonRequestedInArgv(options.argv ?? [])) {
    return commandNotFoundDeps.notFoundHook.call(this, options);
  }

  const command = toConfiguredId(options.id, options.config);
  const envelope: CfsJsonError = {
    ok: false,
    command,
    errors: [
      {
        code: 'COMMAND_NOT_FOUND',
        message: `Command "${command}" not found. Run ${options.config.bin} --help to see available commands.`
      }
    ]
  };

  this.log(JSON.stringify(envelope, null, 2));
  this.exit(COMMAND_NOT_FOUND_EXIT_CODE);
};

export default hook;
