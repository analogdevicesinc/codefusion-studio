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
import * as vscode from "vscode";
import {
  CtiConfigTreeProvider,
  CtiConfigItem,
  CtiConnectionItem,
  CtiTriggerItem,
  SerializedConnection,
} from "./tree-provider";
import { TraceManager, CtiNoCapacityError } from "../trace/trace-manager";
import { Mutex } from "../../utils/mutex";
import { v0_1, type CtiConfigFile } from "./cti-config-schema";
import { CfsSchemaValidator } from "cfs-lib";
import type { CtiTriggerPair } from "../trace/trace-types";
import { logger } from "../../utils/logger";

/**
 * Manages the CTI Configuration view and commands.
 */
export class CfsCtiConfigView {
  private static nInstances: number = 0;
  private treeProvider: CtiConfigTreeProvider;
  private disposables: vscode.Disposable[] = [];
  private static readonly STORAGE_KEY = "cfs.cti.connections";
  private traceManager: TraceManager;
  private ctiMutex: Mutex = new Mutex();
  /** Whether device connections have been reconciled for the current session. */
  private reconciled = false;
  /** Incremented each time a new session starts, so stale onHalt() invocations can detect session changes. */
  private reconcileGeneration = 0;

  private readonly schemaValidator =
    new CfsSchemaValidator<v0_1.CtiConfigFile>().addSchema(
      v0_1.ctiConfigSchema,
      "0.1",
    );

  /**
   * Creates the CTI Configuration view, restoring persisted connections, registering
   * the tree view and all commands, and wiring into the debug session lifecycle via
   * the {@link TraceManager} aggregated state.
   * @param context The VS Code extension context used for workspace state and icon resolution.
   * @param traceManager The trace manager used to issue CTI connect/disconnect calls and
   *   to receive aggregated session-state events.
   */
  constructor(context: vscode.ExtensionContext, traceManager: TraceManager) {
    this.traceManager = traceManager;
    // Detect multiple instances without falling into singleton trap
    // (i.e. forcing dependency injection if actually needed)
    CfsCtiConfigView.nInstances++;
    if (CfsCtiConfigView.nInstances > 1) {
      throw new Error("Only one instance of CfsCtiConfigView is allowed.");
    }

    // Create the provider first so that extensionContext is initialised before
    // any CtiConnectionItem or CtiTriggerItem can call toTreeItem().
    this.treeProvider = new CtiConfigTreeProvider(context, []);
    this.disposables.push(this.treeProvider);

    // Restore connections saved from the previous session.
    const serialized = context.workspaceState.get<SerializedConnection[]>(
      CfsCtiConfigView.STORAGE_KEY,
      [],
    );
    this.treeProvider.addConnections(
      serialized.map(CtiConnectionItem.fromSerialized),
    );

    // Persist changes into workspace state.
    this.disposables.push(
      this.treeProvider.onDidChangeTreeData(() => {
        const connections = this.treeProvider
          .getConnections()
          .map((connection) => connection.serialize());
        void context.workspaceState.update(
          CfsCtiConfigView.STORAGE_KEY,
          connections,
        );
      }),
    );

    // Register tree view
    const treeView = vscode.window.createTreeView("cfs.ctiConfig", {
      treeDataProvider: this.treeProvider,
      showCollapseAll: true,
    });
    this.disposables.push(treeView);

    this.disposables.push(
      treeView.onDidChangeCheckboxState(async (event) => {
        if (this.blockIfRunning()) {
          this.treeProvider.refresh();
          return;
        }
        for (const [item, state] of event.items) {
          if (!(item instanceof CtiConnectionItem)) {
            continue;
          }

          const enabled = state === vscode.TreeItemCheckboxState.Checked;
          this.treeProvider.setConnectionEnabled(item, enabled);
        }
        if (this.traceManager.traceState !== "no-session") {
          await this.applyConnections();
        }
      }),
    );

    // Register commands
    this.registerCommands();

    this.disposables.push(
      traceManager.onTraceEvent({
        onTraceStateChange: (state) => {
          switch (state) {
            case "halted":
              if (this.traceManager.haltReason === "entry" && this.reconciled) {
                this.reconciled = false;
                this.reconcileGeneration++;
              }
              void this.onHalt();
              break;
            case "no-session":
              void this.ctiMutex.withLock(() =>
                this.setAllConnectionsOffline(),
              );
              this.reconciled = false;
              this.reconcileGeneration++;
              break;
          }
        },
      }),
    );
  }

