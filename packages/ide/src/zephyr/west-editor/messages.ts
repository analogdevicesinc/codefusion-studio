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

import type { NotificationType, RequestType } from "vscode-messenger-common";
import type {
  WestEditorAccess,
  WestManifest,
  WestManifestImport,
  WestProjectResolution,
  WestProjectResolutionFailures,
  WestProjectStatuses,
} from "./types";

/** Webview -> extension: fetch the current state of the open `west.yml`. */
export const westEditorRequestMessage: RequestType<void, WestManifest> = {
  method: "get-west-manifest",
};

/** Webview -> extension: write an edited manifest back to the document. */
export const westEditorUpdateRequest: RequestType<WestManifest, void> = {
  method: "update-west-manifest",
};

/**
 * Webview -> extension: resolve the manifests `manifest` imports against the
 * disk. Takes the manifest rather than reading the document, so an edit not
 * yet written back is already reflected.
 */
export const westEditorImportsRequest: RequestType<
  WestManifest,
  WestManifestImport[]
> = {
  method: "get-west-manifest-imports",
};

/**
 * Webview -> extension: open an imported manifest, by its absolute path, in
 * the west editor whatever its file name. Fails when the file is missing.
 */
export const westEditorOpenManifestRequest: RequestType<string, void> = {
  method: "open-west-manifest",
};

/** Webview -> extension: reveal a project folder in the Explorer. */
export const westEditorRevealProjectRequest: RequestType<
  { name: string; path: string },
  void
> = {
  method: "reveal-west-project",
};

/**
 * Webview -> extension: settle a project whose checkout and manifest differ.
 * `update-manifest` writes the checked-out commit into the open document;
 * `update-project` saves the document and runs `west update` on the project.
 * Fails with the reason when it could not be applied.
 */
export const westEditorResolveProjectRequest: RequestType<
  { name: string; action: WestProjectResolution },
  void
> = {
  method: "resolve-west-project",
};

/**
 * Webview -> extension: {@link westEditorResolveProjectRequest} for several
 * projects at once, with a single manifest edit and status refresh. Answers
 * with the projects that failed; fails as a whole only when none could be
 * tried, such as outside a west workspace.
 */
export const westEditorResolveProjectsRequest: RequestType<
  { names: string[]; action: WestProjectResolution },
  WestProjectResolutionFailures
> = {
  method: "resolve-west-projects",
};

/**
 * Webview -> extension: open the document in the text editor with the given
 * offsets selected, typically the span of a YAML error.
 */
export const westEditorRevealRequest: RequestType<
  { start: number; end: number },
  void
> = {
  method: "reveal-west-manifest-range",
};

/**
 * Extension -> webview: the underlying document changed outside the webview
 * (typically an edit in the text editor). The webview should re-fetch.
 */
export const westEditorChangedNotification: NotificationType<void> = {
  method: "west-manifest-changed",
};

/**
 * Webview -> extension: compare each project on disk with the workspace, as
 * last read. The host reads the open document itself; later changes come
 * with {@link westEditorStatusChangedNotification}.
 */
export const westEditorProjectStatusRequest: RequestType<
  void,
  WestProjectStatuses
> = {
  method: "get-west-project-statuses",
};

/**
 * Extension -> webview: project statuses changed (a project changed on disk,
 * the manifest was saved, or the panel is visible again). Carries them all.
 */
export const westEditorStatusChangedNotification: NotificationType<WestProjectStatuses> =
  {
    method: "west-project-statuses-changed",
  };

/** Webview -> extension: whether the editor may change the open manifest. */
export const westEditorAccessRequest: RequestType<void, WestEditorAccess> = {
  method: "get-west-editor-access",
};

/**
 * Webview -> extension: make a manifest outside the workspace editable in this
 * editor. Fails for a `package` manifest, which stays read-only.
 */
export const westEditorUnlockRequest: RequestType<void, void> = {
  method: "unlock-west-editor",
};

/**
 * Extension -> webview: the access may have changed (workspace folders,
 * installed packages or tool search folders). The webview should re-request.
 */
export const westEditorAccessChangedNotification: NotificationType<void> = {
  method: "west-editor-access-changed",
};
