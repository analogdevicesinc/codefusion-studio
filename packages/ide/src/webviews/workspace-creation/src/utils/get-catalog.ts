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

import {HOST_EXTENSION} from 'vscode-messenger-common';
import {messenger} from '@common/contexts/MessengerContext';
import {getCatalogRequest} from '@constants/messages/workspace-creation-messages';
import type {SoC} from 'cfs-ccm-lib';
import formatCatalog from './catalog-formatter';
import type {SoCFamily} from '../common/types/catalog';

// Cache for raw catalog data
let rawCatalog: SoC[] = [];
// Cache for formatted catalog data
let formattedCatalog: SoCFamily[] | undefined;

try {
	rawCatalog = await messenger.sendRequest(
		getCatalogRequest,
		HOST_EXTENSION
	);
} catch (error) {
	console.error('Error fetching catalog:', error);
}

/**
 * Gets the formatted catalog data, initializing it based on environment
 *
 * @returns Promise resolving to the formatted catalog data
 */
export function getFormattedCatalog(): SoCFamily[] {
	if (!formattedCatalog) {
		formattedCatalog = formatCatalog(rawCatalog);
	}

	return formattedCatalog;
}