  /**
   * Called on every halt via `onTraceStateChange`.  On the first halt of a new
   * session, transitions connections to Pending, reconciles device connections
   * against the UI state, and then applies all pending connections.  Subsequent
   * halts skip reconciliation.
   *
   * If reconciliation is interrupted by a new halt arriving mid-dialog (the
   * halt token changes), the loop retries immediately — no manual break is
   * needed to recover.  A hardware failure during the same halt is not retried
   * immediately; it is deferred until the next halt to avoid flooding the debug
   * adapter and repeatedly reopening the picker.
   */
  private async onHalt(): Promise<void> {
    // Capture the session generation synchronously so that after any await we
    // can detect whether a no-session event has started a newer invocation.
    // An older invocation must never reset or duplicate a newer one's work.
    const generation = this.reconcileGeneration;
    if (!this.reconciled) {
      // First halt of a new session: hardware is reachable but connections have
      // not been applied yet — mark them Pending so the UI reflects that.
      this.setAllConnectionsPending();
    }
    // On entry halt, JLink's DAP is not yet settled — sending monitor ReadMemAP
    // during this window causes a "target is running" error that Cortex-Debug
    // surfaces as a notification before our code even sees the exception.
    // Defer all hardware operations to the first user-triggered halt
    // (breakpoint, step, pause), where both reads and writes are safe.
    // reconciled stays false so that halt triggers the full reconciliation.
    if (this.traceManager.haltReason === "entry") {
      return;
    }
    while (!this.reconciled) {
      // Capture the halt identity before the first await so we can distinguish
      // a new halt (token changed → retry) from a hardware failure on the same
      // halt (token unchanged → defer until next halt).
      const haltToken = this.traceManager.currentHaltToken;
      // Set synchronously before the first await so that any concurrent onHalt
      // invocation that fires while the dialog is open sees reconciled === true
      // and skips straight to applyConnections, preventing a second dialog.
      this.reconciled = true;
      if (await this.reconcileDeviceConnections()) {
        break;
      }
      // If the session changed while we were awaiting, a newer onHalt() invocation
      // has already taken ownership. Retire silently without touching reconciled.
      if (this.reconcileGeneration !== generation) {
        return;
      }
      this.reconciled = false;
      // Retry only when the halt token changed — a new halt arrived while the
      // dialog was open and the hardware failure belongs to the previous halt.
      // An unchanged token means the same halt is still active but hardware
      // operations failed; defer until the next halt.
      if (
        this.traceManager.traceState !== "halted" ||
        this.traceManager.currentHaltToken === haltToken
      ) {
        return;
      }
    }
    await this.applyConnections();
  }

