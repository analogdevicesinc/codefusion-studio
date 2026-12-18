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
import {combineReducers, configureStore} from '@reduxjs/toolkit';
import type {
	Action,
	ThunkAction,
	ThunkDispatch
} from '@reduxjs/toolkit';
import {
	appContextReducer,
	appContextInitialState
} from './slices/app-context/appContext.reducer';
import {gasketsReducer} from './slices/gaskets/gasket.reducer';
import {
	firewallReducer,
	firewallInitialState
} from './slices/firewall/firewall.reducer';
import {
	pinsReducer,
	pinsInitialState
} from './slices/pins/pins.reducer';
import {
	peripheralsReducer,
	peripheralsInitialState
} from './slices/peripherals/peripherals.reducer';
import {
	clockNodesReducer,
	clockNodesInitialState
} from './slices/clock-nodes/clockNodes.reducer';
import {
	type TypedUseSelectorHook,
	useDispatch,
	useSelector
} from 'react-redux';
import type {ConfigOptionsReturn} from '../../../common/api';
import {
	formatPinDictionary,
	formatPeripheralSignalsTargets,
	formatPartitions,
	formatPeripheralAllocations,
	formatSocCoreMemoryBlocks
} from '../utils/json-formatter';
import type {
	ClockNode,
	ClockNodesDictionary,
	ControlCfg,
	Soc
} from '../../../common/types/soc';
import {
	applyPersistedClockNodeConfig,
	applyPersistedPinConfig,
	getDefaultZephelinProfilerConfig
} from '../utils/persistence';
import {
	getPersistenceListenerMiddleware,
	persistedActions
} from './utils/persistence-middleware';
import {computeDefaultValues} from '../utils/compute-register-value';
import {
	getControlsForProjectIds,
	getMemoryAccessOverrides,
	getSocAndCfsconfigData
} from '../utils/api';
import {
	partitionsInitialState,
	partitionsReducer
} from './slices/partitions/partitions.reducer';
import {getCoreMemoryBlocks} from '../utils/memory';
import {type PeripheralConfig} from '../types/peripherals';
import {CONTROL_SCOPES} from '../constants/scopes';
import {sysPlannerDataInit} from '../utils/sys-planner-data-init';
import {
	getPrimaryProjectId,
	initializeConfigDict
} from '../utils/config';
import {
	getDFGPersistenceListenerMiddleware,
	persistedDfgActions
} from './utils/dfg-persistence-middleware';
import {initializeGasketState} from './slices/gaskets/gasket.initializer';
import {
	aiModelReducer,
	type AIModelState
} from './slices/ai-tools/aiModel.reducer';
import {
	persistedAIToolsActions,
	getAiToolsPersistenceListenerMiddleware
} from './utils/ai-tools-persistence-middleware';
import {profilingReducer} from './slices/profiling/profiling.reducer';
import type {ProfilingState} from './slices/profiling/profiling.reducer';
import {
	applicationPackagesReducer,
	setImageFileSizes
} from './slices/application-packages/applicationPackages.reducer';
import {
	getProfilingPersistenceListenerMiddleware,
	getDebouncedProfilingPersistenceListenerMiddleware,
	persistedProfilingActions,
	debouncedProfilingActions
} from './utils/profiling-persistence-middleware';
import {
	getMcubootPersistenceListenerMiddleware,
	persistedMcubootActions
} from './utils/mcuboot-persistence-middleware';
import {
	getFirewallPersistenceListenerMiddleware,
	persistedFirewallActions
} from './utils/firewall-persistence-middleware';
import {
	type ConfiguredProject,
	type Zephelin,
	type ZephelinInterface,
	type ZephelinInterfaceConfig
} from 'cfs-types';
import {initializeMemoryAccessOverrides} from '../utils/memory-access';
import {
	applyPersistedSettings,
	applyPersistedApplicationPackages,
	loadImageFileSizes
} from '../utils/mcuboot-persistence';
import {applyPersistedFirewall} from '../utils/firewall-persistence';
import {
	type ScopesDictionary,
	scopesInitialState,
	scopesReducer
} from './slices/scopes/scopes.reducer';
import {
	buildScopesDictionary,
	type ControlsByProjectScope
} from '../utils/scopes';
import {
	getScopesListenerMiddleware,
	scopedValueActions
} from './utils/scopes-middleware';
import {sruReducer, sruInitialState} from './slices/sru/sru.reducer';
import {
	getSruPersistenceListenerMiddleware,
	persistedSruActions
} from './utils/sru-persistence-middleware';
import {getSruUndoTrackingMiddleware} from './utils/sru-undo-tracking';
import {getSruInputSignals} from '../utils/sru';
import {
	isPbenBidirectionalSource,
	isPinBufferDataSource
} from '../utils/sru-signals';

