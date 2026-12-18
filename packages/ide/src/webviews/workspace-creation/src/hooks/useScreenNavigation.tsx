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

import {useState} from 'react';
import {setActiveScreen} from '../state/slices/app-context/appContext.reducer';
import {useActiveScreen} from '../state/slices/app-context/appContext.selector';
import {useAppDispatch} from '../state/store';
import {navigationItems} from '../common/constants/navigation';
import {
	useCurrentCoreConfigStep,
	useEnabledCores,
	useIsExistingWorkspace,
	useSelectedBoardPackage,
	useSelectedCores,
	useSelectedCoreToConfigId,
	useSelectedSoc,
	useWorkspaceConfig,
	useWorkspaceTemplate,
	useWorkspaceTemplateCoreId,
	useWorkspaceTemplateType
} from '../state/slices/workspace-config/workspace-config.selector';
import {
	removeSelectedCores,
	setConfigErrors,
	setExistingWorkspacePath,
	setWorkspaceTemplate,
	setCoreConfig,
	setCoreToConfigId,
	setCurrentCoreConfigStep
} from '../state/slices/workspace-config/workspace-config.reducer';
import {
	configErrors,
	ERROR_TYPES
} from '../common/constants/validation-errors';
import {
	LOCAL_STORAGE_CORE_CONFIG,
	LOCAL_STORAGE_CORE_CONFIG_ERRORS
} from '../common/constants/identifiers';
import type {StatePlatformConfig} from '../common/types/state';
import {HOST_EXTENSION} from 'vscode-messenger-common';
import {messenger} from '@common/contexts/MessengerContext';
import {checkDirectoryExists} from '@common/api';
import {createWorkspaceRequest} from '@constants/messages/workspace-creation-messages';
import {
	getWorkspaceDirectory,
	isPathInvalid,
	isWorkspaceNameInvalid
} from '../utils/workspace-config';

const CONTINUE_LABEL = 'Continue';

type CoreConfigDraft = {
	coreId: string;
	pluginId: string;
	pluginVersion: string;
	firmwarePlatform: string;
	platformConfig: StatePlatformConfig;
};

/**
 * Reads the configuration of the core that is being configured. The form keeps
 * it in the local storage until it is applied to the state. A draft of another
 * core is ignored, because the form of the previous core can still be there
 * while the form of the current core is loading.
 *
 * @param coreId - ID of the core that is being configured
 */
function readCoreConfigDraft(coreId: string | undefined) {
	const {coreId: draftCoreId, ...config} = JSON.parse(
		localStorage.getItem(LOCAL_STORAGE_CORE_CONFIG) ?? '{}'
	) as Partial<CoreConfigDraft>;

	if (!coreId || draftCoreId !== coreId) {
		return {config: undefined, hasErrors: false};
	}

	return {
		config: config as Omit<CoreConfigDraft, 'coreId'>,
		hasErrors: Boolean(
			localStorage.getItem(LOCAL_STORAGE_CORE_CONFIG_ERRORS)
		)
	};
}

