/**
 *
 * Copyright (c) 2024-2026 Analog Devices, Inc.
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
import { ViewProviderPanel } from "../view-provider/view-provider-panel";
import CfsCustomEditor from "./cfs-custom-editor";
import type { CfsPluginInfo, CfsWorkspace } from "cfs-types";
import {
  CfsPluginManager,
  CfsToolManager,
  getHostPlatform,
  matchesSocEntry,
  type CodeGenerationOptions,
} from "cfs-lib";
import type { CfsPackageManagerProvider } from "cfs-package-manager";
import type { CatalogManager, CfsDataModelManager } from "cfs-lib";

import { WORKSPACE_CREATION_EDITOR_ID } from "../constants";
import { Utils } from "../utils/utils";
import path from "path";
import { VSCODE_OPEN_FOLDER_COMMAND_ID } from "../commands/constants";
import { SoC } from "cfs-ccm-lib";
import * as fs from "node:fs";
import {
  getTelemetryManager,
  handleSensitiveTelemetryData,
} from "../telemetry/telemetry";
import { TELEMETRY_ACTIONS } from "../telemetry/action-names";
import { getCatalogManager } from "../utils/catalog";
import type { AuthService } from "../services/auth-service";
import { createPluginManager } from "../utils/plugin-manager";
import { resolveZephyrBase } from "../utils/zephyr-base";
import { generateAiCodeForWorkspace } from "../services/ai-tools-service";
import { Messenger } from "vscode-messenger";
import { type MessageParticipant } from "vscode-messenger-common";
import {
  createWorkspaceRequest,
  getCatalogRequest,
  getDefaultPathRequest,
  getHostPlatformRequest,
  getMulticoreTemplatesRequest,
  getPluginPropertiesRequest,
  getPluginsRequest,
  getWorkspaceConfigRequest,
  updatePersistedConfigNotification,
} from "../constants/messages/workspace-creation-messages";

/**
 * Get the default filter for selecting plugins for a particular SoC/Package/Board
 * @param selectedSocId - The selected SoC ID
 * @param packageId - The selected package ID
 * @param boardId - The selected board ID
 * @returns A filter function that can be used to filter plugins
 */
function getBoardPackagePluginFilter(
  selectedSocId: string | undefined,
  packageId: string | undefined,
  boardId: string,
): (plugin: CfsPluginInfo) => boolean {
  return (plugin: CfsPluginInfo) =>
    plugin.supportedSocs?.some((soc) =>
      matchesSocEntry(soc, {
        name: selectedSocId ?? "",
        package: packageId ?? "",
        board: boardId || undefined,
      }),
    );
}

class WorkspaceCreationEditor extends CfsCustomEditor {
  static viewType = WORKSPACE_CREATION_EDITOR_ID;

  constructor(
    context: vscode.ExtensionContext,
    private readonly messenger: Messenger,
    private dataModelManager: CfsDataModelManager,
    private toolManager: CfsToolManager,
    private readonly authService: AuthService,
    private pkgManager?: CfsPackageManagerProvider,
  ) {
    super(context);
  }

  /**
   * Registers the workspace creation custom editor provider.
   * @param context - The extension context
   * @param messenger - The messenger used to communicate with the webview
   * @param dataModelManager - The data model manager
   * @param pkgManager - The package manager, if available
   * @returns The disposable for the editor provider registration
   */
  static register(
    context: vscode.ExtensionContext,
    messenger: Messenger,
    dataModelManager: CfsDataModelManager,
    toolManager: CfsToolManager,
    authService: AuthService,
    pkgManager?: CfsPackageManagerProvider,
  ): vscode.Disposable {
    const provider = new WorkspaceCreationEditor(
      context,
      messenger,
      dataModelManager,
      toolManager,
      authService,
      pkgManager,
    );

    const providerRegistration = vscode.window.registerCustomEditorProvider(
      this.viewType,
      provider,
      {
        webviewOptions: {
          retainContextWhenHidden: true,
        },
      },
    );

    return providerRegistration;
  }

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    void getTelemetryManager().then((telemetryManager) => {
      telemetryManager.logAction(TELEMETRY_ACTIONS.FEATURE_ACCESSED, {
        feature: "workspace_creation",
      });
    });

    const participant = this.messenger.registerWebviewPanel(webviewPanel);

    webviewPanel.webview.options = {
      enableScripts: true,
    };

