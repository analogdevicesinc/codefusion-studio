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

/** The timer functions a {@link RefreshScheduler} uses; replaceable in tests. */
export type SchedulerClock = {
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};

export type RefreshSchedulerOptions<K> = {
  /** Refreshes the keys marked since the previous run. */
  run: (keys: Set<K>) => Promise<void>;
  /** Told about a run that failed; later runs still happen. */
  onError?: (error: unknown) => void;
  /** Quiet time after the last mark before a run starts. */
  delayMs?: number;
  /** Longest wait after the first pending mark, however busy it stays. */
  maxDelayMs?: number;
  clock?: SchedulerClock;
};

const SYSTEM_CLOCK: SchedulerClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/**
 * Groups bursts of marks into single runs: one run at a time, never
 * cancelled, and no mark lost. Marks made during a run start the next one.
 */
export class RefreshScheduler<K> {
  private pending = new Set<K>();
  /** Settle the marks in `pending` once the run that takes them ends. */
  private waiters: Array<() => void> = [];
  /** When the oldest pending mark was made, for the max wait. */
  private firstMarkAt: number | undefined;
  private timer: unknown;
  private running = false;
  private paused = false;
  private disposed = false;
  /** Set by an immediate mark: the next run skips the quiet time. */
  private immediate = false;
  private readonly clock: SchedulerClock;

  constructor(private readonly options: RefreshSchedulerOptions<K>) {
    this.clock = options.clock ?? SYSTEM_CLOCK;
  }

  /**
   * Adds `keys` to the next run, which starts once the marks settle.
   *
   * @param immediate Start the run without waiting, as for a first load.
   * @returns Settles once a run that started after this mark has ended,
   *   failed or not, or the scheduler is disposed. Never rejects.
   */
  mark(keys: Iterable<K>, { immediate = false } = {}): Promise<void> {
    if (this.disposed) return Promise.resolve();

    for (const key of keys) this.pending.add(key);

    if (this.pending.size === 0) return Promise.resolve();

    const done = new Promise<void>((resolve) => this.waiters.push(resolve));

    this.immediate ||= immediate;

    this.firstMarkAt ??= this.clock.now();
    this.schedule();

    return done;
  }

  /** Holds runs back; marks keep accumulating. */
  pause(): void {
    this.paused = true;
    this.cancelTimer();
  }

  /** Lets runs happen again, starting one if marks are pending. */
  resume(): void {
    this.paused = false;

    if (this.pending.size > 0) this.schedule();
  }

  /** Stops for good; pending marks are dropped. A run in progress finishes. */
  dispose(): void {
    this.disposed = true;
    this.pending.clear();
    this.cancelTimer();
    this.settle(this.waiters);
    this.waiters = [];
  }

  private schedule(): void {
    // A run in progress schedules the next one when it ends.
    if (this.paused || this.running || this.disposed) return;

    const { delayMs = 1_000, maxDelayMs = 5_000 } = this.options;
    const deadline = (this.firstMarkAt ?? this.clock.now()) + maxDelayMs;
    const wait = this.immediate
      ? 0
      : Math.max(0, Math.min(delayMs, deadline - this.clock.now()));

    this.cancelTimer();
    this.timer = this.clock.setTimeout(() => void this.flush(), wait);
  }

  private async flush(): Promise<void> {
    this.timer = undefined;

    const keys = this.pending;
    const waiters = this.waiters;

    this.pending = new Set();
    this.waiters = [];
    this.firstMarkAt = undefined;
    this.immediate = false;
    this.running = true;

    try {
      await this.options.run(keys);
    } catch (error) {
      this.options.onError?.(error);
    } finally {
      this.running = false;
      this.settle(waiters);
    }

    if (this.pending.size > 0) this.schedule();
  }

  private settle(waiters: Array<() => void>): void {
    for (const resolve of waiters) resolve();
  }

  private cancelTimer(): void {
    if (this.timer === undefined) return;

    this.clock.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