type ResolvedType<T> = T extends Promise<infer R> ? R : T;

export type Store = ResolvedType<
	ReturnType<typeof getPreloadedStateStore>
>;

export type RootState = ReturnType<
	ResolvedType<ReturnType<typeof getPreloadedStateStore>>['getState']
>;

// The middleware tuple built from `getDefaultMiddleware().prepend(...spreadArrays)`
// loses its precise type when non-tuple arrays are spread in, which degrades the
// store's inferred dispatch type to a plain `Dispatch` that rejects thunks/async
// thunks. Intersecting with `ThunkDispatch` restores the ability to dispatch them.
export type AppDispatch = ResolvedType<
	ReturnType<typeof getPreloadedStateStore>
>['dispatch'] &
	ThunkDispatch<RootState, unknown, Action>;

export type AppThunk<ReturnType = void> = ThunkAction<
	ReturnType,
	RootState,
	unknown,
	Action
>;

export const rootReducer = combineReducers({
	// New slices go here
	appContextReducer,
	pinsReducer,
	peripheralsReducer,
	clockNodesReducer,
	partitionsReducer,
	gasketsReducer,
	firewallReducer,
	sruReducer,
	aiModelReducer,
	profilingReducer,
	applicationPackagesReducer,
	scopesReducer
});

export const useAppSelector: TypedUseSelectorHook<RootState> =
	useSelector;

export const useAppDispatch = () => useDispatch<AppDispatch>();

function computeDefaultClockNodeValues(
	clockNode: ClockNode,
	controls: ControlCfg[]
) {
	/* Work out the default from the reset values of the registers. */
	const defaults: Record<string, string> = computeDefaultValues(
		clockNode.Config ?? {},
		controls
	);

	return defaults;
}

