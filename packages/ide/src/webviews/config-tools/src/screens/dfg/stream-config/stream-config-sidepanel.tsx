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

import type {DFGEndpoint} from 'cfs-types';
import {
	Button,
	CfsSuspense,
	Divider,
	DropDown,
	MultiSelect,
	type MultiSelectOption,
	SlidingPanel,
	TextField
} from 'cfs-react-library';
import React, {
	useCallback,
	useEffect,
	useMemo,
	useState
} from 'react';
import DeleteIcon from '../../../../../common/icons/Delete';
import type {ConfigFields} from '../../../../../common/types/soc';
import {CONTROL_SCOPES} from '../../../constants/scopes';
import {
	type DFGStreamUI,
	addNewStream,
	setEditingStream,
	setSelectedGaskets,
	setSelectedStreams,
	updateStream
} from '../../../state/slices/gaskets/gasket.reducer';
import {
	useEditingStream,
	useGasketInputStreamMap,
	useGasketOutputStreamMap,
	useGasketUIProps,
	useStreams
} from '../../../state/slices/gaskets/gasket.selector';
import {useAppDispatch} from '../../../state/store';
import {getControlsForProjectIds} from '../../../utils/api';
import {getProjectInfoList} from '../../../utils/config';
import {
	getGasketDictionary,
	getGasketModel
} from '../../../utils/dfg';
import {DFGControlsView} from '../common/dfg-controls-view';
import {StreamDeleteModal} from '../common/stream-delete-modal';
import styles from './stream-config-sidepanel.module.scss';
import {StreamGroupSelector} from './stream-groups/stream-groups-select';
import {TiedStreamDropdown} from './tied-stream-dropdown';
import {useLocaleContext} from '../../../../../common/contexts/LocaleContext';
import {type TLocaleContext} from '../../../common/types/context';
import {useScopes} from '../../../state/slices/scopes/scopes.selector';
import {type ScopeValidationOptions} from '../../../utils/plugin-options-validation';
import {localizeMessage} from '../../../../../common/utils/localization';
import {
	hasRemovedTiedStreamDependency,
	validateStream
} from '../../../utils/dfg-stream-validator';

