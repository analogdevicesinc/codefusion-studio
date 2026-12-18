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
import * as os from "node:os";
import * as path from "node:path";
import { ViewProviderPanel } from "../view-provider/view-provider-panel";
import {
  AI_HARDWARE_PROFILING_EDITOR_ID,
  BUILD,
  CLEAN,
  PRISTINE_BUILD,
} from "../constants";
import { Messenger } from "vscode-messenger";
import {
  applicationStatusUpdate,
  cleanAndBuild,
  deployModelForProfiling,
  getProfilingViewData,
  stopDeployment,
  updateProfilingConfiguration,
} from "../constants/messages/ai-hardware-profiling-messages";
import type {
  BuildStatus,
  DeployStatus,
  ProfilingCaptureSource,
} from "../types/ai-hardware-profiling-types";
import { MessageParticipant } from "vscode-messenger-common";
import { Utils, getProjectFolderPath } from "../utils/utils";
import {
  CfsAiProfilingData,
  CfsConfig,
  CfsSocDataModel,
  ProfilingAction,
  ProfilingOutputInterface,
} from "cfs-types";
import { IDEShellEnvProvider } from "../toolchains/shell-env-provider";
import {
  CfsDataModelManager,
  DEFAULT_PROFILING_RUN_ORDER,
  JLINK_RTT_PORT,
  aiProfilingRequiresSerialPort,
  createAiProfilingSourceConfig,
  globFiles,
  readJsonFile,
  Recording,
  convertTefToReport,
} from "cfs-lib";
import { SerialPort } from "serialport";
import { startTraceConversion } from "../debug-tools/profiler/trace-conversion-ui-helper";
import { getTelemetryManager } from "../telemetry/telemetry";
import { TELEMETRY_ACTIONS } from "../telemetry/action-names";
import { logger } from "../utils/logger";

/**
 * Resolves where the traces of an AI profiling setup are captured from.
 * @param outputInterface - The interface the firmware outputs its traces on.
 * @returns `"rtt"` when the traces are read through the debugger, `"serial"`
 * otherwise.
 */
function getCaptureSource(
  outputInterface: ProfilingOutputInterface | undefined,
): ProfilingCaptureSource {
  return aiProfilingRequiresSerialPort(outputInterface) ? "serial" : "rtt";
}