// eslint-disable-next-line max-params
export function configurePreloadedStore(
	soc: Soc,
	persistedConfig?: ConfigOptionsReturn['configOptions'],
	clockControls?: Record<string, ControlCfg[]>,
	scopes?: ScopesDictionary,
	controlsByProjectScope?: ControlsByProjectScope,
	resolvedPluginVersions?: Record<string, string>,
	primaryProjectId = ''
) {
	// Unified initialization for all SoC-related data structures
	sysPlannerDataInit(soc, persistedConfig, resolvedPluginVersions);

	const {
		Pins: persistedPinConfig,
		ClockNodes: persistedClockNodes,
		Projects: persistedCores,
		DFG: persistedDfgConfig
	} = persistedConfig ?? {};

	const peripheralsReducerInitialState = {
		...peripheralsInitialState,
		peripheralSignalsTargets: formatPeripheralSignalsTargets(
			soc,
			persistedPinConfig ?? []
		),
		assignments: persistedCores
			? formatPeripheralAllocations(persistedCores, soc)
			: ({} satisfies Record<string, PeripheralConfig>)
	};

	const pinReducerInitialState = {
		...pinsInitialState,
		...(soc.Packages?.[0].Pins
			? {
					pins: formatPinDictionary(soc.Packages[0])
				}
			: {})
	};

	const gasketsReducerInitialState = initializeGasketState(
		soc,
		persistedDfgConfig
	);

	const clockNodesReducerInitialState = {
		...clockNodesInitialState,
		clockNodes: soc.ClockNodes.reduce<ClockNodesDictionary>(
			(acc, clockNode) => {
				// Use default overrides if available, otherwise compute
				const defaultValues = computeDefaultClockNodeValues(
					clockNode,
					clockControls?.[clockNode.Name] ?? []
				);

				acc[clockNode.Name] = {
					Name: clockNode.Name,
					controlValues: defaultValues,
					initialControlValues: defaultValues
				};

				return acc;
			},
			{}
		),
		activeClockNodeType: undefined,
		clockNodeDetailsTargetNode: undefined,
		clockConfig: soc.Controls.ClockConfig
	};

	const memoryBlocks = getCoreMemoryBlocks();

	const partitionReducerInitialState = {
		...partitionsInitialState,

		partitions: persistedCores
			? formatPartitions(soc, persistedCores, memoryBlocks)
			: []
	};

	if (
		persistedPinConfig &&
		Object.keys(persistedPinConfig).length > 0
	) {
		applyPersistedPinConfig(
			pinReducerInitialState.pins,
			persistedPinConfig,
			persistedCores
		);
	}

	if (
		persistedClockNodes &&
		Object.keys(persistedClockNodes).length > 0
	) {
		applyPersistedClockNodeConfig(
			clockNodesReducerInitialState.clockNodes,
			persistedClockNodes
		);
	}

	const defaultAiToolsState: AIModelState = {
		aiModels:
			persistedConfig?.Projects?.flatMap(p => p.AIModels ?? []).map(
				model => ({
					...model,
					id: crypto.randomUUID()
				})
			) ?? [],
		compatibilityState: {}
	};

	const defaultProfilingState: ProfilingState = {
		zephelin:
			persistedConfig?.Projects?.filter(
				p => p.FirmwarePlatform === 'zephyr'
			).reduce<ProfilingState['zephelin']>((acc, project) => {
				acc[project.ProjectId] = applyProjectProfilingConfig(project);

				return acc;
			}, {}) ?? {},
		errors: {}
	};

	const {mcubootEnableState, signingKeys} = applyPersistedSettings(
		persistedConfig?.Settings
	);

	const persistedApplicationPackages =
		applyPersistedApplicationPackages(
			persistedConfig?.ApplicationPackages
		);

	const persistedSruConnections =
		persistedConfig?.Sru?.Connections ?? {};
	const sruInputSignals = getSruInputSignals();
	const lastRealSignal: Record<string, string> = {};

	for (const [input, source] of Object.entries(
		persistedSruConnections
	)) {
		const sruInput = sruInputSignals[input];

		if (isPbenBidirectionalSource(sruInput, source)) {
			lastRealSignal[input] = source;
		} else if (isPinBufferDataSource(sruInput, source)) {
			lastRealSignal[input] = source;
		}
	}

	const sruReducerInitialState = {
		...sruInitialState,
		modifiedConnections: persistedSruConnections,
		userDescriptions: persistedConfig?.Sru?.UserDescriptions ?? {},
		signalAliases: persistedConfig?.Sru?.SignalAliases ?? {},
		signalInversions: persistedConfig?.Sru?.SignalInversions ?? {},
		lastRealSignal
	};

	return configureStore({
		reducer: rootReducer,
		middleware: getDefaultMiddleware =>
			getDefaultMiddleware().prepend(
				...getScopesListenerMiddleware(
					scopedValueActions,
					soc.Gaskets,
					primaryProjectId
				),
				...getPersistenceListenerMiddleware(persistedActions),
				...getDFGPersistenceListenerMiddleware(persistedDfgActions),
				...getAiToolsPersistenceListenerMiddleware(
					persistedAIToolsActions
				),
				...getProfilingPersistenceListenerMiddleware(
					persistedProfilingActions
				),
				...getDebouncedProfilingPersistenceListenerMiddleware(
					debouncedProfilingActions
				),
				...getMcubootPersistenceListenerMiddleware(
					persistedMcubootActions
				),
				...getFirewallPersistenceListenerMiddleware(
					persistedFirewallActions
				),
				...getSruPersistenceListenerMiddleware(persistedSruActions),
				getSruUndoTrackingMiddleware()
			),
		preloadedState: {
			sruReducer: sruReducerInitialState,
			pinsReducer: pinReducerInitialState,
			peripheralsReducer: peripheralsReducerInitialState,
			appContextReducer: {
				...appContextInitialState,
				configScreen: {
					activeConfiguredSignalId: {}
				},
				mcubootEnableState,
				signingKeys
			},
			clockNodesReducer: clockNodesReducerInitialState,
			partitionsReducer: partitionReducerInitialState,
			gasketsReducer: gasketsReducerInitialState,
			firewallReducer: {
				...firewallInitialState,
				...applyPersistedFirewall(persistedConfig?.FirewallConfig)
			},
			aiModelReducer: defaultAiToolsState,
			profilingReducer: defaultProfilingState,
			applicationPackagesReducer: {
				applicationPackages: persistedApplicationPackages,
				activePackageId: persistedApplicationPackages[0]?.id
			},
			scopesReducer: {
				...scopesInitialState,
				scopes: scopes ?? scopesInitialState.scopes,
				controlsByProjectScope:
					controlsByProjectScope ??
					scopesInitialState.controlsByProjectScope
			}
		}
	});
}

