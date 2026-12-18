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

/**
 * Applies the West Editor's writes one at a time, in the order they arrived,
 * and drops a write whose request predates an edit made elsewhere: its
 * manifest was built from text that no longer exists.
 */
export class ManifestWriteQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private externalEdits = 0;

  /** Records an edit this editor did not make, such as one in the text editor. */
  noteExternalEdit(): void {
    this.externalEdits++;
  }

  /**
   * Runs `write` after the writes queued before it.
   *
   * @param write Applies the edit. It calls `assertCurrent` right before
   *   writing, which throws when the document was edited elsewhere since this
   *   call.
   * @returns What `write` returns, or its rejection.
   */
  enqueue<T>(write: (assertCurrent: () => void) => Promise<T>): Promise<T> {
    // Counted when the request arrives, not when it runs: a write that waited
    // behind others must not adopt an edit made in the meantime.
    const seen = this.externalEdits;
    const assertCurrent = () => {
      if (this.externalEdits !== seen) {
        throw new Error("west.yml changed while saving.");
      }
    };
    const run = this.tail.then(() => write(assertCurrent));

    this.tail = run.catch(() => undefined);

    return run;
  }
}
