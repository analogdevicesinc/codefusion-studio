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

import { NotificationType, RequestType } from "vscode-messenger-common";
import type {
  CfsFeatureScope,
  CfsPluginInfo,
  CfsPluginProperty,
  CfsWorkspace,
} from "cfs-types";
import type { SoC } from "cfs-ccm-lib";

export type PluginFilterPayload = {
  socId?: string;
  packageId?: string;
  boardId?: string;
};

/**
 * Returns the SoC catalog, sorted by SoC name.
 */
export const getCatalogRequest: RequestType<void, SoC[]> = {
  method: "workspaceCreation/getCatalog",
};

/**
 * Returns the persisted workspace creation document as json.
 */
export const getWorkspaceConfigRequest: RequestType<
  void,
  Record<string, unknown>
> = {
  method: "workspaceCreation/getWorkspaceConfig",
};

/**
 * Merges the given values into the persisted workspace creation document.
 */
export const updatePersistedConfigNotification: NotificationType<
  Record<string, unknown>
> = {
  method: "workspaceCreation/updatePersistedConfig",
};

/**
 * Returns the default location for new workspaces.
 */
export const getDefaultPathRequest: RequestType<void, string> = {
  method: "workspaceCreation/getDefaultPath",
};

/**
 * Returns the project plugins supporting the given SoC and package.
 */
export const getPluginsRequest: RequestType<
  PluginFilterPayload,
  CfsPluginInfo[]
> = {
  method: "workspaceCreation/getPlugins",
};

/**
 * Returns the properties a plugin exposes for the given scope.
 */
export const getPluginPropertiesRequest: RequestType<
  {
    pluginInfo: CfsPluginInfo;
    scope: CfsFeatureScope;
    context: Record<string, unknown>;
  },
  CfsPluginProperty[]
> = {
  method: "workspaceCreation/getPluginProperties",
};

/**
 * Returns the workspace (multicore) templates supporting the given SoC, package and board.
 */
export const getMulticoreTemplatesRequest: RequestType<
  PluginFilterPayload,
  CfsPluginInfo[]
> = {
  method: "workspaceCreation/getMulticoreTemplates",
};

/**
 * Generates a new workspace from the given configuration and opens it.
 */
export const createWorkspaceRequest: RequestType<CfsWorkspace, void> = {
  method: "workspaceCreation/createWorkspace",
};

/**
 * Returns the platform of the machine running the extension host.
 */
export const getHostPlatformRequest: RequestType<void, string> = {
  method: "workspaceCreation/getHostPlatform",
};
