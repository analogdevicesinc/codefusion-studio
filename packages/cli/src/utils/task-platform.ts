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

import type {Task} from 'cfs-types';

import {getCommandForPlatform, getPlatformOverride} from 'cfs-lib';

/**
 * Resolve a task's command for the current OS. The base `command` is used
 * when present; otherwise the command of the current OS's override
 * (`task.windows`/`task.osx`/`task.linux`) is used. The override is returned
 * too so callers can merge its options.
 * @param task - The task definition to resolve.
 * @returns The platform override for the current OS (if any) and the
 * resolved command.
 */
export function resolvePlatformCommand(task: Task.Definition): {
  override: Task.PlatformOverride | undefined;
  command: string | undefined;
} {
  return {
    override: getPlatformOverride(task),
    command: getCommandForPlatform(task)
  };
}
