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

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { SchedulerClock } from "../../zephyr/west-editor/west/refresh-scheduler";
import type {
  CommandEnvironment,
  CommandResult,
  RunOptions,
} from "../../zephyr/west-editor/west/runner";

/**
 * Creates `entries` under `root`, in the order given so a test can tell
 * sorting apart from the order the disk happens to return. An entry ending in
 * `/` is a directory, anything else an empty file.
 */
export async function createLayout(
  root: string,
  entries: string[],
): Promise<void> {
  for (const entry of entries) {
    const target = path.join(root, entry);

    if (entry.endsWith("/")) {
      await fs.mkdir(target, { recursive: true });
    } else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, "");
    }
  }
}

/** Creates an empty directory under the OS temp directory. */
export async function createTempDir(prefix: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

/** One command a {@link FakeRunner} received. */
export type RunCall = {
  command: string;
  args: string[];
  cwd: string;
  env?: CommandEnvironment;
  timeoutMs?: number;
};

/**
 * Stands in for `CommandRunner`: records each call and answers with
 * `respond`, which returns a result or throws as the real runner would.
 */
export class FakeRunner {
  readonly calls: RunCall[] = [];

  constructor(
    private readonly respond: (call: RunCall) => Partial<CommandResult>,
  ) {}

  async run(
    command: string,
    args: string[],
    { cwd, env, timeoutMs }: RunOptions,
  ): Promise<CommandResult> {
    const call: RunCall = {
      command,
      args,
      cwd,
      ...(env && { env }),
      ...(timeoutMs !== undefined && { timeoutMs }),
    };
    this.calls.push(call);

    return { stdout: "", stderr: "", exitCode: 0, ...this.respond(call) };
  }
}

/** A clock that only moves when told to. */
export class FakeClock implements SchedulerClock {
  private time = 0;
  private nextId = 0;
  private readonly timers = new Map<number, { at: number; run: () => void }>();

  now = () => this.time;

  setTimeout = (run: () => void, ms: number) => {
    const id = this.nextId++;
    this.timers.set(id, { at: this.time + ms, run });

    return id;
  };

  clearTimeout = (id: unknown) => {
    this.timers.delete(id as number);
  };

  /** Moves time forward by `ms`, firing due timers and settling their promises. */
  async advance(ms: number): Promise<void> {
    const end = this.time + ms;

    for (;;) {
      const due = [...this.timers.entries()]
        .filter(([, timer]) => timer.at <= end)
        .sort(([, a], [, b]) => a.at - b.at)[0];

      if (!due) break;

      this.timers.delete(due[0]);
      this.time = due[1].at;
      due[1].run();
      await settle();
    }

    this.time = end;
    await settle();
  }
}

/** Lets pending promise callbacks run. */
export const settle = () => new Promise((resolve) => setImmediate(resolve));
