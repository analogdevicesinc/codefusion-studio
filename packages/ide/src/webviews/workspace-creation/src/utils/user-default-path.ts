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

import {HOST_EXTENSION} from 'vscode-messenger-common';
import {messenger} from '@common/contexts/MessengerContext';
import {getDefaultPathRequest} from '@constants/messages/workspace-creation-messages';

const userDefaultLocation = await messenger.sendRequest(
	getDefaultPathRequest,
	HOST_EXTENSION
);

/**
 * Retrieves the default location for the user.
 *
 * @returns {string} The default location path for the user.
 */
export function getDefaultLocation() {
	return userDefaultLocation;
}