  /**
   * Reads the current hardware CTI trigger mappings, finds connections that are active
   * on the device but absent from the UI, and prompts the user to keep or discard each
   * one. Kept connections are added to the tree as Active; discarded ones are
   * disconnected from the device immediately.
   *
   * A device connection is considered different from a UI connection if the resulting set
   * of input or output triggers does not exactly match any existing UI connection.
   */
  private async reconcileDeviceConnections(): Promise<boolean> {
    type ReconcileItem = {
      label: string;
      description: string;
      detail: string | undefined;
      picked: boolean;
      conn: CtiTriggerPair;
      supersedes: CtiConnectionItem[];
    };

    // Capture halt identity synchronously before the first await so that a
    // resume+halt during the hardware read cannot replace currentHaltToken and
    // cause Phase 3 to accept choices built from a stale read.
    const haltToken = this.traceManager.currentHaltToken;

    // Read hardware state and compute items under the lock so no other hardware
    // operation interleaves between the hardware read and building the dialog list.
    // deviceConnections is hoisted so Phase 3 can check whether a superseded UI
    // item has a separate exact hardware channel that must also be disconnected.
    let items: ReconcileItem[] | undefined;
    let hardwareReadSucceeded = false;
    let deviceConnections: CtiTriggerPair[] = [];
    await this.ctiMutex.withLock(async () => {
      try {
        deviceConnections = await this.traceManager.ctiReadActiveConnections();
      } catch (err) {
        logger.warn(
          `CTI hardware read failed during reconciliation: ${(err as Error).message}`,
        );
        return;
      }
      // Validate that the session is still active at the same halt after the async read.
      if (
        this.traceManager.traceState === "no-session" ||
        this.traceManager.traceState === "running" ||
        this.traceManager.currentHaltToken !== haltToken
      ) {
        return;
      }
      hardwareReadSucceeded = true;

      if (deviceConnections.length === 0) {
        return;
      }

      const uiConnections = this.treeProvider.getConnections();

      // Classify each device connection into one of three buckets:
      // - Matches an enabled UI connection  → already reconciled, skip.
      // - Matches a disabled UI connection  → disconnect silently so the device
      //   honours the disabled UI state instead of staying connected.
      // - No UI match at all               → offer in the QuickPick dialog.
      const disabledMatches: CtiTriggerPair[] = [];
      const unknownConnections = deviceConnections.filter(
        ({ inputTriggers, outputTriggers }) => {
          const candidate = new CtiConnectionItem(
            inputTriggers,
            outputTriggers,
          );
          const match = uiConnections.find((uiConn) =>
            uiConn.equals(candidate),
          );
          if (!match) return true;
          if (!match.isEnabled) {
            disabledMatches.push({ inputTriggers, outputTriggers });
          } else {
            match.setState("Active");
          }
          return false;
        },
      );

      let anyDisabledDisconnectFailed = false;
      for (const { inputTriggers, outputTriggers } of disabledMatches) {
        try {
          await this.traceManager.ctiDisconnect(inputTriggers, outputTriggers);
          // Remove from the snapshot so Phase 3's hasExactChannel check does not
          // find a stale entry and attempt a redundant disconnect.
          const idx = deviceConnections.findIndex((dc) => {
            const candidate = new CtiConnectionItem(
              dc.inputTriggers,
              dc.outputTriggers,
            );
            return candidate.equals(
              new CtiConnectionItem(inputTriggers, outputTriggers),
            );
          });
          if (idx !== -1) deviceConnections.splice(idx, 1);
        } catch {
          anyDisabledDisconnectFailed = true;
        }
      }
      if (anyDisabledDisconnectFailed) {
        // Signal failure so reconcileDeviceConnections returns false, which
        // keeps `reconciled` false and allows the next halt to retry.
        // Without this, the UI stays Offline while the hardware route remains
        // active and is never retried within this session.
        hardwareReadSucceeded = false;
        void vscode.window.showErrorMessage(
          vscode.l10n.t(
            "CTI: failed to clear one or more disabled connections from hardware; will retry on next halt.",
          ),
        );
        return;
      }

      if (unknownConnections.length === 0) {
        return;
      }

      // For each unknown device connection, also find UI connections whose trigger
      // sets are subsets of it (UI ⊆ device). If the user keeps the device
      // connection, those narrower UI entries are removed to prevent applyConnections
      // from re-applying them on a conflicting channel.
      // The reverse (device ⊆ UI) is intentionally not handled here: the device
      // connection and the wider UI entry target different channel configurations,
      // so they must be kept distinct to avoid masking a connection the user
      // explicitly configured.
      items = unknownConnections.map(({ inputTriggers, outputTriggers }) => {
        const supersedes = uiConnections.filter(
          (uiConn) =>
            uiConn.inputTriggers.every((t) => inputTriggers.includes(t.name)) &&
            uiConn.outputTriggers.every((t) => outputTriggers.includes(t.name)),
        );

        const replacesDetail =
          supersedes.length > 0
            ? vscode.l10n.t(
                "Replaces: {0}",
                supersedes
                  .map((c) =>
                    CfsCtiConfigView.formatCtiLabel(
                      c.inputTriggers.map((t) => t.name),
                      c.outputTriggers.map((t) => t.name),
                    ),
                  )
                  .join("; "),
              )
            : undefined;

        return {
          label: inputTriggers.join(", "),
          description: vscode.l10n.t("→ {0}", outputTriggers.join(", ")),
          detail: replacesDetail,
          picked: true,
          conn: { inputTriggers, outputTriggers },
          supersedes,
        };
      });
    });

    if (!hardwareReadSucceeded) {
      return false;
    }
    if (!items) {
      return true;
    }

    // Show the dialog outside the lock — showQuickPick is unbounded and holding
    // the mutex would block applyConnections and any other hardware operations
    // until the user responds.
    if (
      this.traceManager.traceState === "no-session" ||
      this.traceManager.traceState === "running" ||
      this.traceManager.currentHaltToken !== haltToken
    ) {
      return false;
    }

    // Cancel the dialog automatically if a new session starts or the halt ends
    // while it is open — the user's choices would be based on stale hardware
    // state and phase 3 would reject them anyway.  Dismissing early lets the
    // user know the dialog is no longer relevant and avoids a silent no-op.
    let cancelledByStateChange = false;
    const cancelSource = new vscode.CancellationTokenSource();
    const stateWatcher = this.traceManager.onTraceEvent({
      onTraceStateChange: () => {
        if (this.traceManager.currentHaltToken !== haltToken) {
          cancelledByStateChange = true;
          cancelSource.cancel();
        }
      },
    });
    const selected = await vscode.window.showQuickPick(
      items,
      {
        canPickMany: true,
        ignoreFocusOut: true,
        title: vscode.l10n.t("CTI connections found on device"),
        placeHolder: vscode.l10n.t(
          "Select connections to keep — dismiss to be asked for confirmation",
        ),
      },
      cancelSource.token,
    );
    stateWatcher.dispose();
    cancelSource.dispose();

    if (cancelledByStateChange) {
      return false;
    }

    if (selected === undefined) {
      // undefined can mean Escape OR another quick-input UI replacing this one
      // (e.g. Command Palette).  Require explicit confirmation before discarding
      // so an accidental UI replacement does not silently remove hardware routes.
      const confirmed = await vscode.window.showWarningMessage(
        vscode.l10n.t("Discard all CTI connections found on device?"),
        { modal: true },
        vscode.l10n.t("Discard"),
      );
      if (confirmed === undefined) {
        // User cancelled the confirmation — allow a later retry.
        return false;
      }

      // User confirmed — discard all shown hardware connections.
      const capturedItemsForDiscard = items;
      let sessionInvalid = false;
      let allDiscarded = true;
      await this.ctiMutex.withLock(async () => {
        if (
          this.traceManager.traceState === "no-session" ||
          this.traceManager.traceState === "running" ||
          this.traceManager.currentHaltToken !== haltToken
        ) {
          sessionInvalid = true;
          return;
        }
        for (const { conn } of capturedItemsForDiscard) {
          try {
            await this.traceManager.ctiDisconnect(
              conn.inputTriggers,
              conn.outputTriggers,
            );
          } catch {
            allDiscarded = false;
          }
        }
        this.treeProvider.refresh();
      });
      if (sessionInvalid) {
        return false;
      }
      if (!allDiscarded) {
        void vscode.window.showErrorMessage(
          vscode.l10n.t(
            "CTI: failed to discard one or more connections from hardware; will retry on next halt.",
          ),
        );
      }
      return allDiscarded;
    }

    // Apply choices under the lock: UI updates and hardware disconnects must not
    // interleave with applyConnections or other halt handlers.
    // Guard against the session having stopped while the dialog was open — onStop
    // would have already marked everything Offline and removed the session.
    // Also guard against a resume+halt cycle: lastStopInfo is a fresh object on
    // every halt, so a reference change means the choices are based on stale
    // hardware state and must be discarded.
    let committed = false;
    const capturedItems = items;
    await this.ctiMutex.withLock(async () => {
      if (
        this.traceManager.traceState === "no-session" ||
        this.traceManager.traceState === "running" ||
        this.traceManager.currentHaltToken !== haltToken
      ) {
        return;
      }
      const selectedSet = new Set(selected);
      let anyDiscardFailed = false;
      for (const item of capturedItems) {
        if (selectedSet.has(item)) {
          // Track superseded rows whose hardware was cleared so we can mark
          // them for reapplication if a later disconnect in the same item fails
          // and we have to keep them in the tree.
          const hardwareCleared: CtiConnectionItem[] = [];
          const toRemove: CtiConnectionItem[] = [];
          let anySupersededDisconnectFailed = false;
          for (const superseded of item.supersedes) {
            // If the superseded UI entry also maps to its own exact hardware
            // channel (distinct from the wider channel being kept), disconnect
            // it first. When no exact channel exists the entry was only a
            // conceptual subset with no independent hardware mapping — safe to
            // remove. When disconnection fails the hardware route remains active,
            // so keep the UI item and abort this replacement so the next halt
            // can retry.
            const hasExactChannel = deviceConnections.some((dc) => {
              const candidate = new CtiConnectionItem(
                dc.inputTriggers,
                dc.outputTriggers,
              );
              return superseded.equals(candidate);
            });
            if (hasExactChannel) {
              try {
                await this.traceManager.ctiDisconnect(
                  superseded.inputTriggers.map((t) => t.name),
                  superseded.outputTriggers.map((t) => t.name),
                );
                // Remove from the snapshot so a later item superseding the same
                // UI group does not find a stale entry and attempt a second disconnect.
                const idx = deviceConnections.findIndex((dc) => {
                  const candidate = new CtiConnectionItem(
                    dc.inputTriggers,
                    dc.outputTriggers,
                  );
                  return superseded.equals(candidate);
                });
                if (idx !== -1) deviceConnections.splice(idx, 1);
                hardwareCleared.push(superseded);
              } catch {
                anySupersededDisconnectFailed = true;
                break;
              }
            }
            toRemove.push(superseded);
          }
          if (anySupersededDisconnectFailed) {
            // Some hardware was already cleared for this item's superseded rows.
            // Mark those rows Offline so applyConnections re-applies them on the
            // next halt — their hardware was removed but the UI rows are kept.
            for (const cleared of hardwareCleared) {
              cleared.setState("Offline");
            }
            anyDiscardFailed = true;
            continue;
          }
          for (const superseded of toRemove) {
            this.treeProvider.removeItem(superseded);
          }
          const connection = this.treeProvider.addConnection(
            item.conn.inputTriggers,
            item.conn.outputTriggers,
          );
          connection.setState("Active");
        } else {
          try {
            await this.traceManager.ctiDisconnect(
              item.conn.inputTriggers,
              item.conn.outputTriggers,
            );
          } catch {
            anyDiscardFailed = true;
          }
        }
      }
      this.treeProvider.refresh();
      if (anyDiscardFailed) {
        // Do not set committed so reconcileDeviceConnections returns false,
        // keeping `reconciled` false and allowing the next halt to re-offer
        // the still-active hardware connections for discard.
        void vscode.window.showErrorMessage(
          vscode.l10n.t(
            "CTI: failed to discard one or more connections from hardware; will retry on next halt.",
          ),
        );
        return;
      }
      committed = true;
    });
    return committed;
  }

