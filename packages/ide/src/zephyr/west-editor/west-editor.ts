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

import * as vscode from "vscode";
import type { Messenger } from "vscode-messenger";
import type { ResponseError } from "vscode-messenger-common";
import type { CfsPackageManagerProvider } from "cfs-package-manager";
import { ViewProviderPanel } from "../../view-provider/view-provider-panel";
import * as path from "node:path";
import { DEFAULT_TEXT_EDITOR_ID, WEST_EDITOR_ID } from "./constants";
import {
  registerOpenWestAsTextCommand,
  registerOpenWestInEditorCommand,
} from "./commands";
import { affectsProtectedPaths, WestAccessReader } from "./protected-paths";
import { ManifestWriteQueue } from "./write-queue";
import {
  westEditorAccessChangedNotification,
  westEditorAccessRequest,
  westEditorChangedNotification,
  westEditorImportsRequest,
  westEditorOpenManifestRequest,
  westEditorProjectStatusRequest,
  westEditorRequestMessage,
  westEditorResolveProjectRequest,
  westEditorResolveProjectsRequest,
  westEditorRevealProjectRequest,
  westEditorRevealRequest,
  westEditorStatusChangedNotification,
  westEditorUnlockRequest,
  westEditorUpdateRequest,
} from "./messages";
import type {
  WestEditorAccess,
  WestManifest,
  WestProjectResolution,
  WestProjectResolutionFailures,
  WestProjectStatuses,
} from "./types";
import {
  applyManifestEdits,
  parseWestManifest,
  WestYamlError,
} from "./document";
import { resolveManifestImports } from "./imports";
import { WestEngine } from "./west/engine";
import { WestEngineError } from "./west/errors";
import { findWestTopdir } from "./west/workspace";
import { WestProjectWatcher } from "./project-watcher";
import {
  type StatusLease,
  WestStatusService,
  WestStatusServices,
} from "./status-service";
import type { IDEShellEnvProvider } from "../../toolchains/shell-env-provider";
import { getTelemetryManager } from "../../telemetry/telemetry";
import { TELEMETRY_ACTIONS } from "../../telemetry/action-names";
import { logger } from "../../utils/logger";

/**
 * Custom text editor for Zephyr `west.yml` manifests.
 *
 * The editor is a thin form over the {@link WestManifest} data model. It stays
 * in sync with the plain text editor in both directions: edits made in the
 * webview are applied to the `TextDocument` through a `WorkspaceEdit`, and
 * edits made to the document elsewhere push the webview a refresh
 * notification.
 */
export class WestEditor implements vscode.CustomTextEditorProvider {
  public static readonly viewType = WEST_EDITOR_ID;

  /**
   * Registers the editor with VS Code, along with the title bar commands that
   * switch a `west.yml` between this editor and the plain text editor.
   *
   * @param context Extension context used to resolve webview assets.
   * @param messenger Shared messenger used for typed webview communication.
   * @param shellEnvProvider Supplies the SDK environment west and git run in.
   * @param pkgManager Locates installed packages, whose manifests stay read-only;
   *   undefined when the package manager failed to start.
   * @returns A disposable that unregisters the provider and its commands.
   */
  public static register(
    context: vscode.ExtensionContext,
    messenger: Messenger,
    shellEnvProvider: IDEShellEnvProvider,
    pkgManager?: CfsPackageManagerProvider,
  ): vscode.Disposable {
    const engine = new WestEngine({
      getEnvironment: () => shellEnvProvider.getShellEnvironment(),
      onProjectError: (name, error) => {
        logger.warn(`Could not read the status of west project ${name}`, error);
      },
      // Badges relative to the open file; "workspace" limits them to the resolved workspace.
      scope: "file",
    });
    const services = new WestStatusServices(
      (topdir) =>
        new WestStatusService(topdir, engine, {
          onError: (error) => {
            logger.warn("Could not refresh west project statuses", error);
          },
          onUnavailable: ({ message }) => {
            logger.warn(`West project statuses: ${message}`);
          },
        }),
      (service) => new WestProjectWatcher(service),
    );

    // Installing or removing a package can change which manifests are read-only.
    const packagesChanged = new vscode.EventEmitter<void>();
    const watchers: vscode.Disposable[] = [packagesChanged];
    const accessReader = new WestAccessReader(pkgManager);

    if (pkgManager) {
      const indexFile = pkgManager.getIndexFilePath();
      // A Uri base keeps the watcher working outside the workspace folders.
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(
          vscode.Uri.file(path.dirname(indexFile)),
          path.basename(indexFile),
        ),
      );
      const fire = () => {
        accessReader.invalidatePackages();
        packagesChanged.fire();
      };

      watchers.push(
        watcher,
        watcher.onDidChange(fire),
        watcher.onDidCreate(fire),
        watcher.onDidDelete(fire),
      );
    }

