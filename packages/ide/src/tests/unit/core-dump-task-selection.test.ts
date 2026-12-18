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
import * as path from "path";
import * as vscode from "vscode";
import { selectTaskByName } from "../../debug-tools/core-dump-analysis/commands/task-selection";
import { findOwningFolder } from "../../providers/task-folder-resolver";

const TASK_NAME = "retrieve core dump (JLink)";
const ROOT = path.join(path.sep, "workspace");

function createFolder(name: string, index: number): vscode.WorkspaceFolder {
  return { uri: vscode.Uri.file(path.join(ROOT, name)), name, index };
}

function createTask(name: string, folder: vscode.WorkspaceFolder): vscode.Task {
  return new vscode.Task({ type: "shell" }, folder, name, "CFS");
}

describe("core dump retrieve task selection", () => {
  const css = createFolder("css", 0);
  const m33 = createFolder("m33", 1);

  it("returns the task scoped to the selected folder", () => {
    const cssTask = createTask(TASK_NAME, css);
    const m33Task = createTask(TASK_NAME, m33);

    expect(selectTaskByName([cssTask, m33Task], TASK_NAME, m33)).to.equal(
      m33Task,
    );
    expect(selectTaskByName([cssTask, m33Task], TASK_NAME, css)).to.equal(
      cssTask,
    );
  });

  it("does not fall back to another folder's task", () => {
    const cssTask = createTask(TASK_NAME, css);

    expect(selectTaskByName([cssTask], TASK_NAME, m33)).to.equal(undefined);
  });

  it("ignores tasks with a different name in the selected folder", () => {
    const other = createTask("build", m33);

    expect(selectTaskByName([other], TASK_NAME, m33)).to.equal(undefined);
  });

  it("returns the first task by name when no folder is given", () => {
    const cssTask = createTask(TASK_NAME, css);
    const m33Task = createTask(TASK_NAME, m33);

    expect(selectTaskByName([cssTask, m33Task], TASK_NAME)).to.equal(cssTask);
  });
});

describe("task owning folder resolution", () => {
  it("matches a cwd equal to the folder path", () => {
    const folders = [createFolder("css", 0), createFolder("m33", 1)];

    expect(findOwningFolder(path.join(ROOT, "m33"), folders)?.name).to.equal(
      "m33",
    );
  });

  it("does not match a folder whose name is only a prefix of the cwd", () => {
    const folders = [createFolder("proj", 0), createFolder("proj-css", 1)];

    expect(
      findOwningFolder(path.join(ROOT, "proj-css"), folders)?.name,
    ).to.equal("proj-css");
    expect(findOwningFolder(path.join(ROOT, "proj-other"), folders)).to.equal(
      undefined,
    );
  });

  it("prefers the most specific folder for nested paths", () => {
    const folders = [createFolder("proj", 0), createFolder("proj/css", 1)];

    expect(
      findOwningFolder(path.join(ROOT, "proj", "css", "src"), folders)?.name,
    ).to.equal("proj/css");
  });

  it("returns undefined when there is no cwd", () => {
    expect(findOwningFolder(undefined, [createFolder("css", 0)])).to.equal(
      undefined,
    );
  });
});
