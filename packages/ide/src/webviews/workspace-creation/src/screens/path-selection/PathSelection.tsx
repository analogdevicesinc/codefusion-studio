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

import {useEffect, useMemo, useState} from 'react';
import debounce from 'lodash.debounce';
import {CheckBox, TextField} from 'cfs-react-library';
import WorkspaceCreationLayout from '../../common/components/WorkspaceCreationLayout';
import BrowseFile from '../core-config/core-config-components/browse-file/BrowseFile';
import NotificationError from '../../components/notification-error/NotificationError';
import {
	useConfigurationErrors,
	useEnabledCores,
	useIsExistingWorkspace,
	useSelectedBoardPackage,
	useSelectedSoc,
	useWorkspaceName,
	useWorkspacePath,
	useWorkspaceTemplate
} from '../../state/slices/workspace-config/workspace-config.selector';

import {useAppDispatch} from '../../state/store';
import {
	setConfigErrors,
	setExistingWorkspacePath,
	setWorkspaceName,
	setWorkspacePath
} from '../../state/slices/workspace-config/workspace-config.reducer';
import {configErrors} from '../../common/constants/validation-errors';
import {getDefaultLocation} from '../../utils/user-default-path';
import {checkDirectoryExists} from '@common/api';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {localizeMessage} from '@common/utils/localization';

import styles from './PathSelection.module.scss';
import {
	getWorkspaceDirectory,
	isPathInvalid,
	isWorkspaceNameInvalid
} from '../../utils/workspace-config';
import {isCypressEnvironment} from '../../../../common/utils/env';

const DEBOUNCE_DELAY = isCypressEnvironment() ? 0 : 250;

