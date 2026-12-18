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

import { expect } from "chai";
import {
  runPostActionsStartup,
  type PostActionsStartupStep,
} from "../../utils/post-actions-startup";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Builds a step that logs `<name>:start` and `<name>:end` around a short delay. */
function timedStep(
  log: string[],
  name: string,
  extra: Partial<PostActionsStartupStep> = {},
): PostActionsStartupStep {
  return {
    name,
    run: async () => {
      log.push(`${name}:start`);
      await delay(5);
      log.push(`${name}:end`);
    },
    ...extra,
  };
}

/** Builds a step that waits for `gate` before logging its end. */
function gatedStep(
  log: string[],
  name: string,
  gate: Promise<void>,
  extra: Partial<PostActionsStartupStep> = {},
): PostActionsStartupStep {
  return {
    name,
    run: async () => {
      log.push(`${name}:start`);
      await gate;
      log.push(`${name}:end`);
    },
    ...extra,
  };
}

/** Asserts that `a` was logged before `b`. */
function expectBefore(log: string[], a: string, b: string): void {
  expect(log, `${a} should be logged`).to.include(a);
  expect(log, `${b} should be logged`).to.include(b);
  expect(
    log.indexOf(a),
    `${a} should come before ${b} in ${log.join(", ")}`,
  ).to.be.lessThan(log.indexOf(b));
}

/** Creates a promise together with the function that resolves it. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

describe("runPostActionsStartup", () => {
  it("runs steps one after the other, in list order", async () => {
    const log: string[] = [];

    await runPostActionsStartup(
      [timedStep(log, "a"), timedStep(log, "b"), timedStep(log, "c")],
      () => {},
    );

    expect(log).to.deep.equal([
      "a:start",
      "a:end",
      "b:start",
      "b:end",
      "c:start",
      "c:end",
    ]);
  });

  it("does nothing for an empty list", async () => {
    await runPostActionsStartup([], () => {
      throw new Error("unexpected error report");
    });
  });

  it("starts a background step without delaying the next step", async () => {
    const log: string[] = [];
    const cpp = gate();

    const sequence = runPostActionsStartup(
      [
        timedStep(log, "manifests"),
        gatedStep(log, "cpp", cpp.promise, { background: true }),
        { name: "ready", run: () => log.push("ready") },
      ],
      () => {},
    );

    await delay(30);
    expect(log).to.include("ready");
    expect(log).to.not.include("cpp:end");

    cpp.open();
    await sequence;
    expectBefore(log, "manifests:end", "cpp:start");
    expectBefore(log, "cpp:start", "ready");
    expectBefore(log, "ready", "cpp:end");
  });

  it("waits for background steps before a step that awaits them", async () => {
    const log: string[] = [];
    const cpp = gate();

    const sequence = runPostActionsStartup(
      [
        gatedStep(log, "cpp", cpp.promise, { background: true }),
        { name: "ready", run: () => log.push("ready") },
        timedStep(log, "updates", { awaitBackground: true }),
      ],
      () => {},
    );

    await delay(30);
    expect(log).to.not.include("updates:start");

    cpp.open();
    await sequence;
    expectBefore(log, "cpp:end", "updates:start");
    expectBefore(log, "ready", "updates:start");
  });

  it("settles remaining background steps before resolving", async () => {
    const log: string[] = [];

    await runPostActionsStartup(
      [timedStep(log, "bg", { background: true })],
      () => {},
    );

    expect(log).to.deep.equal(["bg:start", "bg:end"]);
  });

  it("keeps later steps behind a slow foreground step", async () => {
    const log: string[] = [];
    const manifests = gate();

    const sequence = runPostActionsStartup(
      [
        gatedStep(log, "manifests", manifests.promise),
        { name: "ready", run: () => log.push("ready") },
      ],
      () => {},
    );

    await delay(20);
    expect(log).to.deep.equal(["manifests:start"]);

    manifests.open();
    await sequence;
    expectBefore(log, "manifests:end", "ready");
  });

  it("reports a rejected step by name and carries on", async () => {
    const log: string[] = [];
    const errors: Array<[string, unknown]> = [];
    const boom = new Error("install failed");

    await runPostActionsStartup(
      [
        {
          name: "manifests",
          run: async () => {
            throw boom;
          },
        },
        { name: "ready", run: () => log.push("ready") },
      ],
      (step, error) => errors.push([step, error]),
    );

    expect(errors).to.deep.equal([["manifests", boom]]);
    expect(log).to.deep.equal(["ready"]);
  });

  it("reports synchronous throws and failing background steps without rejecting", async () => {
    const errors: string[] = [];
    const log: string[] = [];

    await runPostActionsStartup(
      [
        {
          name: "sync",
          run: () => {
            throw new Error("boom");
          },
        },
        {
          name: "bg",
          run: async () => {
            throw new Error("bad json");
          },
          background: true,
        },
        timedStep(log, "updates", { awaitBackground: true }),
      ],
      (step) => errors.push(step),
    );

    expect(errors).to.deep.equal(["sync", "bg"]);
    expect(log).to.deep.equal(["updates:start", "updates:end"]);
  });
});