    return vscode.Disposable.from(
      ...watchers,
      { dispose: () => services.dispose() },
      vscode.window.registerCustomEditorProvider(
        WestEditor.viewType,
        new WestEditor(
          context,
          messenger,
          engine,
          packagesChanged.event,
          accessReader,
          services,
        ),
        {
          webviewOptions: {
            retainContextWhenHidden: true,
          },
        },
      ),
      registerOpenWestAsTextCommand(accessReader),
      registerOpenWestInEditorCommand(),
    );
  }

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly messenger: Messenger,
    private readonly engine: WestEngine,
    private readonly onDidChangePackages: vscode.Event<void>,
    private readonly accessReader: WestAccessReader,
    private readonly services: WestStatusServices,
  ) {}

  /**
   * Renders the webview for a `west.yml` document and wires up two-way sync.
   */
  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    void getTelemetryManager().then((telemetryManager) => {
      telemetryManager.logAction(TELEMETRY_ACTIONS.FEATURE_ACCESSED, {
        feature: "west_editor",
      });
    });

    const viewProviderPanel = new ViewProviderPanel(this.context, {
      distDir: "out/west-editor",
      indexPath: "out/west-editor/index.html",
    });

    // Handlers are wired before the view is resolved, and unconditionally: a
    // malformed manifest is reported to the webview as a failed request, not
    // by swapping in the static error view. `resolveCustomTextEditor` runs
    // once per panel, so a panel that bailed out here would have no document
    // listener and could never recover once the YAML was fixed.
    this.registerHandlers(document, webviewPanel);

    try {
      await viewProviderPanel.resolveWebviewView(webviewPanel);
    } catch (error) {
      logger.error("Error resolving west editor", error);
      await viewProviderPanel.resolveWebviewErrorView(webviewPanel, error);
    }
  }

  /**
   * Wires the request/notification handlers and the document change listener
   * for a single webview panel. All per-panel state lives in this closure
   * because the provider instance is shared across every open panel.
   */
  private registerHandlers(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): void {
    const participant = this.messenger.registerWebviewPanel(webviewPanel);

    const disposables: vscode.Disposable[] = [];
    webviewPanel.onDidDispose(() => {
      disposables.forEach((disposable) => disposable.dispose());
    });

    // Text this editor last wrote into the document. Used to recognise the
    // change event caused by our own write-back so the webview is not told to
    // reload state it already has.
    let lastWrittenText: string | undefined;
    let pendingChangeNotification = false;

    const notifyManifestChanged = () => {
      pendingChangeNotification = false;
      void this.messenger.sendNotification(
        westEditorChangedNotification,
        participant,
        undefined,
      );
    };

    // Project statuses come from the service shared by every panel on the
    // same workspace. The workspace is looked up again on demand: it can be
    // created while the editor is open.
    let lease: StatusLease | undefined;
    let leaseTopdir: string | undefined;
    let leaseUpdate = Promise.resolve();
    let unsubscribe: (() => void) | undefined;
    let disposed = false;
    let latestPush = 0;

    const releaseLease = () => {
      unsubscribe?.();
      lease?.service.setPanelVisible(webviewPanel, false);
      lease?.release();
      lease = undefined;
    };

    const notifyAccessChanged = () => {
      void this.messenger.sendNotification(
        westEditorAccessChangedNotification,
        participant,
        undefined,
      );
    };

    // Set by the Edit button; lasts as long as this panel.
    let unlocked = false;

    const readAccess = async (): Promise<WestEditorAccess> => {
      const access = await this.accessReader.read(document.uri);

      return access === "outside-workspace" && unlocked ? "editable" : access;
    };

    const updateLease = () =>
      (leaseUpdate = leaseUpdate.then(async () => {
        const topdir = await findWestTopdir(path.dirname(document.uri.fsPath));

        if (disposed || (lease && topdir === leaseTopdir)) return;

        releaseLease();
        leaseTopdir = topdir;

        if (!topdir) return;

        const acquired = await this.services.acquire(topdir);

        if (disposed) {
          acquired.release();

          return;
        }

        lease = acquired;
        unsubscribe = lease.service.onDidChange(() => void pushStatuses());
        lease.service.setPanelVisible(webviewPanel, webviewPanel.visible);
      }));

    /** The workspace's statuses, plus this file's projects west does not list. */
    const panelStatuses = async (): Promise<WestProjectStatuses> => {
      const service = lease?.service;

      if (!service) {
        const message = `${document.uri.fsPath} is not in a west workspace`;

        logger.info(`West project statuses: ${message}`);

        return {
          statuses: {},
          unavailable: { reason: "not-a-workspace", message },
        };
      }

      await service.ready;

      const { projects, statuses, unavailable } = service.current;
      const fileStatuses = await this.engine.fileStatuses(
        service.topdir,
        parseManifestOrEmpty(document.getText()),
        projects,
      );

      return {
        statuses: { ...statuses, ...fileStatuses },
        ...(unavailable && { unavailable }),
      };
    };

    // Extension -> webview: the statuses changed. Only the latest push is
    // sent, should an older one finish later.
    const pushStatuses = async () => {
      const push = ++latestPush;

      try {
        const result = await panelStatuses();

        if (push !== latestPush || disposed) return;

        void this.messenger.sendNotification(
          westEditorStatusChangedNotification,
          participant,
          result,
        );
      } catch (error) {
        logger.warn("Could not read west project statuses", error);
      }
    };

    disposables.push({
      dispose: () => {
        disposed = true;
        releaseLease();
      },
    });

    // vscode-messenger drops notifications sent to a hidden webview (its
    // `ignoreHiddenViews` option defaults to true), so defer until the tab is
    // visible again instead of losing the refresh.
    let wasVisible = webviewPanel.visible;
    disposables.push(
      webviewPanel.onDidChangeViewState((e) => {
        const visible = e.webviewPanel.visible;

        if (visible && pendingChangeNotification) {
          notifyManifestChanged();
        }

        lease?.service.setPanelVisible(webviewPanel, visible);

        // Pushes sent while hidden were dropped. The workspace may have been
        // created or removed, and git state can change in ways no watcher
        // reports, so look it up again and check every project; access can
        // change too.
        if (visible && !wasVisible) {
          void updateLease().then(() => {
            void pushStatuses();
            lease?.service.markAll();
          });
          notifyAccessChanged();
        }

        wasVisible = visible;
      }),
    );

    // Webview -> extension: read the current document. The messenger sends
    // an Error's stack as its data, so a YAML error is rethrown as a plain
    // response error to carry its problems instead.
    disposables.push(
      this.messenger.onRequest(
        westEditorRequestMessage,
        () => {
          try {
            return parseWestManifest(document.getText());
          } catch (error) {
            if (error instanceof WestYamlError) {
              throw {
                message: error.message,
                data: error.problems,
              } satisfies ResponseError;
            }

            throw error;
          }
        },
        { sender: participant },
      ),
    );

    // Webview -> extension: show a span of the document in the text editor.
    // A text tab already open for the document is reused, in its own group.
    disposables.push(
      this.messenger.onRequest(
        westEditorRevealRequest,
        async ({ start, end }) => {
          const openGroup = vscode.window.tabGroups.all.find((group) =>
            group.tabs.some(
              (tab) =>
                tab.input instanceof vscode.TabInputText &&
                tab.input.uri.toString() === document.uri.toString(),
            ),
          );

          try {
            await vscode.commands.executeCommand(
              "vscode.openWith",
              document.uri,
              DEFAULT_TEXT_EDITOR_ID,
              {
                viewColumn: openGroup?.viewColumn,
                selection: new vscode.Range(
                  document.positionAt(start),
                  document.positionAt(end),
                ),
              } satisfies vscode.TextDocumentShowOptions,
            );
          } catch (error) {
            logger.error(
              "Could not show the YAML error in the text editor",
              error,
            );
            throw error;
          }
        },
        { sender: participant },
      ),
    );

    // Webview -> extension: whether this editor may change the manifest.
    disposables.push(
      this.messenger.onRequest(westEditorAccessRequest, readAccess, {
        sender: participant,
      }),
    );

    // Webview -> extension: the Edit button of a read-only manifest.
    disposables.push(
      this.messenger.onRequest(
        westEditorUnlockRequest,
        async () => {
          if ((await readAccess()) === "package") {
            throw new Error("This manifest cannot be unlocked.");
          }

          unlocked = true;
        },
        { sender: participant },
      ),
    );

    disposables.push(
      vscode.workspace.onDidChangeWorkspaceFolders(notifyAccessChanged),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (affectsProtectedPaths(event)) notifyAccessChanged();
      }),
      this.onDidChangePackages(notifyAccessChanged),
    );

    // Webview -> extension: list the manifests the given manifest imports.
    // The topdir is searched on every request rather than cached: the
    // workspace can be initialised while the editor is open.
    disposables.push(
      this.messenger.onRequest(
        westEditorImportsRequest,
        async (manifest: WestManifest) =>
          resolveManifestImports(
            manifest,
            document.uri.fsPath,
            await findWestTopdir(path.dirname(document.uri.fsPath)),
          ),
        { sender: participant },
      ),
    );

    // Webview -> extension: the statuses as they are now. Later changes are
    // pushed with `westEditorStatusChangedNotification`.
    disposables.push(
      this.messenger.onRequest(
        westEditorProjectStatusRequest,
        async () => {
          await updateLease();

          return panelStatuses();
        },
        { sender: participant },
      ),
    );

    // West reads the saved file, so saving can change the project list.
    disposables.push(
      vscode.workspace.onDidSaveTextDocument((saved) => {
        if (saved.uri.toString() !== document.uri.toString()) return;

        void updateLease().then(() => lease?.service.reloadProjects());
      }),
    );

    // Webview -> extension: open an imported manifest in this editor.
    // `vscode.openWith` rather than `vscode.open`: a submanifest is rarely
    // named `west.yml`, so the selector alone would leave it as plain text.
    // The explicit stat turns a missing file into a failed request rather
    // than an editor tab showing VS Code's own "file not found" error.
    disposables.push(
      this.messenger.onRequest(
        westEditorOpenManifestRequest,
        async (absolutePath: string) => {
          const uri = vscode.Uri.file(absolutePath);

          try {
            await vscode.workspace.fs.stat(uri);
            await vscode.commands.executeCommand(
              "vscode.openWith",
              uri,
              WestEditor.viewType,
            );
          } catch (error) {
            // Most often a project `west update` has not cloned yet. Logged
            // here, in the Output Channel, rather than in the webview.
            logger.error(
              `Could not open the imported manifest ${absolutePath}`,
              error,
            );
            throw error;
          }
        },
        { sender: participant },
      ),
    );

    disposables.push(
      this.messenger.onRequest(
        westEditorRevealProjectRequest,
        async (project: { name: string; path: string }) => {
          const topdir = await findWestTopdir(
            path.dirname(document.uri.fsPath),
          );

          if (!topdir) return;

          const abspath =
            (await this.engine.findProjectAbspath(topdir, project.name)) ??
            path.join(topdir, project.path);

          await vscode.commands.executeCommand(
            "revealInExplorer",
            vscode.Uri.file(abspath),
          );
        },
        { sender: participant },
      ),
    );

    const writes = new ManifestWriteQueue();

    // Webview -> extension: write an edited manifest back to the document.
    disposables.push(
      this.messenger.onRequest(
        westEditorUpdateRequest,
        (manifest: WestManifest) =>
          // Queued so overlapping writes apply in the order they arrived.
          writes.enqueue(async (assertCurrent) => {
            // The webview disables editing too; this keeps a stale one from writing.
            if ((await readAccess()) !== "editable") {
              throw new Error("west.yml is read-only.");
            }

            // Edited elsewhere since this request came: the webview reloads it instead.
            assertCurrent();

            const currentText = document.getText();
            const updatedText = applyManifestEdits(currentText, manifest);

            if (updatedText === currentText) return;

            const edit = new vscode.WorkspaceEdit();
            edit.replace(
              document.uri,
              new vscode.Range(0, 0, document.lineCount, 0),
              updatedText,
            );

            lastWrittenText = updatedText;

            if (!(await vscode.workspace.applyEdit(edit))) {
              lastWrittenText = undefined;
              throw new Error("Failed to apply changes to west.yml.");
            }
          }),
        { sender: participant },
      ),
    );

    /**
     * Writes each commit as its project's revision into the document, unsaved,
     * in a single edit.
     */
    const writeRevisions = (commits: ReadonlyMap<string, string>) =>
      writes.enqueue(async () => {
        if ((await readAccess()) !== "editable") {
          throw new Error("west.yml is read-only.");
        }

        const currentText = document.getText();
        const manifest = parseWestManifest(currentText);
        const projects = manifest.projects ?? [];

        for (const name of commits.keys()) {
          if (!projects.some((project) => project.name === name)) {
            throw new Error(`${name} is not a project of this manifest.`);
          }
        }

        const updatedText = applyManifestEdits(currentText, {
          ...manifest,
          projects: projects.map((project) => {
            const commit = commits.get(project.name);

            return commit ? { ...project, revision: commit } : project;
          }),
        });

        if (updatedText === currentText) return;

        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          document.uri,
          new vscode.Range(0, 0, document.lineCount, 0),
          updatedText,
        );

        // `lastWrittenText` is left alone: the change listener then tells the
        // webview to reload, and makes a write it still has pending stale.
        if (!(await vscode.workspace.applyEdit(edit))) {
          throw new Error("Failed to apply changes to west.yml.");
        }
      });

    /**
     * Settles projects `names` one by one, then refreshes the statuses once.
     * Throws only when none could be tried.
     * @returns Why each project that failed did, by name.
     */
    const resolveProjects = async (
      names: readonly string[],
      action: WestProjectResolution,
    ): Promise<WestProjectResolutionFailures> => {
      const topdir = await findWestTopdir(path.dirname(document.uri.fsPath));

      if (!topdir) {
        throw new Error(`${document.uri.fsPath} is not in a west workspace.`);
      }

      const failures: WestProjectResolutionFailures = {};
      const fail = (name: string, error: unknown) => {
        logger.error(`Could not ${action} ${name}`, error);
        failures[name] = describeFailure(error);
      };

      if (action === "update-manifest") {
        const projects = parseWestManifest(document.getText()).projects ?? [];
        // Listed once for all of them: each west list reads the whole workspace.
        const listed = await this.engine
          .listProjects(topdir)
          .catch((error: unknown) => {
            logger.warn("Could not list west projects", error);

            return [];
          });
        const checkouts = new Map<
          string,
          { abspath: string; commit: string }
        >();

        for (const name of names) {
          const project = projects.find((candidate) => candidate.name === name);

          try {
            if (!project) {
              throw new Error(`${name} is not a project of this manifest.`);
            }

            checkouts.set(
              name,
              await this.engine.checkedOutCommit(topdir, project, listed),
            );
          } catch (error) {
            fail(name, error);
          }
        }

        await writeRevisions(
          new Map([...checkouts].map(([name, { commit }]) => [name, commit])),
        );

        // The file now names the checkouts; record them as west update would.
        for (const [name, { abspath, commit }] of checkouts) {
          try {
            await this.engine.setManifestRev(abspath, commit);
          } catch (error) {
            fail(name, error);
          }
        }
      } else {
        // West reads the saved file.
        if (document.isDirty && !(await document.save())) {
          throw new Error("Could not save west.yml.");
        }

        // One at a time, so each failure keeps its own output.
        for (const name of names) {
          try {
            await this.engine.updateProject(topdir, name);
          } catch (error) {
            fail(name, error);
          }
        }
      }

      await updateLease();

      // The webview drops its spinners on the reply: hand it the statuses read
      // after the action first, so it never shows the ones from before.
      await lease?.service.reloadProjects({ immediate: true });
      await pushStatuses();

      return failures;
    };

    // Webview -> extension: settle a project whose checkout and manifest differ.
    disposables.push(
      this.messenger.onRequest(
        westEditorResolveProjectRequest,
        async ({ name, action }) => {
          let failure: string | undefined;

          try {
            failure = (await resolveProjects([name], action))[name];
          } catch (error) {
            logger.error(`Could not ${action} ${name}`, error);
            failure = describeFailure(error);
          }

          if (failure !== undefined) {
            throw { message: failure } satisfies ResponseError;
          }
        },
        { sender: participant },
      ),
    );

    // Webview -> extension: settle several projects at once.
    disposables.push(
      this.messenger.onRequest(
        westEditorResolveProjectsRequest,
        async ({ names, action }) => {
          try {
            return await resolveProjects(names, action);
          } catch (error) {
            logger.error(`Could not ${action} ${names.join(", ")}`, error);
            throw { message: describeFailure(error) } satisfies ResponseError;
          }
        },
        { sender: participant },
      ),
    );

    // Extension -> webview: the document changed somewhere else, most often
    // the plain text editor opened via the editor title button.
    disposables.push(
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document.uri.toString() !== document.uri.toString()) return;

        if (e.document.getText() === lastWrittenText) {
          // Echo of our own write-back; the webview is already up to date.
          return;
        }

        lastWrittenText = undefined;

        // A save or dirty-state change carries no edit.
        if (e.contentChanges.length > 0) writes.noteExternalEdit();

        if (webviewPanel.visible) {
          notifyManifestChanged();
        } else {
          pendingChangeNotification = true;
        }
      }),
    );
  }
}

/** A failure as the user reads it: the command's own error output when it has one. */
function describeFailure(error: unknown): string {
  if (error instanceof WestEngineError && error.stderr.trim()) {
    return `${error.message}: ${error.stderr.trim()}`;
  }

  return error instanceof Error ? error.message : String(error);
}

/** The manifest in `text`, or an empty one while the YAML does not parse. */
function parseManifestOrEmpty(text: string): WestManifest {
  try {
    return parseWestManifest(text);
  } catch {
    return {};
  }
}