export async function getPreloadedStateStore() {
	const persistedSocData = await getSocAndCfsconfigData();

	const {dataModel, configOptions, resolvedPluginVersions} =
		persistedSocData ?? {};
	const formattedDataModel = formatSocCoreMemoryBlocks(dataModel);

	if (!formattedDataModel || !configOptions) {
		throw new Error(
			'There was an error loading your configuration data.'
		);
	}

	initializeConfigDict(
		configOptions,
		formattedDataModel,
		resolvedPluginVersions
	);

	const primaryCoreId = formattedDataModel?.Cores.find(
		core => core.IsPrimary
	)?.Id;

	const primaryProjectId = getPrimaryProjectId(primaryCoreId) ?? '';

	const clockControls = await getControlsForProjectIds(
		[primaryProjectId],
		CONTROL_SCOPES.CLOCK_CONFIG
	);

	// Fetch overrides for individual projects, for all scopes.
	const controlsByProjectScope = await Object.values(
		CONTROL_SCOPES
	).reduce<Promise<ControlsByProjectScope>>(
		async (previousControlsPromise, controlScope) => {
			const previousControls = await previousControlsPromise;

			const controlsForScope = await Promise.all(
				configOptions.Projects.map(async project => {
					const controlsByGroup =
						controlScope === CONTROL_SCOPES.CLOCK_CONFIG &&
						project.ProjectId === primaryProjectId
							? clockControls
							: await getControlsForProjectIds(
									[project.ProjectId],
									controlScope
								);

					return {
						controlScope,
						projectId: project.ProjectId,
						coreId: project.CoreId,
						controlsByGroup
					};
				})
			);

			return [...previousControls, ...controlsForScope];
		},
		Promise.resolve([])
	);

	// Populate the scope dictionary with configs that include "Scope" field
	const scopes = buildScopesDictionary(
		controlsByProjectScope,
		configOptions,
		formattedDataModel.Gaskets,
		primaryProjectId
	);

	await Promise.allSettled(
		formattedDataModel?.Cores.map(async core => {
			const memoryAccessOverrides = await getMemoryAccessOverrides(
				core.Id
			);

			for (const [key, value] of Object.entries(
				memoryAccessOverrides
			)) {
				configOptions.Projects.filter(
					p => p.PluginId === key && p.CoreId === core.Id
				).forEach(project => {
					initializeMemoryAccessOverrides(project.ProjectId, value);
				});
			}

			return true;
		}) ?? []
	);

	const store = configurePreloadedStore(
		formattedDataModel,
		configOptions,
		clockControls,
		scopes,
		controlsByProjectScope,
		resolvedPluginVersions,
		primaryProjectId
	);

	// Image sizes are not persisted; load them before any screen renders so
	// MCUboot container capacity validation does not depend on the editor.
	store.dispatch(
		setImageFileSizes(
			await loadImageFileSizes(
				store.getState().applicationPackagesReducer
					.applicationPackages
			)
		)
	);

	return store;
}

export function applyProjectProfilingConfig(
	project?: ConfiguredProject
): Partial<Zephelin> {
	return {
		...getDefaultZephelinProfilerConfig(),
		...normalizeZephelinInterface(project?.Profiling?.Zephelin)
	};
}

/**
 * Normalizes a persisted Zephelin config into the object interface form.
 *
 * Older configs stored the interface as a plain string (`Interface: "UART"`)
 * with a sibling top-level `Port`. This converts that legacy shape into the
 * current {@link ZephelinInterfaceConfig} object form, leaving configs that are
 * already in the object form untouched.
 */
function normalizeZephelinInterface(
	zephelin?: Partial<Zephelin>
): Partial<Zephelin> | undefined {
	if (!zephelin) {
		return undefined;
	}

	const legacy = zephelin as Partial<Omit<Zephelin, 'Interface'>> & {
		Interface?: ZephelinInterfaceConfig | ZephelinInterface;
		Port?: string;
	};

	if (typeof legacy.Interface !== 'string') {
		return zephelin;
	}

	const {Port, ...rest} = legacy;
	const normalizedInterface: ZephelinInterfaceConfig =
		legacy.Interface === 'USB'
			? {Type: 'USB'}
			: {Type: 'UART', Port: Port ?? ''};

	return {
		...rest,
		Interface: normalizedInterface
	};
}
