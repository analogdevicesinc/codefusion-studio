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
import * as vscode from "vscode";
import { EXECUTE_GDB_SCRIPT_COMMAND_ID } from "../../commands/constants";
import { SessionArchitectureStore } from "../../debug-tools/gdb-toolbox/core/session-architecture-store";
import type { ScriptManager } from "../../debug-tools/gdb-toolbox/scripts/script-manager";
import type { GdbToolboxScript } from "../../debug-tools/gdb-toolbox/types/types";
import { GdbToolboxPanel } from "../../debug-tools/gdb-toolbox/ui/gdb-toolbox-panel";
import type {
  CfsDebugManager,
  CfsDebugSession,
} from "../../debug-tools/debug-manager";

type PanelScript = GdbToolboxScript & { filePath: string };

/** `show architecture` output returned by GDB for each core under test. */
const SHOW_ARCHITECTURE: Record<string, string> = {
  css: 'The target architecture is set to "arm".',
  dss: "The target architecture is set to auto (currently sharc-fx).",
};

const SCRIPTS: PanelScript[] = [
  {
    name: "generic",
    description: "generic",
    commands: [],
    filePath: "/scripts/generic.json",
  },
  {
    name: "arm-only",
    description: "arm-only",
    commands: [],
    arch: "arm",
    filePath: "/scripts/arm-only.json",
  },
];

/**
 * Replaces an own property for the duration of a test and returns a function
 * that restores the original descriptor.
 */
function overrideProperty(
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor,
): () => void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  return () => {
    if (original) {
      Object.defineProperty(target, key, original);
    } else {
      delete (target as Record<PropertyKey, unknown>)[key];
    }
  };
}

/** Creates a minimal VS Code debug session for one core. */
function createDebugSession(id: string): vscode.DebugSession {
  return {
    id,
    name: id.toUpperCase(),
    type: "cfs-test",
    workspaceFolder: undefined,
    configuration: { type: "cfs-test", name: id, request: "launch" },
  } as unknown as vscode.DebugSession;
}

/**
 * Fake CFS debug session exposing the events the panel subscribes to and
 * answering `show architecture` for its core.
 */
function createCfsSession(vscodeSession: vscode.DebugSession) {
  const onHalt = new vscode.EventEmitter<void>();
  const onContinue = new vscode.EventEmitter<void>();
  const onStop = new vscode.EventEmitter<void>();
  const cfsSession = {
    vscodeSession,
    onHalt: onHalt.event,
    onContinue: onContinue.event,
    onStop: onStop.event,
    evaluateGdbCommand: async (command: string) =>
      command === "show architecture"
        ? SHOW_ARCHITECTURE[vscodeSession.id]
        : "",
  } as unknown as CfsDebugSession;
  return { cfsSession, onHalt, onContinue, onStop };
}

/** Resolves on the panel's next tree refresh. */
function nextRefresh(panel: GdbToolboxPanel): Promise<void> {
  return new Promise((resolve) => {
    const disposable = panel.onDidChangeTreeData(() => {
      disposable.dispose();
      resolve();
    });
  });
}

/** Returns the script items rendered at the panel root. */
async function getScriptItems(
  panel: GdbToolboxPanel,
): Promise<vscode.TreeItem[]> {
  const items = await panel.getChildren();
  return items.filter((item) => item.contextValue === "gdbScript");
}