  private static formatCtiLabel(inputs: string[], outputs: string[]): string {
    return `${inputs.join(", ")} → ${outputs.join(", ")}`;
  }

  /**
   * Sets all enabled connections to Pending and disabled ones to Offline.
   * Called on the entry halt before hardware connections are applied.
   */
  private setAllConnectionsPending(): void {
    for (const connection of this.treeProvider.getConnections()) {
      if (connection.isEnabled) {
        connection.setState("Pending");
      } else {
        connection.setState("Offline");
      }
    }
    this.treeProvider.refresh();
  }

  /**
   * Sets all connections to Offline. Called when the debug session stops.
   */
  private setAllConnectionsOffline(): void {
    for (const connection of this.treeProvider.getConnections()) {
      connection.setState("Offline");
    }
    this.treeProvider.refresh();
  }

  /**
   * Disconnects `connection` from hardware and marks it Offline.
   * Returns `true` when the row was moved to Offline (disconnect succeeded, or
   * failed while the target was still halted so reconciliation can retry).
   * Returns `false` when the target resumed during the disconnect — the hardware
   * route is still active and the row stays Active; callers that were about to
   * mutate the row (trigger edits, removal) must abort their mutation so the UI
   * stays consistent with the hardware state.  The disable path in
   * applyConnectionsImpl should ignore the result: Active is the correct retry
   * state for that case.
   */
  private async disconnectToOffline(
    connection: CtiConnectionItem,
  ): Promise<boolean> {
    const inputs = connection.inputTriggers.map((t) => t.name);
    const outputs = connection.outputTriggers.map((t) => t.name);
    try {
      await this.traceManager.ctiDisconnect(inputs, outputs);
    } catch {
      if (this.traceManager.traceState !== "halted") {
        // Target resumed while the disconnect was in flight; the hardware route
        // is still active. Keep the row Active so the next halt can retry.
        return false;
      }
      // Disconnect failed while still halted; the next session's reconciliation
      // will detect the stale mapping and offer to discard it.
    }
    connection.setState("Offline");
    return true;
  }

