/**
 *
 * Copyright (c) 2026 Analog Devices, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

/** One named unit of the startup work that follows the Actions view population. */
export interface PostActionsStartupStep {
  /** Name used when reporting a failure of this step. */
  name: string;
  /** The work to run. It may be synchronous or return a promise. */
  run: () => unknown;
  /**
   * Starts the step without waiting for it, so the following steps are not
   * delayed. It is awaited before the next step flagged `awaitBackground`,
   * or at the end of the sequence.
   */
  background?: boolean;
  /** Waits for every started background step before running this step. */
  awaitBackground?: boolean;
}

/**
 * Runs the post-Actions startup steps in order, one after the other.
 *
 * Package manager calls take a lock, in the order they are made. Callers
 * should therefore list the work the user needs first and optional work, such
 * as the update check, last so it never queues ahead of it.
 *
 * A failing step (a synchronous throw or a rejection) is reported through
 * `onError` and never stops the steps after it.
 * @param steps - The steps to run, in order
 * @param onError - Reports a failed step by name
 * @returns A promise that resolves once all steps have run. It never rejects.
 */
export async function runPostActionsStartup(
  steps: PostActionsStartupStep[],
  onError: (step: string, error: unknown) => void,
): Promise<void> {
  const attempt = async (step: PostActionsStartupStep): Promise<void> => {
    try {
      await step.run();
    } catch (error) {
      onError(step.name, error);
    }
  };

  let pending: Array<Promise<void>> = [];
  const settleBackground = async (): Promise<void> => {
    const running = pending;
    pending = [];
    await Promise.all(running);
  };

  for (const step of steps) {
    if (step.awaitBackground) {
      await settleBackground();
    }

    if (step.background) {
      pending.push(attempt(step));
    } else {
      await attempt(step);
    }
  }

  await settleBackground();
}