export class AiHardwareProfilingEditor
  implements vscode.CustomTextEditorProvider
{
  static readonly viewType = AI_HARDWARE_PROFILING_EDITOR_ID;

  private buildStatus: BuildStatus = "idle";
  private deployStatus: DeployStatus = "undeployed";
  private recording: Recording | undefined;
  private deployStartTime: number | undefined;

  // Track recording error in case it happens while flashing
  private deploymentRecordingError: Error | undefined;

  private projectCfsConfig?: CfsConfig;
  private projectDataModel?: CfsSocDataModel;

  // Workspace folder of the profiled core, used to scope the CFS tasks in
  // multi-core workspaces
  private taskScope?: vscode.WorkspaceFolder;

  constructor(
    private context: vscode.ExtensionContext,
    private messenger: Messenger,
    private shellEnvProvider: IDEShellEnvProvider,
    private dataModelManager: CfsDataModelManager,
  ) {}

  static register(
    context: vscode.ExtensionContext,
    messenger: Messenger,
    shellEnvProvider: IDEShellEnvProvider,
    dataModelManager: CfsDataModelManager,
  ): vscode.Disposable {
    return vscode.window.registerCustomEditorProvider(
      AiHardwareProfilingEditor.viewType,
      new AiHardwareProfilingEditor(
        context,
        messenger,
        shellEnvProvider,
        dataModelManager,
      ),
      {
        webviewOptions: {
          retainContextWhenHidden: true,
        },
      },
    );
  }

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    void getTelemetryManager().then((telemetryManager) => {
      telemetryManager.logAction(TELEMETRY_ACTIONS.FEATURE_ACCESSED, {
        feature: "ai_hardware_profiling",
      });
    });

    webviewPanel.webview.options = {
      enableScripts: true,
    };

    const viewProviderPanel = new ViewProviderPanel(this.context, {
      distDir: "out/ai-hardware-profiling",
      indexPath: "out/ai-hardware-profiling/index.html",
    });

    const participant = this.messenger.registerWebviewPanel(webviewPanel);

    this.registerMessageHandlers(document, participant);

    await viewProviderPanel.resolveWebviewView(webviewPanel);

    this.startBuild(document);
  }

  private registerMessageHandlers(
    document: vscode.TextDocument,
    participant: MessageParticipant,
  ) {
    const aiProfilingData: CfsAiProfilingData = JSON.parse(
      document.getText() || "{}",
    );

    this.messenger.onRequest(
      getProfilingViewData,
      async () => {
        return {
          hardwareResources: {
            debuggers: Object.keys(aiProfilingData.Debuggers ?? {}),
            usbPorts: (await SerialPort.list()).map((port) => port.path),
            port: aiProfilingData.Output?.Port,
            captureSource: getCaptureSource(aiProfilingData.Output?.Interface),
            defaultRttPort: JLINK_RTT_PORT,
          },
          profilingConfig: {
            selectedDebugger: aiProfilingData.SelectedDebugger,
            selectedUsbPort: aiProfilingData.SelectedPort,
            rttPort: aiProfilingData.RttPort,
          },
          applicationStatus: {
            buildStatus: this.buildStatus,
            deployStatus: this.deployStatus,
          },
        };
      },
      { sender: participant },
    );

    this.messenger.onNotification(
      updateProfilingConfiguration,
      async (config) => {
        const currentData: CfsAiProfilingData = JSON.parse(
          document.getText() || "{}",
        );

        const updatedData: CfsAiProfilingData = {
          ...currentData,
          SelectedDebugger: config.selectedDebugger,
          SelectedPort: config.selectedUsbPort,
          RttPort: config.rttPort,
        };

        const edit = new vscode.WorkspaceEdit();
        const fullRange = new vscode.Range(
          document.positionAt(0),
          document.positionAt(document.getText().length),
        );
        edit.replace(
          document.uri,
          fullRange,
          JSON.stringify(updatedData, null, 2),
        );
        await vscode.workspace.applyEdit(edit);
      },
      { sender: participant },
    );

    this.messenger.onNotification(
      deployModelForProfiling,
      async () => {
        const aiProfilingData: CfsAiProfilingData = JSON.parse(
          document.getText() || "{}",
        );

        if (!aiProfilingData.SelectedDebugger) {
          vscode.window.showErrorMessage(
            "Please select a debugger before deploying.",
          );
          return;
        }

        if (
          aiProfilingRequiresSerialPort(aiProfilingData.Output?.Interface) &&
          !aiProfilingData.SelectedPort
        ) {
          vscode.window.showErrorMessage(
            "Please select a USB port before deploying.",
          );
          return;
        }

        const telemetryManager = await getTelemetryManager();
        telemetryManager.logAction(TELEMETRY_ACTIONS.AI_HW_DEPLOY_STARTED, {});
        this.deployStartTime = Date.now();

        const selectedDebugger = aiProfilingData.SelectedDebugger;
        const selectedPort = aiProfilingData.SelectedPort;
        const runOrder =
          aiProfilingData.RunOrder ?? DEFAULT_PROFILING_RUN_ORDER;

        this.updateDeployStatus("deploying");

        const actionHandlers: Record<ProfilingAction, () => Promise<unknown>> =
          {
            flash: () =>
              Utils.executeAndWaitForCFSTask(
                aiProfilingData.Debuggers[selectedDebugger],
                { scope: this.taskScope },
              ),
            capture: () =>
              this.startRecording(
                aiProfilingData.Output?.Interface,
                selectedPort,
                aiProfilingData.RttPort,
                this.getProfilingOutputFolder(),
                aiProfilingData.Output.Format === "TEXT" ? "txt" : "ctf",
                aiProfilingData.Cores?.[0],
              ),
          };

        this.deploymentRecordingError = undefined;

        try {
          for (const action of runOrder) {
            await actionHandlers[action]();

            // A recording started earlier in the sequence may have failed
            // while this action was pending.
            if (this.deploymentRecordingError) {
              throw this.deploymentRecordingError;
            }
          }

          this.updateDeployStatus("running");

          if (aiProfilingData.DebugMessage) {
            void vscode.window.showInformationMessage(
              aiProfilingData.DebugMessage,
            );
          }
          telemetryManager.logAction(
            TELEMETRY_ACTIONS.AI_HW_DEPLOY_RUNNING,
            {},
          );
        } catch (error) {
          const isRecordingError = error === this.deploymentRecordingError;
          this.deploymentRecordingError = undefined;

          // With the default run order the recording is already running when
          // flashing fails, so release the serial port again.
          await this.recording?.stop().catch((stopError: unknown) => {
            logger.error(
              "Failed to stop recording after deploy error:",
              stopError,
            );
          });
          this.recording = undefined;

          vscode.window.showErrorMessage(`Model Deployment failed: ${error}`);
          console.error("Error during deployment process:", error);
          this.updateDeployStatus("error");

          telemetryManager.logAction(TELEMETRY_ACTIONS.AI_HW_DEPLOY_FAILED, {
            errorType: error instanceof Error ? error.name : "UnknownError",
            stageReached: isRecordingError ? "recording" : "deploy",
          });
        }
      },
      { sender: participant },
    );

    this.messenger.onNotification(
      stopDeployment,
      async () => {
        await this.stopRecordingAndHandleOutput();
      },
      { sender: participant },
    );

    this.messenger.onNotification(
      cleanAndBuild,
      async () => {
        await this.startBuild(document, PRISTINE_BUILD);
      },
      { sender: participant },
    );
  }

  private getProfilingOutputFolder(): string {
    return path.join(os.tmpdir(), "cfs-ai-traces");
  }

  private async startRecording(
    outputInterface: ProfilingOutputInterface | undefined,
    serialPort: string | undefined,
    rttPort: number | undefined,
    outputFolder: string,
    format: "txt" | "ctf",
    coreId?: string,
  ): Promise<void> {
    try {
      // The serial settings may have changed since the last build in this
      // editor, e.g. when firmware was rebuilt through the regular tasks.
      const { cfsConfig } = await this.loadProjectCfsConfig();

      const sourceConfig = createAiProfilingSourceConfig({
        outputInterface,
        serialPort,
        rttPort,
        cfsConfig,
        coreId,
      });

      void getTelemetryManager().then((telemetryManager) => {
        telemetryManager.logAction(TELEMETRY_ACTIONS.HW_PROFILING_STARTED, {});
      });

      const recording = await Recording.start({
        source: sourceConfig,
        outputFolder,
        format,
      });
      this.recording = recording;

      recording.onError((error) => {
        if (this.recording !== recording) {
          // Late error of a session that has already been released.
          return;
        }

        if (this.deployStatus === "deploying") {
          // Reported by the deployment sequence once the pending action ends.
          this.deploymentRecordingError ??= new Error(
            `Recording error: ${error.message}`,
          );
          return;
        }

        // Release the failed session (e.g. its trace file) right away: Stop
        // is unavailable in the error state, and the next Run starts a new
        // session.
        this.recording = undefined;
        void recording.dispose().catch((disposeError: unknown) => {
          logger.error(
            "Failed to dispose recording after recording error:",
            disposeError,
          );
        });

        this.updateDeployStatus("error");
        vscode.window.showErrorMessage(`Recording error: ${error.message}`);
        void getTelemetryManager().then((telemetryManager) => {
          telemetryManager.logAction(TELEMETRY_ACTIONS.AI_HW_DEPLOY_FAILED, {
            stageReached: "recording",
          });
        });
      });
    } catch (error: unknown) {
      const errorMessage = `Failed to start recording: ${
        error instanceof Error ? error.message : String(error)
      }`;
      throw new Error(errorMessage);
    }
  }

  private async stopRecordingAndHandleOutput(): Promise<void> {
    if (!this.recording) {
      return;
    }

    void getTelemetryManager().then((telemetryManager) => {
      telemetryManager.logAction(TELEMETRY_ACTIONS.HW_PROFILING_COMPLETED, {});
    });

    const sessionDurationMs = this.deployStartTime
      ? Date.now() - this.deployStartTime
      : undefined;
    const telemetryManager = await getTelemetryManager();

    try {
      await this.recording.stop();
      this.updateDeployStatus("stopped");
    } catch (error: unknown) {
      const errorMessage = `Failed to stop recording: ${
        error instanceof Error ? error.message : String(error)
      }`;
      this.recording = undefined;
      this.updateDeployStatus("error");
      vscode.window.showErrorMessage(errorMessage);
      logger.error("Error during trace stop/conversion process:", error);

      telemetryManager.logAction(TELEMETRY_ACTIONS.AI_HW_DEPLOY_FAILED, {
        errorType: error instanceof Error ? error.name : "UnknownError",
        stageReached: "stop",
      });
    }

    if (!this.recording) {
      return;
    }

    const files = await startTraceConversion(
      this.recording,
      this.shellEnvProvider,
    );
    this.recording = undefined;

    telemetryManager.logAction(TELEMETRY_ACTIONS.AI_HW_DEPLOY_STOPPED, {
      sessionDurationMs,
    });

    for (const file of files) {
      const report = await convertTefToReport(file, {
        datamodel: this.projectDataModel,
        cfsconfig: this.projectCfsConfig,
      });
      vscode.commands.executeCommand("vscode.open", vscode.Uri.file(report));
    }
  }

  private async startBuild(
    document: vscode.TextDocument,
    taskName: string = BUILD,
  ) {
    try {
      this.updateBuildStatus("building");

      await Utils.isExtensionReady();

      const { cfsConfig, workspacePath } = await this.loadProjectCfsConfig();

      const aiProfilingData: Partial<CfsAiProfilingData> = JSON.parse(
        document.getText() || "{}",
      );

      // Only a single profiled core is supported for now
      this.taskScope = this.resolveCoreWorkspaceFolder(
        cfsConfig,
        workspacePath,
        aiProfilingData.Cores?.[0],
      );

      const datamodel = await this.dataModelManager.getDataModel(
        cfsConfig.Soc,
        cfsConfig.Package,
        cfsConfig.DataModelVersion,
      );

      if (!datamodel) {
        throw new Error(
          `Data model not found for SoC ${cfsConfig.Soc}, Package ${cfsConfig.Package}, Version ${cfsConfig.DataModelVersion}`,
        );
      }

      // The AI model code is generated during workspace creation, so only
      // keep the project data needed to convert the captured traces.
      this.projectDataModel = datamodel;

      const exitCode = await this.runBuildTask(taskName);

      this.updateBuildStatus(exitCode === 0 ? "built" : "error");
    } catch (error) {
      console.error("Error during build process:", error);
      this.updateBuildStatus("error");
    }
  }

  /**
   * Reads the workspace's system configuration from disk and caches it, so
   * changes saved since the last build are picked up.
   * @returns The system configuration and the root path of the workspace.
   * @throws When the workspace has no `.cfsconfig` file.
   */
  private async loadProjectCfsConfig(): Promise<{
    cfsConfig: CfsConfig;
    workspacePath: string;
  }> {
    const workspaceFile = vscode.workspace.workspaceFile;

    const workspacePath = workspaceFile
      ? path.dirname(workspaceFile.fsPath)
      : path.join(os.tmpdir(), "cfs").replace(/\\/g, "/");

    const cfsconfig = (
      await globFiles(["**/*.cfsconfig"], {
        cwd: workspacePath,
        deep: 2,
        absolute: true,
      })
    )[0];

    if (!cfsconfig) {
      throw new Error("No .cfsconfig file found.");
    }

    const cfsConfig = (await readJsonFile(cfsconfig)) as CfsConfig;

    this.projectCfsConfig = cfsConfig;

    return { cfsConfig, workspacePath };
  }

  /**
   * Resolves the workspace folder of the project running on the given core.
   * @param cfsConfig - the workspace's system configuration
   * @param workspacePath - the root path of the workspace
   * @param coreId - the id of the profiled core
   * @returns The core's workspace folder, or undefined when no core is given,
   * in which case tasks are not scoped.
   * @throws When a core is given but no project or open workspace folder
   * matches it, as running unscoped tasks could build the wrong project.
   */
  private resolveCoreWorkspaceFolder(
    cfsConfig: CfsConfig,
    workspacePath: string,
    coreId: string | undefined,
  ): vscode.WorkspaceFolder | undefined {
    if (!coreId) {
      return undefined;
    }

    const project = cfsConfig.Projects.find(
      (configuredProject) => configuredProject.CoreId === coreId,
    );

    if (!project) {
      throw new Error(`No project found for profiled core '${coreId}'.`);
    }

    const projectFolderPath = getProjectFolderPath(workspacePath, project);
    const workspaceFolder = vscode.workspace.workspaceFolders?.find(
      (folder) => folder.uri.fsPath === projectFolderPath,
    );

    if (!workspaceFolder) {
      throw new Error(
        `No workspace folder found for profiled core '${coreId}' at '${projectFolderPath}'.`,
      );
    }

    return workspaceFolder;
  }

  /**
   * Runs the requested build task, falling back to a clean followed by a
   * regular build when the requested task is a pristine build but the
   * workspace's toolchain (e.g. MSDK) does not define one.
   * @param taskName - the name of the CFS task to run
   */
  private async runBuildTask(taskName: string): Promise<number | undefined> {
    const scope = this.taskScope;
    const needsPristineFallback =
      taskName === PRISTINE_BUILD &&
      !(await Utils.cfsTaskExists(PRISTINE_BUILD, {
        group: vscode.TaskGroup.Build,
        scope,
      }));

    if (!needsPristineFallback) {
      return Utils.executeAndWaitForCFSTask(taskName, {
        group: vscode.TaskGroup.Build,
        scope,
      });
    }

    const cleanExitCode = await Utils.executeAndWaitForCFSTask(CLEAN, {
      group: vscode.TaskGroup.Clean,
      scope,
    });

    if (cleanExitCode !== 0) {
      return cleanExitCode;
    }

    return Utils.executeAndWaitForCFSTask(BUILD, {
      group: vscode.TaskGroup.Build,
      scope,
    });
  }

  updateBuildStatus(status: BuildStatus) {
    this.buildStatus = status;
    this.notifyStatusUpdate();
  }

  updateDeployStatus(status: DeployStatus) {
    this.deployStatus = status;
    this.notifyStatusUpdate();
  }

  private notifyStatusUpdate() {
    this.messenger.sendNotification(
      applicationStatusUpdate,
      { type: "webview", webviewType: AiHardwareProfilingEditor.viewType },
      {
        buildStatus: this.buildStatus,
        deployStatus: this.deployStatus,
      },
    );
  }
}