    const viewProviderPanel = new ViewProviderPanel(this.context, {
      distDir: "out/workspace-creation",
      indexPath: "out/workspace-creation/index.html",
    });

    let catalogManager = await getCatalogManager(this.authService);

    if (catalogManager) {
      try {
        await catalogManager.loadCatalog();
      } catch (error) {
        console.error("Catalog could not be loaded.", error);
        void catalogManager.dispose();
        catalogManager = undefined;
        void vscode.window.showErrorMessage(
          "Catalog Manager failed to load catalog. Catalog data unavailable.",
        );
      }
    }

    this.registerMessageHandlers(participant, document, catalogManager);

    webviewPanel.onDidDispose(() => {
      catalogManager?.dispose();
    });

    await viewProviderPanel.resolveWebviewView(webviewPanel);
  }

  private registerMessageHandlers(
    participant: MessageParticipant,
    document: vscode.TextDocument,
    catalogManager: CatalogManager | undefined,
  ) {
    const senderFilter = { sender: participant };
    const pluginManager = createPluginManager(
      this.pkgManager,
      this.dataModelManager,
    );

    // Fetched on first request; subsequent requests use the cached data.
    let catalogData: SoC[] | undefined;

    this.messenger.onRequest(
      getCatalogRequest,
      async () => {
        if (!catalogManager) {
          throw new Error("Catalog Manager is not initialized.");
        }

        try {
          catalogData ??= (await catalogManager.socCatalog.getAll()).sort(
            (a: SoC, b: SoC) => a.name.localeCompare(b.name),
          );

          return catalogData;
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Failed to get catalog. ${error}`,
          );
          throw error;
        }
      },
      senderFilter,
    );

    this.messenger.onRequest(
      getWorkspaceConfigRequest,
      () => {
        try {
          return this.getDocumentAsJson(document);
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Failed to get document as json: ${error}`,
          );
          throw error;
        }
      },
      senderFilter,
    );

    this.messenger.onNotification(
      updatePersistedConfigNotification,
      async (updatedConfig) => {
        try {
          await this.updateDocument(updatedConfig, document);
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Failed to update document: ${error}`,
          );
        }
      },
      senderFilter,
    );

    this.messenger.onRequest(
      getDefaultPathRequest,
      () => Utils.getDefaultWorkspacepath(),
      senderFilter,
    );

    this.messenger.onRequest(
      getPluginsRequest,
      async ({ socId, packageId }) => {
        if (!pluginManager) {
          throw new Error("Plugin Manager is not initialized.");
        }

        try {
          // This endpoint is only used to obtain project plugins.
          // We don't check board, as that's irrelevant for project plugins.
          return await pluginManager.getPluginsInfoList(
            getBoardPackagePluginFilter(socId, packageId, ""),
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Failed to get plugins: ${error}`,
          );
          throw error;
        }
      },
      senderFilter,
    );

    this.messenger.onRequest(
      getPluginPropertiesRequest,
      async ({ pluginInfo, scope, context }) => {
        if (!pluginManager) {
          throw new Error("Plugin Manager is not initialized.");
        }

        try {
          // Project plugins resolve by SoC + package only;
          // workspace plugins also need board.
          const socContext = CfsPluginManager.buildSocContext(
            context?.soc as string | undefined,
            context?.packageId as string | undefined,
            scope === "workspace"
              ? (context?.boardId as string | undefined)
              : undefined,
          );

          return await pluginManager.getProperties(
            pluginInfo.pluginId,
            pluginInfo.pluginVersion,
            scope,
            context,
            socContext,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Failed to get plugin properties: ${error}`,
          );
          throw error;
        }
      },
      senderFilter,
    );

    this.messenger.onRequest(
      getMulticoreTemplatesRequest,
      async ({ socId, packageId, boardId = "" }) => {
        if (!pluginManager) {
          throw new Error("Plugin Manager is not initialized.");
        }

        try {
          const defaultFilter = getBoardPackagePluginFilter(
            socId,
            packageId,
            boardId,
          );

          return await pluginManager.getPluginsInfoList(
            (plugin: CfsPluginInfo) =>
              Boolean(plugin.features.workspace) &&
              boardId !== "" &&
              defaultFilter(plugin),
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Failed to get multicore templates: ${error}`,
          );
          throw error;
        }
      },
      senderFilter,
    );

    this.messenger.onRequest(
      getHostPlatformRequest,
      () => getHostPlatform(),
      senderFilter,
    );

    this.messenger.onRequest(
      createWorkspaceRequest,
      async (workspaceConfig) => {
        if (!pluginManager) {
          throw new Error("Plugin Manager is not initialized.");
        }

        const workspacePath = vscode.Uri.file(
          path.join(workspaceConfig.location, workspaceConfig.workspaceName),
        );
        const soc = catalogData?.find(
          (soc) => soc.name === workspaceConfig.soc,
        );

        if (fs.existsSync(workspacePath.fsPath)) {
          const message = `Workspace path already exists: ${workspacePath.fsPath}`;
          void vscode.window.showErrorMessage(message);
          await logWorkspaceCreationTelemetry(workspaceConfig, soc, false);
          throw new Error(message);
        }

        try {
          await vscode.workspace.save(Utils.getTempCfsWorkspacePath());

          // Set Zephyr base for board DTS detection during workspace
          // generation, scoped to the SoC selected in the creation form.
          const zephyrBase = await resolveZephyrBase(
            workspaceConfig.soc,
            this.pkgManager,
          );
          const codeGenerationOptions: CodeGenerationOptions = {
            zephyrBase,
          };

          await vscode.window.withProgress(
            {
              location: vscode.ProgressLocation.Notification,
              title: `Creating workspace "${workspaceConfig.workspaceName}"`,
              cancellable: true,
            },
            async (progress, token) => {
              progress.report({ message: "Generating workspace files..." });
              await pluginManager.generateWorkspace(
                workspaceConfig,
                codeGenerationOptions,
              );

              if (token.isCancellationRequested) {
                throw new Error("Workspace creation cancelled.");
              }

              await generateAiCodeForWorkspace(
                workspaceConfig,
                {
                  dataModelManager: this.dataModelManager,
                  toolManager: this.toolManager,
                  authService: this.authService,
                  pkgManager: this.pkgManager,
                },
                progress,
                token,
              );

              if (token.isCancellationRequested) {
                throw new Error("Workspace creation cancelled.");
              }
            },
          );
        } catch (error) {
          if (fs.existsSync(workspacePath.fsPath)) {
            await fs.promises.rm(workspacePath.fsPath, {
              recursive: true,
              force: true,
            });
          }
          await logWorkspaceCreationTelemetry(workspaceConfig, soc, false);
          void vscode.window.showErrorMessage(
            `Failed to create workspace: ${error}`,
          );
          throw error;
        }

        const codeWorkspace = vscode.Uri.file(
          path.join(
            workspaceConfig.location,
            workspaceConfig.workspaceName,
            `${workspaceConfig.workspaceName}.code-workspace`,
          ),
        );

        await logWorkspaceCreationTelemetry(workspaceConfig, soc);

        if (!process.env.SKIP_OPEN_WORKSPACE) {
          void vscode.commands.executeCommand(
            VSCODE_OPEN_FOLDER_COMMAND_ID,
            codeWorkspace,
          );
        }

        catalogManager?.dispose();
      },
      senderFilter,
    );
  }
}

