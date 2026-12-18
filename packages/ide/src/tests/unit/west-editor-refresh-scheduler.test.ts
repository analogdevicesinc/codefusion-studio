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

import { expect } from "chai";
import { RefreshScheduler } from "../../zephyr/west-editor/west/refresh-scheduler";
import { FakeClock, settle } from "./west-editor-test-utils";

/** A scheduler on a fake clock, recording each run's keys. */
function scheduler(
  run: (keys: Set<string>) => Promise<void> = async () => undefined,
) {
  const clock = new FakeClock();
  const runs: string[][] = [];
  const errors: unknown[] = [];
  const target = new RefreshScheduler<string>({
    run: async (keys) => {
      runs.push([...keys]);
      await run(keys);
    },
    onError: (error) => errors.push(error),
    clock,
  });

  return { clock, runs, errors, target };
}

describe("RefreshScheduler", () => {
  it("runs once the marks have been quiet for a second", async () => {
    const { clock, runs, target } = scheduler();

    target.mark(["a"]);
    await clock.advance(600);
    target.mark(["b", "a"]);
    await clock.advance(600);

    expect(runs).to.deep.equal([]);

    await clock.advance(400);

    expect(runs).to.deep.equal([["a", "b"]]);
  });

  it("runs an immediate mark without waiting", async () => {
    const { clock, runs, target } = scheduler();

    target.mark(["a"]);
    target.mark(["b"], { immediate: true });
    await clock.advance(0);

    expect(runs).to.deep.equal([["a", "b"]]);
  });

  it("runs within five seconds however busy the marks stay", async () => {
    const { clock, runs, target } = scheduler();

    for (let elapsed = 0; elapsed < 5_000; elapsed += 500) {
      target.mark([`k${elapsed}`]);
      await clock.advance(500);
    }

    expect(runs).to.have.length(1);
    expect(runs[0]).to.have.length(10);
  });

  it("never overlaps runs, and runs marks made during one next", async () => {
    let finish = () => {};
    let active = 0;
    let peak = 0;
    const { clock, runs, target } = scheduler(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise<void>((resolve) => (finish = resolve));
      active--;
    });

    target.mark(["a"]);
    await clock.advance(1_000);
    target.mark(["b"]);
    await clock.advance(10_000);

    expect(runs).to.deep.equal([["a"]]);

    finish();
    await settle();
    // "b" waited past the max wait during the first run, so it starts at once.
    await clock.advance(0);

    expect(runs).to.deep.equal([["a"], ["b"]]);

    finish();
    await settle();
    expect(peak).to.equal(1);
  });

  it("keeps working after a run fails", async () => {
    let fail = true;
    const { clock, runs, errors, target } = scheduler(async () => {
      if (fail) throw new Error("git failed");
    });

    target.mark(["a"]);
    await clock.advance(1_000);
    fail = false;
    target.mark(["b"]);
    await clock.advance(1_000);

    expect(runs).to.deep.equal([["a"], ["b"]]);
    expect(errors).to.have.length(1);
  });

  it("holds marks while paused and runs them on resume", async () => {
    const { clock, runs, target } = scheduler();

    target.pause();
    target.mark(["a"]);
    await clock.advance(60_000);

    expect(runs).to.deep.equal([]);

    target.resume();
    await clock.advance(0);

    // Waited past the max wait already, so the run starts at once.
    expect(runs).to.deep.equal([["a"]]);
  });

  it("does not run on resume with nothing marked", async () => {
    const { clock, runs, target } = scheduler();

    target.pause();
    target.resume();
    await clock.advance(10_000);

    expect(runs).to.deep.equal([]);
  });

  it("drops pending marks and ignores new ones once disposed", async () => {
    const { clock, runs, target } = scheduler();

    target.mark(["a"]);
    target.dispose();
    target.mark(["b"]);
    await clock.advance(10_000);

    expect(runs).to.deep.equal([]);
  });
});

describe("RefreshScheduler.mark, awaited", () => {
  /** Whether `promise` has settled, read after the microtasks ran. */
  function tracked(promise: Promise<void>) {
    const state = { done: false };

    void promise.then(() => (state.done = true));

    return state;
  }

  it("settles once the run that takes its keys has ended", async () => {
    let finish = () => {};
    const { clock, target } = scheduler(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );

    const mark = tracked(target.mark(["a"], { immediate: true }));
    await clock.advance(0);

    expect(mark.done).to.equal(false);

    finish();
    await clock.advance(0);

    expect(mark.done).to.equal(true);
  });

  it("waits for the next run when marked during one", async () => {
    let finish = () => {};
    const { clock, runs, target } = scheduler(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );

    void target.mark(["a"], { immediate: true });
    await clock.advance(0);
    const late = tracked(target.mark(["b"], { immediate: true }));

    finish();
    await settle();
    // The next run is scheduled once the first ends.
    await clock.advance(0);

    // The run that was going read nothing marked after it started.
    expect(late.done).to.equal(false);
    expect(runs).to.deep.equal([["a"], ["b"]]);

    finish();
    await clock.advance(0);

    expect(late.done).to.equal(true);
  });

  it("settles when the run fails, which still goes to onError", async () => {
    const { clock, errors, target } = scheduler(async () => {
      throw new Error("boom");
    });

    const mark = tracked(target.mark(["a"], { immediate: true }));
    await clock.advance(0);

    expect(mark.done).to.equal(true);
    expect(errors).to.have.length(1);
  });

  it("waits while paused, then settles after the run on resume", async () => {
    const { clock, target } = scheduler();

    target.pause();
    const mark = tracked(target.mark(["a"], { immediate: true }));
    await clock.advance(10_000);

    expect(mark.done).to.equal(false);

    target.resume();
    await clock.advance(0);

    expect(mark.done).to.equal(true);
  });

  it("settles on dispose, and at once once disposed", async () => {
    const { clock, runs, target } = scheduler();

    const pending = tracked(target.mark(["a"]));
    target.dispose();
    await clock.advance(0);

    expect(pending.done).to.equal(true);
    expect(runs).to.deep.equal([]);

    const late = tracked(target.mark(["b"]));
    await clock.advance(0);

    expect(late.done).to.equal(true);
  });
});