describe("GdbToolboxPanel multi-session selection", () => {
  let activeSession: vscode.DebugSession | undefined;
  let panel: GdbToolboxPanel;
  let onDidStartDebugSession: vscode.EventEmitter<vscode.DebugSession>;
  let onDidChangeActiveDebugSession: vscode.EventEmitter<
    vscode.DebugSession | undefined
  >;
  let onDidChangeActiveStackItem: vscode.EventEmitter<unknown>;
  let onStartCfsSession: vscode.EventEmitter<CfsDebugSession>;
  let disposables: vscode.Disposable[];
  let restores: Array<() => void>;

  /** Starts a core's session the way VS Code and the debug manager report it. */
  async function startAndHalt(session: vscode.DebugSession): Promise<void> {
    const cfs = createCfsSession(session);
    disposables.push(cfs.onHalt, cfs.onContinue, cfs.onStop);
    onDidStartDebugSession.fire(session);
    onStartCfsSession.fire(cfs.cfsSession);
    const refreshed = nextRefresh(panel);
    cfs.onHalt.fire();
    await refreshed;
  }

  /** Mimics selecting a thread of another core in the Call Stack view. */
  async function selectCore(session: vscode.DebugSession): Promise<void> {
    const refreshed = nextRefresh(panel);
    activeSession = session;
    onDidChangeActiveDebugSession.fire(session);
    onDidChangeActiveStackItem.fire(undefined);
    await refreshed;
  }

  /** Asserts the visible scripts and the session bound to each script command. */
  async function expectScriptsFor(
    session: vscode.DebugSession,
    expectedNames: string[],
  ): Promise<void> {
    const items = await getScriptItems(panel);
    expect(items.map((item) => item.label)).to.deep.equal(expectedNames);
    for (const item of items) {
      expect(item.command?.command).to.equal(EXECUTE_GDB_SCRIPT_COMMAND_ID);
      const [script, commandSession] = item.command?.arguments ?? [];
      expect((script as PanelScript).name).to.equal(item.label);
      expect(commandSession).to.equal(session);
    }
  }

  beforeEach(() => {
    activeSession = undefined;
    onDidStartDebugSession = new vscode.EventEmitter();
    onDidChangeActiveDebugSession = new vscode.EventEmitter();
    onDidChangeActiveStackItem = new vscode.EventEmitter();
    onStartCfsSession = new vscode.EventEmitter();
    const onDidTerminateDebugSession =
      new vscode.EventEmitter<vscode.DebugSession>();
    const onScriptsChanged = new vscode.EventEmitter<void>();
    disposables = [
      onDidStartDebugSession,
      onDidChangeActiveDebugSession,
      onDidChangeActiveStackItem,
      onDidTerminateDebugSession,
      onStartCfsSession,
      onScriptsChanged,
    ];

    restores = [
      overrideProperty(vscode.debug, "activeDebugSession", {
        get: () => activeSession,
      }),
      overrideProperty(vscode.debug, "onDidStartDebugSession", {
        value: onDidStartDebugSession.event,
      }),
      overrideProperty(vscode.debug, "onDidChangeActiveDebugSession", {
        value: onDidChangeActiveDebugSession.event,
      }),
      overrideProperty(vscode.debug, "onDidChangeActiveStackItem", {
        value: onDidChangeActiveStackItem.event,
      }),
      overrideProperty(vscode.debug, "onDidTerminateDebugSession", {
        value: onDidTerminateDebugSession.event,
      }),
    ];

    const scriptManager = {
      onScriptsChanged: onScriptsChanged.event,
      getAllScripts: () => SCRIPTS,
    } as unknown as ScriptManager;
    const debugManager = {
      onStartSession: onStartCfsSession.event,
    } as unknown as CfsDebugManager;

    panel = new GdbToolboxPanel(
      scriptManager,
      debugManager,
      new SessionArchitectureStore(),
    );
  });

  afterEach(() => {
    restores.reverse().forEach((restore) => restore());
    disposables.forEach((disposable) => disposable.dispose());
  });

  it("keeps showing the selected CSS core's scripts when DSS starts", async () => {
    const css = createDebugSession("css");
    const dss = createDebugSession("dss");

    activeSession = css;
    await startAndHalt(css);
    await expectScriptsFor(css, ["arm-only", "generic"]);

    // DSS starts and halts while CSS remains selected in the Call Stack.
    await startAndHalt(dss);
    await expectScriptsFor(css, ["arm-only", "generic"]);
  });

  it("follows the selected core when switching between CSS and DSS", async () => {
    const css = createDebugSession("css");
    const dss = createDebugSession("dss");

    activeSession = css;
    await startAndHalt(css);
    await startAndHalt(dss);

    await selectCore(dss);
    await expectScriptsFor(dss, ["generic"]);

    await selectCore(css);
    await expectScriptsFor(css, ["arm-only", "generic"]);
  });
});
