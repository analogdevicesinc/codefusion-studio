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

import type * as vscode from "vscode";

/**
 * Picks a task by name from the given list. When a workspace folder is
 * provided (e.g. the core/project selected for core dump analysis), only a
 * task scoped to that folder is returned, so a task belonging to a different
 * core is never executed by mistake.
 */
export function selectTaskByName(
  tasks: readonly vscode.Task[],
  name: string,
  folder?: vscode.WorkspaceFolder,
): vscode.Task | undefined {
  if (!folder) return tasks.find((t) => t.name === name);
  const folderUri = folder.uri.toString();
  return tasks.find(
    (t) =>
      t.name === name &&
      (t.scope as vscode.WorkspaceFolder | undefined)?.uri?.toString() ===
        folderUri,
  );
}