  private applyConnections(): Promise<void> {
    return this.ctiMutex.withLock(() => this.applyConnectionsImpl());
  }

  /**
   * Applies `connection` to hardware when the trace state is halted. Must be called
   * while holding `ctiMutex`. Callers that modify the trigger list of an Active
   * connection must disconnect it first (via `disconnectToOffline`) before calling
   * this — `ctiConnect` is idempotent (no-op for an exact match) but does not
   * replace a changed mapping; without the prior disconnect both groups would remain
   * active simultaneously.
   */
  private async tryApplyConnection(
    connection: CtiConnectionItem,
  ): Promise<void> {
    if (this.traceManager.traceState !== "halted") return;
    const inputNames = connection.inputTriggers.map((t) => t.name);
    const outputNames = connection.outputTriggers.map((t) => t.name);
    try {
      await this.traceManager.ctiConnect(inputNames, outputNames);
      connection.setState("Active");
    } catch (err) {
      connection.setState(
        "Error",
        err instanceof CtiNoCapacityError
          ? vscode.l10n.t("No CTI channels available.")
          : String(err),
      );
    }
  }

  private async applyConnectionsImpl() {
    // Guard: bail out if all sessions have already stopped.
    if (this.traceManager.traceState === "no-session") {
      return;
    }
    return vscode.window.withProgress(
      { location: { viewId: "cfs.ctiConfig" } },
      async () => {
        const isHalted = this.traceManager.traceState === "halted";
        // TODO Remove this once the req actions are included on DataModel
        if (isHalted) {
          try {
            await this.traceManager.ctiCleanACKTriggerOutputs();
          } catch {
            // ACK failure is non-fatal; proceed so connection states are not left stale.
          }
        }
        // Connections must be applied sequentially: each connectGroup reads live
        // hardware status to find a free channel, so concurrent calls would all
        // read the same initial state and claim the same channel.
        for (const connection of this.treeProvider.getConnections().slice()) {
          switch (connection.getState()) {
            // @ts-expect-error TS7029 — intentional fallthrough: Offline→Pending shares connection logic
            case "Offline":
              if (!connection.isEnabled) {
                // Disabled connections are skipped
                break;
              }
              connection.setState("Pending");
            case "Pending":
              if (!connection.isEnabled) {
                connection.setState("Offline");
                break;
              }
              await this.tryApplyConnection(connection);
              break;
            case "Active":
              // Re-check live state: isHalted was captured before the ACK await
              // and may be stale if the target resumed during that operation.
              if (
                !connection.isEnabled &&
                this.traceManager.traceState === "halted"
              ) {
                await this.disconnectToOffline(connection);
              }
              break;
            case "Error":
              if (!connection.isEnabled) {
                connection.setState("Offline");
              } else if (this.traceManager.traceState === "halted") {
                // Re-enabled — retry the connection immediately.
                connection.setState("Pending");
                await this.tryApplyConnection(connection);
              }
              break;
          }
        }
        // Note that above calls are direct access to the connection item
        // so they don't trigger a tree refresh on every individual state change.
        // Instead, we will update here all at once for a better UI experience
        this.treeProvider.refresh();
      },
    );
  }

