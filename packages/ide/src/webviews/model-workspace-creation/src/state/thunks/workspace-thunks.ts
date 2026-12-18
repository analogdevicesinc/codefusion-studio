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

import {createAsyncThunk, type Dispatch} from '@reduxjs/toolkit';
import type {RootState} from '../store';
import {
	setZooModelFallback,
	validateWorkspace
} from '../slices/workspace-reducer';
import {messenger} from '@common/contexts/MessengerContext';
import {
	generateWorkspace,
	runCompatibilityCheck
} from '@constants/messages/model-to-workspace';
import type {ModelZooSelectionData} from '../../../../common/components/cfs-model-zoo/CfsModelZoo';
import {
	getZooModelPlatformUrls,
	resolveZooModelPlatform
} from '../../../../common/components/cfs-model-zoo/model-zoo-utils';
import type {ModelSupportedPlatform} from '../../../../common/types/model-zoo-data';
import type {AIModelCfsWorkspace} from 'cfs-types';

/**
 * Reason why the user should be warned before creating the workspace.
 * - `incompatible`: at least one selected core reported the model as incompatible
 * - `error`: the compatibility check failed for at least one selected core
 * - `untested`: the compatibility check has not completed yet
 */
export type CompatibilityWarning =
	| 'incompatible'
	| 'error'
	| 'untested';

/**
 * Determines whether the compatibility status of the selected cores warrants
 * a warning before the workspace is created.
 */
export function getCompatibilityWarning(
	state: RootState
): CompatibilityWarning | undefined {
	const {soc, runModelOn, compatibilityStatus} =
		state.workspaceConfigReducer;
	const compatStatus = soc ? compatibilityStatus[soc] : undefined;

	if (compatStatus === 'error') {
		return 'error';
	}

	if (typeof compatStatus !== 'object') {
		return 'untested';
	}

	// The check has finished, so a selected core without a result means the
	// check could not produce one for it.
	// runModelOn holds dataModelCoreIDs, which key the compatibility status.
	const selectedStatuses = runModelOn.map(
		coreId => compatStatus[coreId] ?? 'error'
	);

	if (selectedStatuses.some(status => status === 'error')) {
		return 'error';
	}

	if (selectedStatuses.some(status => status === false)) {
		return 'incompatible';
	}

	return undefined;
}

/**
 * Resolves the platform of a zoo model for the selected soc/board/core.
 * If the model does not support the selection, the first supported platform
 * of the model is used instead and stored so the user can be warned.
 */
function resolveZooModelPlatformWithFallback(
	dispatch: Dispatch,
	zooModel: ModelZooSelectionData,
	soc: string,
	board: string,
	core?: string
): ModelSupportedPlatform | undefined {
	let platform = resolveZooModelPlatform(zooModel, soc, board, core);

	if (platform) {
		dispatch(setZooModelFallback(undefined));
	} else {
		platform = zooModel.model.supportedPlatforms[0];
		dispatch(
			setZooModelFallback(
				platform && {
					soc: platform.soc,
					board: platform.board,
					core: platform.core
				}
			)
		);
	}

	return platform;
}

export type GenerateWorkspaceResult =
	| {success: true}
	| {success: false; compatibilityWarning: CompatibilityWarning};

export const validateAndGenerateWorkspace = createAsyncThunk<
	GenerateWorkspaceResult,
	{ignoreCompatibilityWarning?: boolean}
>(
	'workspace/validateAndGenerate',
	async ({ignoreCompatibilityWarning}, {getState, dispatch}) => {
		dispatch(validateWorkspace());

		const state = getState() as RootState;
		const errors = state.workspaceConfigReducer.errors ?? {};

		if (Object.keys(errors).length > 0) {
			throw new Error('Validation failed');
		}

		if (!ignoreCompatibilityWarning) {
			const compatibilityWarning = getCompatibilityWarning(state);

			if (compatibilityWarning) {
				return {success: false, compatibilityWarning};
			}
		}

		const {modelFile, soc, board, runModelOn} =
			state.workspaceConfigReducer;

		// Only a single core is supported for now
		const [coreId] = runModelOn;

		let generateWorkspaceUpdate: Partial<AIModelCfsWorkspace> = {
			coreId
		};

		// Resolve zoo model selection to a URL string before generating
		if (typeof modelFile !== 'string') {
			const zooModel = modelFile as ModelZooSelectionData;
			const platform = resolveZooModelPlatformWithFallback(
				dispatch,
				zooModel,
				soc!,
				board!,
				coreId
			);

			if (!platform) {
				throw new Error(
					'The selected model has no supported platform'
				);
			}

			const {modelUrl, datasetUrl} = getZooModelPlatformUrls(
				zooModel,
				platform
			);

			generateWorkspaceUpdate = {
				...generateWorkspaceUpdate,
				modelFile: modelUrl,
				sampleData: datasetUrl
			};
		}

		// Resolves once the workspace and its AI model code are generated,
		// rejects if the extension failed to generate them.
		await messenger.sendRequest(
			generateWorkspace,
			{type: 'extension'},
			generateWorkspaceUpdate
		);

		return {success: true};
	}
);

export const checkCompatibility = createAsyncThunk(
	'workspaceConfig/checkCompatibility',
	async (_, {getState, dispatch, rejectWithValue}) => {
		const state = getState() as RootState;
		const {soc, board, modelFile, sampleData, runModelOn} =
			state.workspaceConfigReducer;

		// Check if all required values exist
		if (!soc || !board || !modelFile) {
			dispatch(setZooModelFallback(undefined));

			return undefined;
		}

		// Resolve zoo model selection to a URL string
		let resolvedModelFile: string;
		let resolvedDatasetFile: string | undefined;

		if (typeof modelFile === 'string') {
			dispatch(setZooModelFallback(undefined));
			resolvedModelFile = modelFile;
			resolvedDatasetFile = sampleData;
		} else {
			const zooModel = modelFile as ModelZooSelectionData;
			const platform = resolveZooModelPlatformWithFallback(
				dispatch,
				zooModel,
				soc,
				board,
				runModelOn[0]
			);

			if (!platform) {
				return rejectWithValue(
					'The selected model has no supported platform'
				);
			}

			({
				modelUrl: resolvedModelFile,
				datasetUrl: resolvedDatasetFile
			} = getZooModelPlatformUrls(zooModel, platform));
		}

		try {
			const result = await messenger.sendRequest(
				runCompatibilityCheck,
				{type: 'extension'},
				{
					soc,
					modelFile: resolvedModelFile,
					sampleData: resolvedDatasetFile,
					board
				}
			);

			return result;
		} catch (error) {
			return rejectWithValue(error);
		}
	}
);