export function StreamConfigSidePanel() {
	const i10n: TLocaleContext | undefined = useLocaleContext()?.dfg;
	const activeStream = useEditingStream();
	const gaskets = getGasketModel();
	const streams = useStreams();
	const dispatch = useAppDispatch();
	const gasketUIProps = useGasketUIProps();
	const [
		additionalStreamConfigErrors,
		setAdditionalStreamConfigErrors
	] = useState<Record<string, boolean>>({});
	const hasAdditionalStreamConfigErrors = useMemo(
		() => Object.values(additionalStreamConfigErrors).some(Boolean),
		[additionalStreamConfigErrors]
	);

	// Extract gasket properties
	const sourceGasketProps = activeStream?.Source.Gasket
		? gasketUIProps[activeStream.Source.Gasket]
		: undefined;
	const sourceBufferSizeChoices =
		sourceGasketProps?.OutputBufferSizeChoices ?? [];
	const isSourceEnabled = Boolean(
		activeStream?.Source.Gasket && sourceBufferSizeChoices.length > 1
	);

	const [streamModified, setStreamModified] = useState(false);
	const initialSelectedDestinations =
		activeStream?.Destinations?.map(d => d.Gasket) ?? [];
	const initialSelectedDestinationsCount =
		initialSelectedDestinations.length;

	let streamDestinationsDropdownLabel =
		i10n?.streamConfigSidePanel.selectDestinationDFG;

	if (initialSelectedDestinationsCount === 1) {
		streamDestinationsDropdownLabel =
			i10n?.streamConfigSidePanel.oneDestinationSelected;
	} else if (initialSelectedDestinationsCount > 1) {
		streamDestinationsDropdownLabel =
			i10n?.streamConfigSidePanel.multipleDestinationsSelected?.replace(
				'{destinationsCount}',
				initialSelectedDestinationsCount
			);
	}

	const closeSidePanel = useCallback(() => {
		dispatch(setEditingStream(undefined));
		dispatch(setSelectedStreams([]));
		dispatch(setSelectedGaskets([]));
		setStreamModified(false);
		setAdditionalStreamConfigErrors({});
	}, [dispatch]);

	const [errors, setErrors] = useState<Record<string, string>>({});

	const [
		additionalAvailableInputGaskets,
		setAdditionalAvailableInputGaskets
	] = useState<Set<string>>(new Set());
	const [
		additionalAvailableOutputGaskets,
		setAdditionalAvailableOutputGaskets
	] = useState<Set<string>>(new Set());

	const [streamToDelete, setStreamToDelete] = useState<
		DFGStreamUI | undefined
	>();

	useEffect(() => {
		/**
		 * We don't expect errors to be present in existing streams being edited
		 * as users cannot create new streams with errors.
		 */
		setErrors({});

		if (activeStream === undefined) {
			// Reset additional validation state when the panel closes.
			setAdditionalStreamConfigErrors({});
			setAdditionalAvailableInputGaskets(new Set());
			setAdditionalAvailableOutputGaskets(new Set());
		}
	}, [activeStream]);

	const streamExists = useMemo(
		() =>
			activeStream && streams.find(s => s.Uuid === activeStream.Uuid),
		[activeStream, streams]
	);

	const handleStreamSubmit = useCallback(() => {
		const errors = validateStream(
			activeStream,
			i10n,
			hasAdditionalStreamConfigErrors
		);

		if (
			activeStream &&
			streamExists &&
			hasRemovedTiedStreamDependency(
				streamExists,
				activeStream,
				streams
			)
		) {
			errors['Destinations.Gasket'] =
				i10n?.streamConfigSidePanel.validationErrors.destinationGasketTiedStreamRequired;
		}

		if (activeStream && !Object.keys(errors).length) {
			if (streamExists) {
				dispatch(updateStream({updatedStream: activeStream}));
			} else {
				dispatch(addNewStream(activeStream));
			}

			closeSidePanel();
		} else {
			setErrors(errors);
		}
	}, [
		activeStream,
		streamExists,
		i10n,
		dispatch,
		closeSidePanel,
		hasAdditionalStreamConfigErrors,
		streams
	]);

	const handleAdditionalStreamConfigErrorsChange = useCallback(
		(sectionId: string, hasErrors: boolean) => {
			setAdditionalStreamConfigErrors(prev => {
				if (prev[sectionId] === hasErrors) return prev;

				return {
					...prev,
					[sectionId]: hasErrors
				};
			});
		},
		[]
	);

	const gasketOutputStreamMap = useGasketOutputStreamMap();
	const gasketInputStreamMap = useGasketInputStreamMap();

	const [availableInputGaskets, availableOutputGaskets] =
		useMemo(() => {
			const availableInput: Record<string, boolean> = {};
			const availableOutput: Record<string, boolean> = {};

			for (const gasket of gaskets) {
				const gasketName: string = gasket.Name;
				// Input gasket availability
				const inputUsage =
					gasketInputStreamMap[gasket.Name]?.length ?? 0;
				const isCurrentDestination =
					activeStream?.Destinations?.some(
						dest => dest.Gasket === gasket.Name
					) ?? false;
				const adjustedInputUsage = isCurrentDestination
					? inputUsage - 1
					: inputUsage;
				const naturallyAvailableInput =
					adjustedInputUsage < gasket.InputStreams.length;
				availableInput[gasket.Name] =
					naturallyAvailableInput ||
					additionalAvailableInputGaskets.has(gasketName);

				// Output gasket availability
				const outputUsage =
					gasketOutputStreamMap[gasket.Name]?.length ?? 0;
				const adjustedOutputUsage =
					gasket.Name === activeStream?.Source.Gasket
						? outputUsage - 1
						: outputUsage;
				const naturallyAvailableOutput =
					adjustedOutputUsage < gasket.OutputStreams.length;
				availableOutput[gasket.Name] =
					naturallyAvailableOutput ||
					additionalAvailableOutputGaskets.has(gasketName);
			}

			return [availableInput, availableOutput];
		}, [
			gaskets,
			gasketInputStreamMap,
			gasketOutputStreamMap,
			activeStream?.Source.Gasket,
			activeStream?.Destinations,
			additionalAvailableInputGaskets,
			additionalAvailableOutputGaskets
		]);

	const setValue = useCallback(
		(value: Partial<DFGStreamUI>) => {
			const sourceGasketProps = value.Source?.Gasket
				? gasketUIProps[value.Source.Gasket]
				: undefined;

			const sourceBufferOutputSizeChoices =
				sourceGasketProps?.OutputBufferSizeChoices ?? [];

			// Handle source gasket changes
			if (
				value.Source?.Gasket &&
				value.Source.Gasket !== activeStream?.Source.Gasket
			) {
				value.Source = {
					...activeStream?.Source,
					...value.Source,
					BufferSize:
						sourceBufferOutputSizeChoices.length > 0
							? sourceBufferOutputSizeChoices[0]
							: 0,
					Index: -1,
					Config: {}
				};

				value.StreamId = 0;

				// If we're changing away from a previously selected gasket, mark it as additionally available
				// This is used when we select a different gasket, that is otherwise full, it still needs to be selectable in our dropdown
				if (activeStream?.Source.Gasket) {
					setAdditionalAvailableOutputGaskets(prev =>
						new Set(prev).add(activeStream.Source.Gasket)
					);
				}
			}

			const newStream = {...activeStream, ...value};
			dispatch(setEditingStream(newStream));
			setStreamModified(true);
		},
		[activeStream, dispatch, gasketUIProps]
	);

	const updateDestinations = useCallback(
		(options: MultiSelectOption[]) => {
			// Find gaskets that were removed (previously selected but not in new options)
			const currentDestinationGaskets =
				activeStream?.Destinations?.map(d => d.Gasket) ?? [];
			const newDestinationGaskets = options.map(
				option => option.value
			);
			const removedGaskets = currentDestinationGaskets.filter(
				gasket => !newDestinationGaskets.includes(gasket)
			);

			// Add removed gaskets to additionalAvailableInputGaskets
			if (removedGaskets.length > 0) {
				setAdditionalAvailableInputGaskets(prev => {
					const newSet = new Set(prev);

					removedGaskets.forEach(gasket => newSet.add(gasket));

					return newSet;
				});
			}

			const destinations = options.map(option => {
				if (
					activeStream?.Destinations?.find(
						d => d.Gasket === option.value
					)
				) {
					return {
						...activeStream?.Destinations?.find(
							d => d.Gasket === option.value
						)
					};
				}

				// Create a new destination, prefill with a valid buffersize if the selected gasket has only one choice
				const gasket = option.value;
				const bufferSizeChoices =
					gasketUIProps[gasket]?.InputBufferSizeChoices ?? [];
				// We always default to the first buffer size
				const bufferSize =
					bufferSizeChoices.length > 0 ? bufferSizeChoices[0] : 0;

				return {
					Gasket: option.value,
					Index: 0,
					BufferSize: bufferSize,
					BufferAddress: 0,
					Config: {}
				};
			});

			setValue({Destinations: destinations as DFGEndpoint[]});
		},
		[
			activeStream,
			gasketUIProps,
			setValue,
			setAdditionalAvailableInputGaskets
		]
	);

	const outputStreamConfig = useMemo(() => {
		const streamIndex =
			(streamExists
				? activeStream?.Source.Index
				: gasketOutputStreamMap[activeStream?.Source.Gasket ?? '']
						?.length) ?? 0;

		return getGasketDictionary()[activeStream?.Source.Gasket ?? '']
			?.OutputStreams?.[streamIndex]?.Config;
	}, [
		activeStream?.Source.Gasket,
		activeStream?.Source.Index,
		gasketOutputStreamMap,
		streamExists
	]);

	const inputStreamConfigs = useMemo(
		() =>
			activeStream?.Destinations?.map(dest => {
				const gasket = getGasketDictionary()[dest.Gasket ?? ''];
				const streamIndex =
					(streamExists
						? dest.Index
						: gasketInputStreamMap[
								activeStream?.Destinations?.find(
									d => d.Gasket === dest.Gasket
								)?.Gasket ?? ''
							]?.length) ?? 0;

				return gasket?.InputStreams?.[streamIndex]?.Config;
			}) ?? [],
		[activeStream?.Destinations, gasketInputStreamMap, streamExists]
	);

	const destinationOptions = useMemo(
		() =>
			gaskets
				.filter(g => g.Name && g.Name.trim() !== '') // Filter out empty gasket names
				.map(g => ({
					label: g.Name,
					value: g.Name,
					disabled:
						(g.Name === activeStream?.Source.Gasket && // Filter out the source gasket if it cannot route to itself
							!g.CanRouteToSelf) ||
						!availableInputGaskets[g.Name]
				})),
		[gaskets, availableInputGaskets, activeStream?.Source.Gasket]
	);

	return (
		<SlidingPanel
			title={
				<div className={styles.title}>
					<StreamDeleteModal
						isOpen={Boolean(streamToDelete)}
						stream={streamToDelete}
						onClose={deleted => {
							setStreamToDelete(undefined);
							if (deleted) closeSidePanel();
						}}
					/>
					{streamExists
						? i10n?.streamConfigSidePanel.editStreamTitle
						: i10n?.streamConfigSidePanel.createStreamTitle}
					{streamExists && (
						<Button
							dataTest='delete-stream-button'
							appearance='icon'
							onClick={() => {
								setStreamToDelete(activeStream);
							}}
						>
							<DeleteIcon />
						</Button>
					)}
				</div>
			}
			isMinimised={!activeStream}
			closeSlider={() => {
				closeSidePanel();
			}}
			footer={
				<div className={styles.footer}>
					<Button
						id={
							streamExists
								? 'sidepanel-edit-stream'
								: 'sidepanel-create-stream'
						}
						disabled={
							(!streamExists && !streamModified) ||
							hasAdditionalStreamConfigErrors ||
							Object.keys(errors).length > 0
						}
						onClick={handleStreamSubmit}
					>
						{streamExists
							? i10n?.streamConfigSidePanel.updateButton
							: i10n?.streamConfigSidePanel.createButton}
					</Button>
				</div>
			}
		>
			{activeStream && (
				<div className={styles.streamConfigPanel}>
					<h5>{i10n?.streamConfigSidePanel.streamOptionsTitle}</h5>
					<FieldWithLabel
						label={i10n?.streamConfigSidePanel.sourceLabel}
					>
						<DropDown
							controlId='stream-source'
							currentControlValue={activeStream.Source.Gasket}
							dataTest='stream-source'
							error={errors['Source.Gasket']}
							placeholder={i10n?.selectValuePlaceholder}
							options={gaskets.map(g => ({
								label: g.Name,
								value: g.Name,
								disabled:
									!availableOutputGaskets[g.Name] ||
									(activeStream.Destinations.some(
										destination => destination.Gasket === g.Name
									) &&
										!g.CanRouteToSelf) // Filter out gaskets that cannot route to themselves
							}))}
							onHandleDropdown={e => {
								setValue({
									Source: {
										...activeStream.Source,
										Gasket: e
									}
								});
							}}
						/>
					</FieldWithLabel>
					<FieldWithLabel
						label={i10n?.streamConfigSidePanel.destinationLabel}
					>
						<MultiSelect
							allowClear
							className={styles.fullWidthMultiselect}
							dataTest='stream-destination'
							initialSelectedOptions={initialSelectedDestinations.map(
								d => ({
									label: d,
									value: d
								})
							)}
							error={errors['Destinations.Gasket']}
							options={destinationOptions}
							dropdownText={streamDestinationsDropdownLabel}
							size='lg'
							onSelection={updateDestinations}
						/>
					</FieldWithLabel>
					<FieldWithLabel
						label={i10n?.streamConfigSidePanel.streamDescriptionLabel}
					>
						<TextField
							inputVal={activeStream.Description}
							dataTest='stream-alias'
							placeholder={i10n?.startTypingPlaceholder}
							onInputChange={value => {
								setValue({Description: value});
							}}
						/>
					</FieldWithLabel>
					<Divider />
					<GasketOptionsSection
						name={activeStream.Source.Gasket}
						errors={errors}
						stream={activeStream}
						fieldName='Source'
						isEnabled={isSourceEnabled}
						streamConfig={outputStreamConfig}
						setValue={setValue}
						values={sourceBufferSizeChoices}
						defaultValue={activeStream.Source.BufferSize}
						onHasAdditionalStreamConfigErrors={
							handleAdditionalStreamConfigErrorsChange
						}
					/>
					<Divider />
					{activeStream.Destinations.map((dest, index) => {
						const destinationGasketProps = dest.Gasket
							? gasketUIProps[dest.Gasket]
							: undefined;
						const destinationBufferSizeChoices =
							destinationGasketProps?.InputBufferSizeChoices ?? [];
						const isDestinationEnabled = Boolean(
							dest.Gasket && destinationBufferSizeChoices.length > 1
						);

						return (
							<React.Fragment key={dest.Gasket}>
								<GasketOptionsSection
									name={dest.Gasket}
									errors={errors}
									stream={activeStream}
									fieldName='Destinations'
									defaultValue={dest.BufferSize}
									isEnabled={isDestinationEnabled}
									streamConfig={inputStreamConfigs?.[index]}
									setValue={setValue}
									values={destinationBufferSizeChoices}
									destinationIndex={index}
									onHasAdditionalStreamConfigErrors={
										handleAdditionalStreamConfigErrorsChange
									}
								/>
								<Divider />
							</React.Fragment>
						);
					})}
					<h5>{i10n?.streamConfigSidePanel.groupTitle}</h5>
					<FieldWithLabel
						label={i10n?.streamConfigSidePanel.groupLabel}
					>
						<StreamGroupSelector
							onSelect={groupName => {
								setValue({Group: groupName});
							}}
						/>
					</FieldWithLabel>
				</div>
			)}
		</SlidingPanel>
	);
}

