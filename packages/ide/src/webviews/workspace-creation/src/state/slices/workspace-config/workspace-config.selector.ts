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

import type {ConfigErrors} from '../../../common/types/state';
import {useAppSelector} from '../../store';
import {getWorkspaceDirectory} from '../../../utils/workspace-config';

export const useSelectedSoc = () =>
	useAppSelector(state => state.workspaceConfigReducer.socId);

export const useSelectedBoardPackage = () =>
	useAppSelector(state => state.workspaceConfigReducer.boardPackage);

export const useSelectedCores = () =>
	useAppSelector(state => state.workspaceConfigReducer.cores);

export const useEnabledCores = () => {
	const cores = useAppSelector(
		state => state.workspaceConfigReducer.cores
	);

	return Object.values(cores).filter(core => core.isEnabled);
};

export const useConfiguredCore = (coreId: string) =>
	useAppSelector(state => state.workspaceConfigReducer.cores[coreId]);

export const useConfiguredCores = (coreIds: string[]) =>
	useAppSelector(state =>
		coreIds
			.map(coreId => state.workspaceConfigReducer.cores[coreId])
			.filter(core => Boolean(core))
	);

export const useIsCoreEnabled = (coreId: string) =>
	useAppSelector(
		state => state.workspaceConfigReducer.cores[coreId]?.isEnabled
	);

export const useWorkspaceTemplateType = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.workspaceConfig.templateType
	);

export const useSelectedCoreToConfigId = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.coreToConfigId
	);

export const useWorkspaceTemplate = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.workspaceTemplate
	);

export const useWorkspaceTemplateCoreId = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.workspaceTemplateCoreId
	);
export const useWorkspacePath = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.workspaceConfig.path
	);

export const useWorkspaceName = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.workspaceConfig.name
	);

export const useWorkspaceConfig = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.workspaceConfig
	);

/**
 * Whether the workspace with the current name and location already exists.
 * Only a directory that was checked for the current name and location counts,
 * so the result is never outdated while the name or location changes.
 */
export const useIsExistingWorkspace = () =>
	useAppSelector(state => {
		const {existingWorkspacePath, workspaceConfig} =
			state.workspaceConfigReducer;

		return (
			existingWorkspacePath !== undefined &&
			existingWorkspacePath ===
				getWorkspaceDirectory(
					workspaceConfig.path,
					workspaceConfig.name
				)
		);
	});

export const useConfigurationErrors = (id: keyof ConfigErrors) =>
	useAppSelector(
		state => state.workspaceConfigReducer.configErrors[id]
	);

export const useCorePluginId = (coreId: string) =>
	useAppSelector(
		state => state.workspaceConfigReducer.cores[coreId]?.pluginId
	);

export const useCorePluginVersion = (coreId: string) =>
	useAppSelector(
		state => state.workspaceConfigReducer.cores[coreId]?.pluginVersion
	);

export const useCurrentCoreConfigStep = () =>
	useAppSelector(
		state => state.workspaceConfigReducer.currentCoreConfigStep
	);