function PathSelectionScreen() {
	const dispatch = useAppDispatch();
	const selectedSoc = useSelectedSoc();
	const workspacePath = useWorkspacePath();
	const workspaceName = useWorkspaceName();
	const workspaceTemplate = useWorkspaceTemplate();
	const [isDefaultPath, setIsDefaultPath] = useState(false); // We assume that the user can have a persisted path defined.
	const {boardId, packageId} = useSelectedBoardPackage();
	const userDefaultLocation = getDefaultLocation();

	const l10n = useLocaleContext()?.['path-selection'];
	const workspaceDetailsErrors = useConfigurationErrors(
		'workspaceDetails'
	);
	const {isEmptyName, isEmptyPath, isInvalidName, isInvalidPath} =
		workspaceDetailsErrors.form ?? {};
	// Kept outside of the form errors, which are replaced as a whole by other updates.
	const isExistingWorkspace = useIsExistingWorkspace();
	const enabledCores = useEnabledCores();

	const configuredCores = useMemo(
		() =>
			Object.values(enabledCores)
				.filter(core => core.isEnabled)
				.map(core => core.name),
		[enabledCores]
	);

	const handleNameChange = useMemo(
		() =>
			debounce((name: string) => {
				const invalidName = isWorkspaceNameInvalid(name);

				if (isEmptyName || !invalidName) {
					dispatch(
						setConfigErrors({
							id: configErrors.workspaceDetails,
							notifications: [],
							form: {
								isEmptyName: false,
								isInvalidName: invalidName,
								isEmptyPath,
								isInvalidPath
							}
						})
					);
				} else if (invalidName) {
					dispatch(
						setConfigErrors({
							id: configErrors.workspaceDetails,
							notifications: [],
							form: {
								isEmptyName: false,
								isInvalidName: invalidName,
								isInvalidPath,
								isEmptyPath: false
							}
						})
					);
				}

				dispatch(setWorkspaceName(name));
			}, DEBOUNCE_DELAY),
		[dispatch, isEmptyName, isEmptyPath, isInvalidPath]
	);

	const handlePathChange = useMemo(
		() =>
			debounce((path: string) => {
				const invalidPath = isPathInvalid(path);

				if (isEmptyPath || !invalidPath) {
					dispatch(
						setConfigErrors({
							id: configErrors.workspaceDetails,
							notifications: [],
							form: {
								isEmptyName,
								isEmptyPath: false,
								isInvalidName,
								isInvalidPath: invalidPath
							}
						})
					);
				} else if (invalidPath) {
					dispatch(
						setConfigErrors({
							id: configErrors.workspaceDetails,
							notifications: [],
							form: {
								isEmptyName,
								isEmptyPath: false,
								isInvalidName,
								isInvalidPath: invalidPath
							}
						})
					);
				}

				dispatch(setWorkspacePath(path));
			}, DEBOUNCE_DELAY),
		[dispatch, isEmptyName, isEmptyPath, isInvalidName]
	);

	useEffect(() => {
		// Warn about a workspace that already exists as soon as name and path are valid,
		// so that the user does not find out only when creating the workspace.
		if (
			!workspaceName ||
			!workspacePath ||
			isWorkspaceNameInvalid(workspaceName) ||
			isPathInvalid(workspacePath)
		) {
			dispatch(setExistingWorkspacePath(undefined));

			return undefined;
		}

		let isOutdated = false;

		const workspaceDirectory = getWorkspaceDirectory(
			workspacePath,
			workspaceName
		);

		checkDirectoryExists(workspaceDirectory)
			.then(exists => {
				if (!isOutdated) {
					dispatch(
						setExistingWorkspacePath({
							directory: workspaceDirectory,
							exists
						})
					);
				}
			})
			.catch(() => {
				if (!isOutdated)
					dispatch(
						setExistingWorkspacePath({
							directory: workspaceDirectory,
							exists: false
						})
					);
			});

		return () => {
			isOutdated = true;
		};
	}, [dispatch, workspaceName, workspacePath]);

	useEffect(() => {
		// If the workspace path is empty on mount, set the default path as the workspace path in the document.
		if (!workspacePath) {
			dispatch(setWorkspacePath(userDefaultLocation));
			setIsDefaultPath(true);
		}

		// If the workspace path is populated on mount, check if it matches the default path and set checkbox state accordingly.
		if (workspacePath === userDefaultLocation) {
			setIsDefaultPath(true);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		// Toggling the default path should update the document path.
		if (isDefaultPath) {
			dispatch(setWorkspacePath(userDefaultLocation));
		}
	}, [isDefaultPath, dispatch, userDefaultLocation]);

	return (
		<WorkspaceCreationLayout
			title={l10n?.layout?.title}
			description={l10n?.layout?.description}
		>
			<div className={styles.pathSelectionContainer}>
				<section>
					<h2>{l10n?.summary?.title}</h2>
					<div className={styles.summaryContainer}>
						<p className={styles.summaryItem}>
							<span className={styles.summaryLabel}>
								{l10n?.summary?.soc}
							</span>
							<span
								data-test='confirmation-screen:summary:soc'
								className={styles.summaryValue}
							>
								{selectedSoc}
							</span>
						</p>
						<p className={styles.summaryItem}>
							<span className={styles.summaryLabel}>
								{l10n?.summary?.boardAndPackage}
							</span>
							<span
								data-test='confirmation-screen:summary:board-package'
								className={styles.summaryValue}
							>
								{boardId ? `${boardId} ${packageId}` : packageId}
							</span>
						</p>
						{configuredCores.length > 0 ? (
							<p className={styles.summaryItem}>
								<span className={styles.summaryLabel}>
									{l10n?.summary?.cores}
								</span>
								<span
									data-test='confirmation-screen:summary:cores'
									className={styles.summaryValue}
								>
									{configuredCores.join(
										l10n?.summary?.coresSeparator
									)}
								</span>
							</p>
						) : null}
						{workspaceTemplate ? (
							<p className={styles.summaryItem}>
								<span className={styles.summaryLabel}>
									{l10n?.summary?.template}
								</span>
								<span
									data-test='confirmation-screen:summary:template'
									className={styles.summaryValue}
								>
									{workspaceTemplate.pluginName ??
										workspaceTemplate.pluginId}
								</span>
							</p>
						) : null}
					</div>
				</section>
				<section>
					<h2>{l10n?.details?.title}</h2>
					<NotificationError
						error={workspaceDetailsErrors}
						testId='workspace-details:notification-error'
					/>
					<div className={styles.pathSelectionContainer}>
						<TextField
							dataTest='confirmation-screen:workspace-name:text-field'
							label={l10n?.details?.name}
							placeholder={l10n?.details?.namePlaceholder}
							inputVal={workspaceName}
							error={
								isEmptyName
									? l10n?.details?.nameRequired
									: isInvalidName
										? l10n?.details?.nameInvalid
										: isExistingWorkspace
											? localizeMessage(
													l10n,
													'details.workspaceExists',
													{
														workspaceName
													}
												)
											: undefined
							}
							onInputChange={handleNameChange}
						/>
						<div className={styles.locationInputGroup}>
							<label>{l10n?.details?.location}</label>
							<div className={styles.defaultLocationGroup}>
								<div className={styles.defaultLocationCheckbox}>
									<CheckBox
										dataTest='confirmation-screen:workspace-path:default-location-checkbox'
										checked={isDefaultPath}
										onChange={() => {
											if (!isDefaultPath && isEmptyPath) {
												dispatch(
													setConfigErrors({
														id: configErrors.workspaceDetails,
														notifications: [],
														form: {
															isEmptyName,
															isInvalidName,
															isEmptyPath: false
														}
													})
												);
											} else {
												dispatch(
													setConfigErrors({
														id: configErrors.workspaceDetails,
														notifications: [],
														form: {
															isEmptyName,
															isInvalidName,
															isInvalidPath: false,
															isEmptyPath: false
														}
													})
												);
											}

											setIsDefaultPath(!isDefaultPath);
										}}
									/>
									<span>{l10n?.details?.useDefaultLocation}</span>
								</div>
							</div>
							<BrowseFile
								mode='folder'
								dataTest='confirmation-screen:workspace-path:text-field'
								path={workspacePath}
								isDisabled={isDefaultPath}
								error={
									isEmptyPath && !isDefaultPath
										? l10n?.details?.pathRequired
										: !isDefaultPath && isInvalidPath
											? l10n?.details?.pathInvalid
											: undefined
								}
								onPathChange={handlePathChange}
							/>
						</div>
					</div>
				</section>
			</div>
		</WorkspaceCreationLayout>
	);
}

export default PathSelectionScreen;