type GasketOptionsSectionProps = Readonly<{
	name?: string;
	fieldName: 'Source' | 'Destinations';
	isEnabled: boolean;
	stream: DFGStreamUI;
	setValue: (value: Partial<DFGStreamUI>) => void;
	values: number[];
	defaultValue: number | undefined;
	errors: Record<string, string>;
	streamConfig?: ConfigFields;
	destinationIndex?: number;
	onHasAdditionalStreamConfigErrors: (
		sectionId: string,
		hasErrors: boolean
	) => void;
}>;

function GasketOptionsSection({
	name,
	stream,
	isEnabled,
	fieldName,
	values,
	setValue,
	errors,
	defaultValue,
	streamConfig,
	destinationIndex = 0,
	onHasAdditionalStreamConfigErrors
}: GasketOptionsSectionProps): React.JSX.Element {
	const i10n: TLocaleContext | undefined = useLocaleContext()?.dfg;
	const scopes = useScopes();

	const setOptions = useCallback(
		(options: Partial<DFGEndpoint>) => {
			if (fieldName === 'Destinations') {
				const updatedDestinations = [...(stream.Destinations ?? [])];
				updatedDestinations[destinationIndex] = {
					...updatedDestinations[destinationIndex],
					...options
				};
				setValue({
					Destinations: updatedDestinations
				});
			} else {
				setValue({
					[fieldName]: {
						...stream[fieldName],
						...options
					}
				});
			}
		},
		[fieldName, setValue, stream, destinationIndex]
	);

	const gasket = getGasketModel().find(g => {
		const endpoint =
			fieldName === 'Source'
				? stream.Source
				: stream.Destinations?.[destinationIndex];

		return g.Name === endpoint?.Gasket;
	});

	/* NOTE: We always want a valid option */
	const getValidControlValue = useCallback(
		(val?: number) => {
			if (!values.length) return undefined;

			if (val !== undefined && values.includes(val)) {
				return val.toString();
			}

			return values[0].toString();
		},
		[values]
	);

	const [currentControlValue, setCurrentControlValue] = useState<
		string | undefined
	>(() => getValidControlValue(defaultValue));

	useEffect(() => {
		setCurrentControlValue(getValidControlValue(defaultValue));
	}, [defaultValue, getValidControlValue]);

	const relatedProjects = useMemo(
		() =>
			getProjectInfoList()?.filter(p =>
				gasket?.AssociatedCore
					? p.CoreId === gasket.AssociatedCore
					: p.IsPrimary
			) ?? [],
		[gasket]
	);

	const relatedProjectIds = useMemo(
		() => relatedProjects.map(project => project.ProjectId),
		[relatedProjects]
	);

	const controlsPrms = useMemo(async () => {
		const ctls = await getControlsForProjectIds(
			relatedProjectIds,
			CONTROL_SCOPES.DFG
		);

		return ctls;
	}, [relatedProjectIds]);

	const formatScopeConflictMessage = useCallback<
		ScopeValidationOptions['formatConflictMessage']
	>(
		({value, conflictingItems}) =>
			localizeMessage(i10n, 'scope-conflict.error', {
				value,
				conflictingItems
			}),
		[i10n]
	);

	const scopeValidation = useMemo<
		ScopeValidationOptions | undefined
	>(() => {
		const project = relatedProjects[0];
		const endpoint =
			fieldName === 'Source'
				? stream.Source
				: stream.Destinations?.[destinationIndex];

		if (
			!project ||
			!endpoint?.Gasket ||
			endpoint.Index === undefined
		) {
			return undefined;
		}

		return {
			scopes,
			controlScope: CONTROL_SCOPES.DFG,
			projectId: project.ProjectId,
			itemId: `${endpoint.Gasket}[${endpoint.Index}]`,
			getConfigPath: controlId =>
				`DFG.Streams.${stream.StreamId}.Endpoints.${endpoint.Gasket}.${endpoint.Index}.Config.${controlId}`,
			formatConflictMessage: formatScopeConflictMessage
		};
	}, [
		destinationIndex,
		fieldName,
		formatScopeConflictMessage,
		relatedProjects,
		scopes,
		stream.Destinations,
		stream.Source,
		stream.StreamId
	]);

	const sectionId = `${fieldName}:${name ?? ''}:${destinationIndex}`;
	const handleHasErrorsChange = useCallback(
		(hasErrors: boolean) => {
			onHasAdditionalStreamConfigErrors(sectionId, hasErrors);
		},
		[onHasAdditionalStreamConfigErrors, sectionId]
	);

	useEffect(
		() => () => {
			onHasAdditionalStreamConfigErrors(sectionId, false);
		},
		[onHasAdditionalStreamConfigErrors, sectionId]
	);

	return (
		<>
			<h5>
				{fieldName === 'Source'
					? i10n?.streamConfigSidePanel.sourceOptionsTitle
					: i10n?.streamConfigSidePanel.destinationOptionsTitle}{' '}
				{fieldName === 'Destinations' ? `(${name})` : ''}
			</h5>
			{gasket?.InputAndOutputBuffersTied &&
				fieldName === 'Source' && (
					<FieldWithLabel
						label={i10n?.streamConfigSidePanel.sourceStreamLabel}
					>
						<TiedStreamDropdown
							gasketName={gasket.Name}
							stream={stream}
							onChange={(value: DFGStreamUI) => {
								const inputIndex =
									value.Destinations.find(
										d => d.Gasket === gasket.Name
									)?.Index ?? -1;
								setValue({
									StreamId: gasket.OutputStreams[inputIndex].Index,
									Source: {
										...stream.Source,
										Index: inputIndex
									}
								});
							}}
						/>
						{errors['Source.TiedStream'] && (
							<div
								data-test='source-stream-error'
								className={styles.errorMessage}
							>
								{errors['Source.TiedStream']}
							</div>
						)}
					</FieldWithLabel>
				)}
			<FieldWithLabel
				label={i10n?.streamConfigSidePanel.bufferSizeLabel}
			>
				<DropDown
					currentControlValue={currentControlValue}
					error={
						errors[
							fieldName === 'Destinations'
								? `${fieldName}.${destinationIndex}.BufferSize`
								: `${fieldName}.BufferSize`
						]
					}
					controlId={fieldName}
					dataTest={`${
						fieldName === 'Source' ? 'Source' : `${name}-Destinations`
					}-buffer-size-selector`}
					isDisabled={!isEnabled}
					options={values.map(size => ({
						label: size.toString(),
						value: size.toString()
					}))}
					onHandleDropdown={(value: string) => {
						setOptions({
							BufferSize: value ? parseInt(value, 10) : undefined
						});
					}}
				/>
			</FieldWithLabel>
			<CfsSuspense>
				<DFGControlsView
					controlsPrms={controlsPrms}
					propertyName={`${gasket?.Name} DFGStreamConfig`}
					fieldName={fieldName}
					gasketName={name}
					data={
						(fieldName === 'Source'
							? stream.Source.Config
							: stream.Destinations?.[destinationIndex]?.Config) ?? {}
					}
					socConfig={streamConfig ?? {}}
					testId={`${fieldName}-${name}-additionalControls`}
					scopeValidation={scopeValidation}
					onHasErrorsChange={handleHasErrorsChange}
					onControlChange={(field, value) => {
						const currentConfig =
							fieldName === 'Source'
								? stream.Source.Config
								: stream.Destinations?.[destinationIndex]?.Config;

						const updatedConfig =
							value === undefined
								? Object.fromEntries(
										Object.entries(currentConfig ?? {}).filter(
											([key]) => key !== field
										)
									)
								: {
										...currentConfig,
										[field]: value
									};

						setOptions({
							Config: updatedConfig
						});
					}}
				/>
			</CfsSuspense>
		</>
	);
}

type FieldWithLabelProps = Readonly<{
	label: string;
	children: React.ReactNode;
}>;

function FieldWithLabel({
	label,
	children
}: FieldWithLabelProps): React.JSX.Element {
	return (
		<div className={styles.fieldWithLabel}>
			<label>{label}</label>
			{children}
		</div>
	);
}