  /**
   * Removes a connection or trigger item. Blocked while the target is running;
   * allowed when halted (hardware is reachable) or when there is no active session.
   * Active connections are disconnected from hardware before the row is removed.
   * Removing a trigger from an enabled connection re-applies it with fewer triggers.
   * @param item The connection or trigger to remove.
   */
  private async removeItem(item: CtiConfigItem): Promise<void> {
    if (this.blockIfRunning()) {
      return;
    }

    if (item instanceof CtiTriggerItem) {
      const connection = item.parentConnection;
      const isLastInput =
        item.direction === "input" && connection.inputTriggers.length === 1;
      const isLastOutput =
        item.direction === "output" && connection.outputTriggers.length === 1;

      if (isLastInput || isLastOutput) {
        // Last trigger on one side — disconnect hardware (if applied) and remove atomically.
        await this.ctiMutex.withLock(async () => {
          if (this.blockIfRunning()) return;
          if (
            this.traceManager.traceState !== "no-session" &&
            connection.getState() === "Active"
          ) {
            if (!(await this.disconnectToOffline(connection))) return;
          }
          this.treeProvider.removeItem(connection);
        });
        return;
      }

      // Removing a single trigger re-applies the connection with fewer triggers.
      // Re-check inside the lock, disconnect the old hardware group (if active) before
      // removing the trigger, then update state — all atomically so the target cannot
      // resume between operations.
      let effective = connection;
      await this.ctiMutex.withLock(async () => {
        if (this.blockIfRunning()) return;
        if (connection.getState() === "Active") {
          if (!(await this.disconnectToOffline(connection))) return;
        }
        this.treeProvider.removeItem(item);
        effective = this.treeProvider.mergeIfDuplicate(connection);
        if (
          this.traceManager.traceState !== "no-session" &&
          effective.isEnabled &&
          effective.getState() !== "Active"
        ) {
          this.treeProvider.setConnectionState(effective, "Pending");
        }
      });
      if (
        this.traceManager.traceState !== "no-session" &&
        effective.isEnabled
      ) {
        await this.applyConnections();
      }
      return;
    }

    // Connection removal: disconnect from hardware and remove atomically so no
    // concurrent applyConnections can re-apply the connection between the two steps.
    await this.ctiMutex.withLock(async () => {
      if (this.blockIfRunning()) return;
      if (
        this.traceManager.traceState !== "no-session" &&
        item.getState() === "Active"
      ) {
        if (!(await this.disconnectToOffline(item))) return;
      }
      this.treeProvider.removeItem(item);
    });
  }

  /**
   * Registers all VS Code commands contributed by the CTI Configuration view with the
   * extension context's disposables list.
   */
  private registerCommands(): void {
    this.disposables.push(
      vscode.commands.registerCommand(
        "cfs.ctiConfig.createConnection",
        async () => {
          await this.createConnection();
        },
      ),
      vscode.commands.registerCommand(
        "cfs.ctiConfig.removeItem",
        async (item: CtiConfigItem) => {
          await this.removeItem(item);
        },
      ),
      vscode.commands.registerCommand(
        "cfs.ctiConfig.renameConnection",
        async (item: CtiConnectionItem) => {
          await this.renameConnection(item);
        },
      ),
      vscode.commands.registerCommand(
        "cfs.ctiConfig.addTriggerInput",
        async (connection: CtiConnectionItem) => {
          await this.addTriggerInput(connection);
        },
      ),
      vscode.commands.registerCommand(
        "cfs.ctiConfig.addTriggerOutput",
        async (connection: CtiConnectionItem) => {
          await this.addTriggerOutput(connection);
        },
      ),
      vscode.commands.registerCommand(
        "cfs.ctiConfig.export",
        async (connection?: CtiConnectionItem) => {
          await this.exportConfiguration(connection);
        },
      ),
      vscode.commands.registerCommand("cfs.ctiConfig.import", async () => {
        await this.importConfiguration();
      }),
    );
  }

  /**
   * Returns `true` and shows an informational message when any active session
   * is running (not halted), signalling that the caller should abort.
   * Changes are allowed only when there is no session or all sessions are halted.
   */
  private blockIfRunning(): boolean {
    const state = this.traceManager.traceState;
    if (state === "no-session" || state === "halted") {
      return false;
    }
    void vscode.window.showInformationMessage(
      vscode.l10n.t(
        "CTI configuration cannot be modified while the target is running.",
      ),
    );
    return true;
  }

  /**
   * Prompts the user to select input and output triggers and creates a new CTI connection.
   * Blocked while the target is running; allowed when halted or no session.
   * If a debug session is active and the connection is enabled, it is immediately
   * submitted for hardware application.
   */
  private async createConnection(): Promise<void> {
    if (this.blockIfRunning()) {
      return;
    }

    const selectedInputs = await this.selectInputTriggers();
    if (!selectedInputs?.length) {
      return;
    }

    const selectedOutputs = await this.selectOutputTriggers();
    if (!selectedOutputs?.length) {
      return;
    }

    // Re-check: target may have started running while the picker was open.
    if (this.blockIfRunning()) {
      return;
    }
    this.treeProvider.addConnection(selectedInputs, selectedOutputs);
    if (this.traceManager.traceState !== "no-session") {
      await this.applyConnections();
    }
  }

