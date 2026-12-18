/**
 *
 * Copyright (c) 2025-2026 Analog Devices, Inc.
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

import * as vscode from "vscode";
import { LatestCfsEventsFile } from "./cfsevents-schema";
import { TraceManager, TraceInfo } from "../trace/trace-manager";
import { SEV_SCHEMA } from "../../constants";

interface EventDocumentContext {
  content: LatestCfsEventsFile;
  /** True once the current run has produced at least one event.  Reset to
   *  false when a new run starts (entry state) so that an empty trace read
   *  after a reset can distinguish "never had data this run" from "had data
   *  and now the buffer is empty". */
  hasCurrentRunData: boolean;
  /** True when the debug session has ended (no-session) and no new session
   *  has started yet.  Distinct from content.state === "ended", which can
   *  also be set by an empty read after an entry/reset halt within a live
   *  session.  Only this flag gates the capture-clear logic on Continue. */
  sessionEnded: boolean;
}

/**
 * Content provider for the system event viewer live document.
 *
 * There is a single virtual document per workspace ({@link EventContentProvider.URI}),
 * shared across all debug sessions.
 *
 * Events are delivered via the push model: {@link TraceManager} fires
 * `onTraceReadComplete` after each hardware trace read, and this provider
 * caches the result. `provideTextDocumentContent` returns the cached content
 * synchronously; state transitions are driven by `onTraceStateChange`.
 */
export class EventContentProvider
  implements vscode.TextDocumentContentProvider, vscode.Disposable
{
  // This event is used by VS Code to listen for document changes
  static readonly URI = vscode.Uri.from({
    scheme: SEV_SCHEMA,
    path: "/System Event Viewer",
  });
  private onDidChangeEmitter = new vscode.EventEmitter<vscode.Uri>();
  onDidChange = this.onDidChangeEmitter.event;

  private context: EventDocumentContext = {
    content: {
      schemaVersion: "1.0",
      eventSources: {},
      state: "ended",
      lastUpdate: new Date().toISOString(),
    },
    hasCurrentRunData: false,
    sessionEnded: true,
  };
  private handlerDisposable: vscode.Disposable;

  constructor(private traceManager: TraceManager) {
    this.handlerDisposable = this.traceManager.onTraceEvent({
      onTraceReadComplete: (traceContent: TraceInfo) => {
        const fileEvents: LatestCfsEventsFile["eventSources"] = {};
        for (const event of traceContent.events) {
          if (!(event.source in fileEvents)) {
            fileEvents[event.source] = { events: [] };
          }
          fileEvents[event.source].events.push({
            ts: event.timestamp,
            ...(event.data && { msg: event.data }),
          });
        }
        if (traceContent.events.length > 0) {
          this.context.content.eventSources = fileEvents;
          this.context.content.tickFrequency = traceContent.tsFrequency;
          this.context.content.tickEpoch = traceContent.tsEpoch?.toISOString();
          this.context.content.lastUpdate = new Date().toISOString();
          this.context.hasCurrentRunData = true;
        }

        // Show "active" when the current run produced events or there is no
        // cached data yet.  Show "ended" when the buffer read returned no events
        // but there is data from a previous run, so the viewer can signal staleness.
        this.context.content.state =
          this.context.hasCurrentRunData ||
          Object.keys(this.context.content.eventSources).length === 0
            ? "active"
            : "ended";

        this.onDidChangeEmitter.fire(EventContentProvider.URI);
      },

      onTraceStateChange: (state) => {
        if (state === "running") {
          if (this.context.sessionEnded) {
            // New session starting — clear stale events from the previous session.
            this.context.content.eventSources = {};
            this.context.hasCurrentRunData = false;
            this.context.sessionEnded = false;
          }
          this.context.content.state = "running";
        } else if (state === "halted") {
          if (this.traceManager.haltReason === "entry") {
            this.context.hasCurrentRunData = false;
          }
          this.context.content.state =
            this.context.hasCurrentRunData ||
            Object.keys(this.context.content.eventSources).length === 0
              ? "active"
              : "ended";
        } else if (state === "no-session") {
          this.context.content.state = "ended";
          this.context.hasCurrentRunData = false;
          this.context.sessionEnded = true;
        }
        this.onDidChangeEmitter.fire(EventContentProvider.URI);
      },

      onTraceReadError: (error) => {
        this.context.content.state =
          this.context.hasCurrentRunData ||
          Object.keys(this.context.content.eventSources).length === 0
            ? "active"
            : "ended";
        this.onDidChangeEmitter.fire(EventContentProvider.URI);
        void vscode.window.showErrorMessage(
          vscode.l10n.t("Trace read error: {0}", error.message),
        );
      },
    });
  }

  provideTextDocumentContent(
    uri: vscode.Uri,
    token: vscode.CancellationToken,
  ): string {
    // TODO: Handle cancellation
    void token;
    void uri;
    return JSON.stringify(this.context.content, undefined, 2);
  }

  /**
   * Stores the event source ordering for the document identified by `socId`.
   * @param socId The SoC identifier from the document URI path.
   * @param eventSourceIndex The ordered event source and group entries.
   */
  public updateEventSourceIndex(
    eventSourceIndex: LatestCfsEventsFile["eventSourceIndex"],
  ): void {
    this.context.content.eventSourceIndex = eventSourceIndex;
  }

  public dispose() {
    this.handlerDisposable.dispose();
    this.onDidChangeEmitter.dispose();
  }
}