const logWorkspaceCreationTelemetry = async (
  workspaceConfig: CfsWorkspace,
  soc: SoC | undefined,
  success: boolean = true,
) => {
  const workspaceData: Partial<CfsWorkspace> = {
    soc: workspaceConfig.soc,
    package: workspaceConfig.package,
    board: soc
      ? handleSensitiveTelemetryData(
          workspaceConfig.board,
          Utils.isAdiBoard(workspaceConfig.board, soc),
        )
      : "Unknown",
    pluginId: handleSensitiveTelemetryData(
      workspaceConfig.workspacePluginId ?? "",
      Utils.isAdiDevelopedPlugin(workspaceConfig.workspacePluginId ?? ""),
    ),
    projects: workspaceConfig.projects?.map((project) => ({
      coreId: project.coreId,
      pluginId: handleSensitiveTelemetryData(
        project.pluginId ?? "",
        Utils.isAdiDevelopedPlugin(project.pluginId ?? ""),
      ),
      pluginVersion: project.pluginVersion,
      firmwarePlatform: project.firmwarePlatform,
    })),
  };

  const telemetryManager = await getTelemetryManager();
  const telemetryAction = success
    ? TELEMETRY_ACTIONS.WORKSPACE_CREATE_SUCCESS
    : TELEMETRY_ACTIONS.WORKSPACE_CREATE_FAILURE;
  await telemetryManager.logAction(telemetryAction, workspaceData);
};

export default WorkspaceCreationEditor;