export default function useScreenNavigation() {
	const dispatch = useAppDispatch();
	const activeScreen = useActiveScreen();
	const selectedWorkspaceCreationPath = useWorkspaceTemplateType();
	const selectedSoc = useSelectedSoc();
	const selectedTemplate = useWorkspaceTemplate();
	const workspaceTemplateCoreId = useWorkspaceTemplateCoreId();
	const {packageId, boardId} = useSelectedBoardPackage();
	const coresDict = useSelectedCores();
	const currentlyConfiguredCoreId = useSelectedCoreToConfigId();
	const enabledCores = useEnabledCores();
	const selectedCoresIds = Object.keys(coresDict);

	const workspaceConfig = useWorkspaceConfig();
	const isExistingWorkspace = useIsExistingWorkspace();
	const currentStep = useCurrentCoreConfigStep();
	const [isCreatingWorkspace, setIsCreatingWorkspace] =
		useState(false);

	const goToNextCoreConfigStep = () => {
		if (currentStep + 1 < enabledCores.length) {
			const nextCore = enabledCores[currentStep + 1];

			dispatch(setCoreToConfigId(nextCore.id));
			dispatch(setCurrentCoreConfigStep(currentStep + 1));
		} else {
			dispatch(setActiveScreen(navigationItems.pathSelection));
		}
	};

	const goToPrevCoreConfigStep = () => {
		if (currentStep > 0) {
			const prevCore = enabledCores[currentStep - 1];

			dispatch(setCoreToConfigId(prevCore.id));
			dispatch(setCurrentCoreConfigStep(currentStep - 1));
		} else {
			dispatch(setActiveScreen(navigationItems.coresSelection));
		}
	};

	const navigationButtonsSpecs: Record<
		string,
		{
			forwardLabel: string;
			forwardAction: () => void;
			isBusy?: boolean;
			backAction?: () => void;
			backLabel?: string;
		}
	> = {
		[navigationItems.socSelection]: {
			forwardLabel: CONTINUE_LABEL,
			forwardAction() {
				if (selectedSoc) {
					dispatch(setActiveScreen(navigationItems.boardSelection));
				} else {
					dispatch(
						setConfigErrors({
							id: configErrors.soc,
							notifications: [ERROR_TYPES.noSelection]
						})
					);
				}
			}
		},
		[navigationItems.boardSelection]: {
			forwardLabel: CONTINUE_LABEL,
			forwardAction() {
				if (packageId) {
					dispatch(setActiveScreen(navigationItems.workspaceOptions));
				} else {
					dispatch(
						setConfigErrors({
							id: configErrors.boardPackage,
							notifications: [ERROR_TYPES.noSelection]
						})
					);
				}
			},
			backAction() {
				dispatch(setActiveScreen(navigationItems.socSelection));
			}
		},
		[navigationItems.workspaceOptions]: {
			forwardLabel: CONTINUE_LABEL,
			forwardAction() {
				// Detect if there has been a change in path from predefined template flow to custom path flow.
				// If there is a change, we reset the cores selection

				if (
					selectedWorkspaceCreationPath === 'custom' &&
					selectedTemplate?.pluginId
				) {
					dispatch(removeSelectedCores(selectedCoresIds));
					dispatch(setWorkspaceTemplate(undefined));

					dispatch(setActiveScreen(navigationItems.coresSelection));
				} else {
					// If the user is changing from custom path to predefined path, we don't reset cores as that will happen on template selection.
					dispatch(
						setActiveScreen(
							selectedWorkspaceCreationPath === 'custom'
								? navigationItems.coresSelection
								: navigationItems.workspaceOptions
						)
					);
				}

				if (selectedWorkspaceCreationPath === 'predefined') {
					const {pluginId, pluginVersion} = selectedTemplate ?? {};

					if (pluginId && pluginVersion) {
						dispatch(setActiveScreen(navigationItems.pathSelection));
					} else {
						dispatch(
							setConfigErrors({
								id: configErrors.multiCoreTemplate,
								notifications: [ERROR_TYPES.noSelection]
							})
						);
					}
				}

				// If the user is changing from custom path to predefined path, we don't reset cores as that will happen on template selection.
			},
			backAction() {
				dispatch(setActiveScreen(navigationItems.boardSelection));
			}
		},
		[navigationItems.coresSelection]: {
			forwardLabel: CONTINUE_LABEL,
			forwardAction() {
				if (enabledCores.length) {
					dispatch(
						setConfigErrors({
							id: configErrors.cores,
							notifications: []
						})
					);

					dispatch(setCoreToConfigId(enabledCores[currentStep].id));
					dispatch(setActiveScreen(navigationItems.coreConfig));
				} else {
					dispatch(
						setConfigErrors({
							id: configErrors.cores,
							notifications: [ERROR_TYPES.noSelection]
						})
					);
				}
			},
			backAction() {
				dispatch(setActiveScreen(navigationItems.workspaceOptions));
				dispatch(setCoreToConfigId(''));
				dispatch(setCurrentCoreConfigStep(0));
			}
		},
		[navigationItems.coreConfig]: {
			forwardLabel: 'Continue',
			backLabel: 'Back',
			forwardAction() {
				const {config, hasErrors} = readCoreConfigDraft(
					currentlyConfiguredCoreId
				);

				if (config && !hasErrors) {
					dispatch(
						setCoreConfig({
							id: currentlyConfiguredCoreId ?? '',
							config
						})
					);

					dispatch(
						setConfigErrors({
							id: configErrors.cores,
							notifications: []
						})
					);

					dispatch(
						setConfigErrors({
							id: configErrors.coreConfig,
							notifications: []
						})
					);
					goToNextCoreConfigStep();
				} else {
					dispatch(
						setConfigErrors({
							id: configErrors.coreConfig,
							notifications: [ERROR_TYPES.noCoreConfig]
						})
					);
				}
			},
			backAction() {
				// Keep what was entered, so that it is still there when coming back.
				// An incomplete configuration is not kept, because it would show the
				// core as configured and would be persisted.
				const {config, hasErrors} = readCoreConfigDraft(
					currentlyConfiguredCoreId
				);

				if (config && !hasErrors) {
					dispatch(
						setCoreConfig({
							id: currentlyConfiguredCoreId ?? '',
							config
						})
					);
				}

				goToPrevCoreConfigStep();
				dispatch(
					setConfigErrors({
						id: configErrors.coreConfig,
						notifications: []
					})
				);
			}
		},
		[navigationItems.pathSelection]: {
			forwardLabel: isCreatingWorkspace
				? 'Creating Workspace...'
				: 'Create Workspace',
			isBusy: isCreatingWorkspace,
			forwardAction() {
				if (isCreatingWorkspace) return;

				const {name: workspaceName, path} = workspaceConfig;

				if (isExistingWorkspace) {
					const workspaceDirectory = getWorkspaceDirectory(
						path,
						workspaceName
					);

					checkDirectoryExists(workspaceDirectory)
						.then(exists =>
							dispatch(
								setExistingWorkspacePath({
									directory: workspaceDirectory,
									exists
								})
							)
						)
						.catch(() =>
							dispatch(
								setExistingWorkspacePath({
									directory: workspaceDirectory,
									exists: false
								})
							)
						);

					return;
				}

				const invalidName = isWorkspaceNameInvalid(workspaceName);
				const invalidPath = isPathInvalid(path);
				const {
					pluginId: workspacePluginId,
					pluginVersion: workspacePluginVersion
				} = selectedTemplate ?? {};

				if (workspaceName && path && !invalidName && !invalidPath) {
					setIsCreatingWorkspace(true);

					messenger
						.sendRequest(createWorkspaceRequest, HOST_EXTENSION, {
							soc: selectedSoc,
							package: packageId,
							workspacePluginId,
							workspacePluginVersion,
							workspaceName,
							location: path,
							board: boardId,
							projects: Object.values(coresDict),
							coreId: workspaceTemplateCoreId
						})
						.catch(error => {
							// Stay disabled on success; the extension opens the new workspace.
							setIsCreatingWorkspace(false);

							dispatch(
								setConfigErrors({
									id: configErrors.workspaceDetails,
									messages: [error.message]
								})
							);
						});
				} else {
					dispatch(
						setConfigErrors({
							id: configErrors.workspaceDetails,
							notifications: [],
							form: {
								isEmptyName: !workspaceName,
								isEmptyPath: !path,
								isInvalidName: invalidName,
								isInvalidPath: invalidPath
							}
						})
					);
				}
			},
			backAction() {
				if (selectedWorkspaceCreationPath === 'custom') {
					dispatch(setActiveScreen(navigationItems.coreConfig));
				} else {
					dispatch(setActiveScreen(navigationItems.workspaceOptions));
				}
			}
		}
	};

	return {
		activeScreen,
		navigationSpecs: navigationButtonsSpecs[activeScreen]
	};
}
