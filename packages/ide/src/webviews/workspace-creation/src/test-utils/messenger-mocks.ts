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

import {setupMessengerMock} from '@common/test-utils/messenger-mock';
import {checkDirectoryExistsRequest} from '@constants/messages/vscode-api-messages';
import {
	getCatalogRequest,
	getDefaultPathRequest,
	getWorkspaceConfigRequest
} from '@constants/messages/workspace-creation-messages';
import {mockedCatalog} from './mocked-catalog';

/**
 * Responses for the requests the workspace creation webview sends while its
 * modules load (catalog, persisted config and default path).
 */
export const defaultWorkspaceCreationHandlers: Record<
	string,
	unknown
> = {
	[getCatalogRequest.method]: mockedCatalog,
	[getWorkspaceConfigRequest.method]: {
		Soc: '',
		WorkspacePluginId: '',
		Board: '',
		Package: '',
		Cores: [],
		WorkspaceName: '',
		Location: ''
	},
	[getDefaultPathRequest.method]: '/test/default/path',
	[checkDirectoryExistsRequest.method]: false
};

/**
 * Installs the messenger mock with the default workspace creation handlers,
 * extended or overridden by the given handlers.
 *
 * @param handlers - Additional handlers keyed by message method name.
 */
export function setupWorkspaceCreationMock(
	handlers: Record<string, unknown> = {}
): void {
	setupMessengerMock({
		...defaultWorkspaceCreationHandlers,
		...handlers
	});
}

/**
 * Rejects a request the way the extension host does: with an object that has a
 * `message`, not with a plain string. Return `NO_RESPONSE` from the handler
 * afterwards, so that the mock does not answer the request a second time.
 *
 * @param message - The request message received by the handler
 * @param errorMessage - The message of the error
 */
export function rejectRequest(
	message: {id: number},
	errorMessage: string
): void {
	window.dispatchEvent(
		new MessageEvent('message', {
			data: {
				id: message.id,
				error: {message: errorMessage},
				receiver: {}
			}
		})
	);
}

// Installed on import: the webview modules request their startup data with a
// top-level await, so specs must import this module before anything else.
setupWorkspaceCreationMock();
