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
import { ManifestWriteQueue } from "../../zephyr/west-editor/write-queue";

/** A promise resolved from outside, like an access check still waiting. */
function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => (resolve = done));

  return { promise, resolve };
}

/** Whether `promise` rejects with "changed while saving". */
async function rejectsAsChanged(promise: Promise<unknown>): Promise<boolean> {
  try {
    await promise;

    return false;
  } catch (error) {
    return /changed while saving/.test((error as Error).message);
  }
}

describe("ManifestWriteQueue", () => {
  it("runs writes one at a time, in the order they arrived", async () => {
    const queue = new ManifestWriteQueue();
    const order: string[] = [];
    const access = deferred();

    const first = queue.enqueue(async () => {
      await access.promise;
      order.push("first");
    });
    const second = queue.enqueue(async () => {
      order.push("second");
    });

    access.resolve();
    await Promise.all([first, second]);

    expect(order).to.deep.equal(["first", "second"]);
  });

  it("drops every queued write that predates an edit made elsewhere", async () => {
    const queue = new ManifestWriteQueue();
    const access = deferred();
    const written: string[] = [];

    // Both arrive while the first still waits on its access check.
    const first = queue.enqueue(async (assertCurrent) => {
      await access.promise;
      assertCurrent();
      written.push("first");
    });
    const second = queue.enqueue(async (assertCurrent) => {
      assertCurrent();
      written.push("second");
    });

    queue.noteExternalEdit();
    access.resolve();

    expect(await rejectsAsChanged(first)).to.equal(true);
    expect(await rejectsAsChanged(second)).to.equal(true);
    expect(written).to.deep.equal([]);
  });

  it("applies a write that arrives after the edit made elsewhere", async () => {
    const queue = new ManifestWriteQueue();

    queue.noteExternalEdit();

    let written = false;

    await queue.enqueue(async (assertCurrent) => {
      assertCurrent();
      written = true;
    });

    expect(written).to.equal(true);
  });

  it("keeps running writes after one fails", async () => {
    const queue = new ManifestWriteQueue();
    const failed = queue.enqueue(async () => {
      throw new Error("Failed to apply changes to west.yml.");
    });
    const next = queue.enqueue(async () => "written");

    expect(await failed.catch((error: Error) => error.message)).to.equal(
      "Failed to apply changes to west.yml.",
    );
    expect(await next).to.equal("written");
  });
});
