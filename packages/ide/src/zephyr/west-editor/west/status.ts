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

import type { WestProjectStatus } from "../types";

/** What west and git report about one project. */
export type ProjectState = {
  active: boolean;
  cloned: boolean;
  head?: string;
  manifestRev?: string;
  /** The commit west.yml names; absent when it cannot be resolved offline, such as a branch. */
  manifestTarget?: string;
  /** HEAD is the tip of a local or remote-tracking branch named as west.yml's revision. */
  onManifestBranch?: boolean;
  /**
   * Nothing offline shows manifest-rev is west.yml's revision, which names no
   * commit offline: west did not record fetching it under that name.
   */
  revisionUnconfirmed?: boolean;
  modified: boolean;
  untracked: boolean;
};

/**
 * Picks the one badge a project shows. The first match wins:
 * disabled, not cloned, different revision, modified, untracked, in sync.
 */
export function classifyProjectStatus(state: ProjectState): WestProjectStatus {
  if (!state.active) return "disabled";

  if (!state.cloned) return "not-cloned";

  // No manifest-rev means west update never completed for the project, and
  // one not confirmed as west.yml's revision means it changed, or the last
  // west update of it failed.
  // On the branch west.yml names, the checkout matches wherever manifest-rev
  // was last left: west only learns the branch's tip by fetching it.
  if (
    !state.onManifestBranch &&
    (!state.manifestRev ||
      state.head !== state.manifestRev ||
      state.revisionUnconfirmed)
  ) {
    return "different-revision";
  }

  // west.yml changed since the last west update.
  if (state.manifestTarget && state.manifestTarget !== state.manifestRev) {
    return "different-revision";
  }

  if (state.modified) return "modified-files";

  if (state.untracked) return "untracked-files";

  return "in-sync";
}