  /**
   * Shows a multi-select quick-pick of available input triggers.
   * @param exclude Optional set of trigger names to omit from the list.
   * @returns The selected trigger names, or undefined if the user cancelled.
   */
  private async selectInputTriggers(
    exclude?: Set<string>,
  ): Promise<string[] | undefined> {
    const all = await this.traceManager.ctiGetTriggers("input");
    if (all.length === 0) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t(
          "No CTI/CTM input triggers found. Make sure a target with CTI hardware is configured.",
        ),
      );
      return undefined;
    }
    const availableTriggers = exclude
      ? all.filter((trigger) => !exclude.has(trigger))
      : all;

    if (availableTriggers.length === 0) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t(
          "All CTI/CTM input triggers are already assigned to this connection.",
        ),
      );
      return undefined;
    }

    return vscode.window.showQuickPick(availableTriggers, {
      canPickMany: true,
      placeHolder: vscode.l10n.t(
        "Select input triggers (press space to select multiple)",
      ),
      title: vscode.l10n.t("CTI Connection - Select Inputs"),
    });
  }

  /**
   * Shows a multi-select quick-pick of available output triggers.
   * @param exclude Optional set of trigger names to omit from the list.
   * @returns The selected trigger names, or undefined if the user cancelled.
   */
  private async selectOutputTriggers(
    exclude?: Set<string>,
  ): Promise<string[] | undefined> {
    const all = await this.traceManager.ctiGetTriggers("output");
    if (all.length === 0) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t(
          "No CTI/CTM output triggers found. Make sure a target with CTI hardware is configured.",
        ),
      );
      return undefined;
    }
    const availableTriggers = exclude
      ? all.filter((trigger) => !exclude.has(trigger))
      : all;

    if (availableTriggers.length === 0) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t(
          "All CTI/CTM output triggers are already assigned to this connection.",
        ),
      );
      return undefined;
    }

    return vscode.window.showQuickPick(availableTriggers, {
      canPickMany: true,
      placeHolder: vscode.l10n.t(
        "Select output triggers (press space to select multiple)",
      ),
      title: vscode.l10n.t("CTI Connection - Select Outputs"),
    });
  }

  /**
   * Prompts the user for a new display name and applies it to `connection`.
   * @param connection The connection to rename.
   */
  private async renameConnection(connection: CtiConnectionItem): Promise<void> {
    const newName = (
      await vscode.window.showInputBox({
        prompt: vscode.l10n.t("Type a new name for your connection"),
        value: connection.name,
      })
    )?.trim();

    if (newName) {
      this.treeProvider.renameConnection(connection, newName);
    }
  }

  /**
   * Prompts the user to select additional input triggers and appends them to `connection`.
   * Triggers already present on the connection are excluded from the picker.
   * Blocked while the target is running; if the connection is enabled and the target is
   * halted, the old hardware group is disconnected before the new trigger list is applied.
   * @param connection The connection to extend with new input triggers.
   */
  private async addTriggerInput(connection: CtiConnectionItem): Promise<void> {
    if (this.blockIfRunning()) {
      return;
    }
    const existingNames = new Set(connection.inputTriggers.map((t) => t.name));
    const selected = await this.selectInputTriggers(existingNames);
    if (!selected?.length) {
      return;
    }
    // Re-check inside the lock: the target may have resumed while the picker was
    // open or while waiting to acquire the mutex.
    // Disconnect the current hardware group (if active) before expanding the trigger
    // list so ctiConnect does not leave both the old and new groups active simultaneously.
    let effective = connection;
    await this.ctiMutex.withLock(async () => {
      if (this.blockIfRunning()) return;
      if (connection.getState() === "Active") {
        if (!(await this.disconnectToOffline(connection))) return;
      }
      this.treeProvider.addInputTriggers(connection, selected);
      effective = this.treeProvider.mergeIfDuplicate(connection);
      if (
        this.traceManager.traceState !== "no-session" &&
        effective.isEnabled &&
        effective.getState() !== "Active"
      ) {
        this.treeProvider.setConnectionState(effective, "Pending");
      }
    });
    if (this.traceManager.traceState !== "no-session" && effective.isEnabled) {
      await this.applyConnections();
    }
  }

  /**
   * Prompts the user to select additional output triggers and appends them to `connection`.
   * Triggers already present on the connection are excluded from the picker.
   * Blocked while the target is running; if the connection is enabled and the target is
   * halted, the old hardware group is disconnected before the new trigger list is applied.
   * @param connection The connection to extend with new output triggers.
   */
  private async addTriggerOutput(connection: CtiConnectionItem): Promise<void> {
    if (this.blockIfRunning()) {
      return;
    }
    const existingNames = new Set(connection.outputTriggers.map((t) => t.name));
    const selected = await this.selectOutputTriggers(existingNames);
    if (!selected?.length) {
      return;
    }
    // Re-check inside the lock: the target may have resumed while the picker was
    // open or while waiting to acquire the mutex.
    // Disconnect the current hardware group (if active) before expanding the trigger
    // list so ctiConnect does not leave both the old and new groups active simultaneously.
    let effective = connection;
    await this.ctiMutex.withLock(async () => {
      if (this.blockIfRunning()) return;
      if (connection.getState() === "Active") {
        if (!(await this.disconnectToOffline(connection))) return;
      }
      this.treeProvider.addOutputTriggers(connection, selected);
      effective = this.treeProvider.mergeIfDuplicate(connection);
      if (
        this.traceManager.traceState !== "no-session" &&
        effective.isEnabled &&
        effective.getState() !== "Active"
      ) {
        this.treeProvider.setConnectionState(effective, "Pending");
      }
    });
    if (this.traceManager.traceState !== "no-session" && effective.isEnabled) {
      await this.applyConnections();
    }
  }

  /**
   * Saves the CTI configuration to a JSON file chosen by the user via a save dialog.
   * Exports only the specified `connection` when provided; otherwise exports all connections.
   * @param connection Optional single connection to export; omit to export all connections.
   */
  private async exportConfiguration(
    connection?: CtiConnectionItem,
  ): Promise<void> {
    const uri = await vscode.window.showSaveDialog({
      filters: { JSON: ["json"] },
    });
    if (!uri) {
      return;
    }

    // Some save dialogs do not automatically append the selected file extension,
    // so ensure the destination path ends with "json".
    let updatedUri = uri;
    const ext = path.extname(updatedUri.fsPath).toLowerCase();
    if (ext !== ".json") {
      // Append .json if the user did not provide it
      updatedUri = updatedUri.with({ path: updatedUri.path + ".json" });
    }

    // Always check whether the destination already exists and ask before
    // overwriting it (writeFile(...) will overwrite by default).
    const exists = await vscode.workspace.fs.stat(updatedUri).then(
      () => true,
      () => false,
    );
    if (exists) {
      const answer = await vscode.window.showWarningMessage(
        vscode.l10n.t(
          '"{0}" already exists. Do you want to replace it?',
          path.basename(updatedUri.fsPath),
        ),
        { modal: true },
        vscode.l10n.t("Replace"),
      );
      if (!answer) {
        return;
      }
    }

    const data: CtiConfigFile = {
      schemaVersion: "0.1",
      connections: (connection
        ? [connection]
        : this.treeProvider.getConnections()
      ).map((item) => {
        const s = item.serialize();
        return {
          customName: s.customName,
          inputTriggers: s.inputTriggers,
          outputTriggers: s.outputTriggers,
        };
      }),
    };
    await vscode.workspace.fs.writeFile(
      updatedUri,
      new TextEncoder().encode(JSON.stringify(data, null, 2)),
    );

    const action = await vscode.window.showInformationMessage(
      vscode.l10n.t("CTI configuration exported successfully"),
      vscode.l10n.t("Open File"),
      vscode.l10n.t("Show in Folder"),
    );
    if (action === vscode.l10n.t("Open File")) {
      await vscode.window.showTextDocument(updatedUri);
    } else if (action === vscode.l10n.t("Show in Folder")) {
      await vscode.commands.executeCommand("revealFileInOS", updatedUri);
    }
  }

  /**
   * Opens a file picker, reads and validates a CTI configuration file,
   * and merges any new (non-duplicate) connections into the current configuration.
   * Blocked while the target is running; if a debug session is active the imported
   * connections are applied to hardware immediately.
   */
  private async importConfiguration(): Promise<void> {
    const uris = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { JSON: ["json"] },
      openLabel: vscode.l10n.t("Import"),
    });
    if (!uris?.length) {
      return;
    }

    try {
      const content = await vscode.workspace.fs.readFile(uris[0]);

      const parsed = this.schemaValidator.parseJson(
        new TextDecoder().decode(content),
      );
      if (this.blockIfRunning()) {
        return;
      }
      this.treeProvider.addConnections(
        parsed.connections.map((c) =>
          CtiConnectionItem.fromSerialized({ ...c, enabled: true }),
        ),
      );
      if (this.traceManager.traceState !== "no-session") {
        await this.applyConnections();
      }
    } catch (error) {
      void vscode.window.showErrorMessage(
        vscode.l10n.t("Failed to import configuration: {0}", String(error)),
      );
    }
  }

  /**
   * Disposes all registered disposables and decrements the instance counter so a
   * new instance can be created if the view is re-opened.
   */
  public dispose(): void {
    this.disposables.forEach((disposable) => disposable.dispose());
    if (CfsCtiConfigView.nInstances > 0) {
      CfsCtiConfigView.nInstances--;
    }
  }
}
