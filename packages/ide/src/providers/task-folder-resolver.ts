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

import * as path from "path";
import type * as vscode from "vscode";

/**
 * Finds the workspace folder that owns a task, based on the task's cwd.
 * Matches on a path boundary and prefers the longest match, so a folder
 * "proj" doesn't claim tasks that belong to "proj-css".
 */
export function findOwningFolder(
  cwd: string | undefined,
  folders: readonly vscode.WorkspaceFolder[],
): vscode.WorkspaceFolder | undefined {
  if (!cwd) return undefined;
  return folders
    .filter(
      (wf) => cwd === wf.uri.fsPath || cwd.startsWith(wf.uri.fsPath + path.sep),
    )
    .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];
}
