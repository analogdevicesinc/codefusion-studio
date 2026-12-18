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

import type {
	CfsConfig,
	CfsPluginInfo,
	CfsPluginProperty,
	CfsProject,
	CfsSocDataModel,
	CfsWorkspace,
	SocControl,
	CfsFeatureScope,
	CfsWorkspaceGenerationService,
	CfsProjectGenerationService,
	CfsPlugin,
	CfsPropertyProviderService,
	CfsSystemConfigService,
	CfsProjectConfigService,
	CfsCodeGenerationService,
	CfsSocControlsOverrideService,
	CfsMemoryAccessOverrideService
} from "cfs-types";
import { GenericPlugin } from "cfs-plugins-sdk";

import type { CfsPackageManagerProvider } from "cfs-package-manager";
import { CfsDataModelManager } from "../managers/cfs-data-model-manager.js";
import { MissingDependencyError } from "../utils/missing-dependency-error.js";
import {
	normalizePluginVersion,
	type RequiredPlugin
} from "../utils/plugin-requirements.js";
import {
	promises as fs,
	statSync,
	PathLike,
	existsSync,
	readFileSync,
	readdirSync
} from "node:fs";
import path, { dirname } from "node:path";
import { createRequire } from "node:module";
import { getHostPlatform } from "../utils/node-utils.js";
import { findMatchingVersion } from "../utils/semantic-versioning.js";
import { parseBoardDts } from "../utils/board-dts-utils.js";
import { matchesSocEntry } from "../utils/supported-soc-utils.js";
import fg from "fast-glob";

const DEFAULT_WORKSPACE_PLUGIN_ID =
	"com.analog.workspace.default.plugin";

type CodegenPlatformConfig = {
	ZephyrBoardName?: string;
};

interface MissingPluginInfo {
	id: string;
	version: string | undefined;
	availableVersions: string[] | undefined;
}

/**
 * SoC context used to filter plugins to those supporting a specific SoC.
 * When provided, only plugins whose supportedSocs include a matching entry
 * will be considered during resolution. However, if no supportedSocs are defined for a plugin,
 * it will be considered valid for all SoCs.
 */
export interface PluginSocContext {
	name: string;
	package?: string;
	board?: string;
}

interface PluginManagerOptions {
	/**
	 * List of paths to be searched by the plugin manager
	 */
	pluginsCustomSearchPaths?: PathLike[];
}

/**
 * Options for code generation that provide additional
 * context from the host environment.
 */
export interface CodeGenerationOptions {
	/**
	 * The Zephyr base directory path. When provided,
	 * enables automatic detection of board devicetree
	 * properties (e.g. mapped vs fixed flash partitions).
	 */
	zephyrBase?: string;
}

/*
 * The CfsPluginManager is provided by the `cfs-lib` package in
 * CodeFusion Studio and is used to automatically detect installed plugins.
 * It also manages the plugin lifecycle.
 */
export class CfsPluginManager {
	/**
	 * Array of .cfsplugin file contents, one per plugin found
	 */
	private pluginInfo: CfsPluginInfo[] = [];

	/**
	 * Array of directories to search for plugins
	 */
	private searchPaths: PathLike[] = [];

	/**
	 * Package manager provider for retrieving packages, including plugins
	 */
	private pkgManager?: CfsPackageManagerProvider;

	/**
	 * Data model manager for retrieving SoC data models
	 */
	private dataModelManager: CfsDataModelManager;

	/**
	 * Optional Zephyr base directory. When set, enables
	 * board DTS detection for all code generation calls.
	 */
	public zephyrBase?: string;

	/**
	 * Constructor
	 * @param {CfsDataModelManager} dataModelManager - Data model manager for retrieving SoC data models
	 * @param {CfsPackageManagerProvider|undefined} packageManager - Package manager provider
	 * @param {PluginManagerOptions} options - Options for plugins
	 */
	constructor(
		dataModelManager: CfsDataModelManager,
		packageManager: CfsPackageManagerProvider | undefined,
		options?: PluginManagerOptions
	) {
		if (options?.pluginsCustomSearchPaths) {
			const validSearchPaths =
				options.pluginsCustomSearchPaths.filter((dir) => {
					try {
						return existsSync(dir) && statSync(dir).isDirectory();
					} catch (error) {
						console.error(
							`Invalid plugin directory: ${String(dir)}`,
							error
						);
						return false;
					}
				});

			this.searchPaths = validSearchPaths;
		}
		this.pkgManager = packageManager;
		this.dataModelManager = dataModelManager;
	}

	/**
	 * Get info for all found plugins
	 * @param filter - Plugin info filter function
	 * @returns The plugin info for all found plugins
	 */
	public async getPluginsInfoList(
		filter?: (cfsPluginInfo: CfsPluginInfo) => boolean
	): Promise<CfsPluginInfo[]> {
		if (this.pluginInfo.length === 0) {
			await this.refresh();
		}

		const hostPlatform = getHostPlatform();

		let ret: CfsPluginInfo[] = [];

		if (!filter) {
			ret = this.pluginInfo;
		} else {
			for (const i of this.pluginInfo) {
				if (filter(i)) {
					ret.push(i);
				}
			}
		}

		// Exclude plugins that do not support the current host platform
		ret = ret.filter(
			(info) =>
				!info.supportedHostPlatforms ||
				info.supportedHostPlatforms.includes(hostPlatform)
		);

		return new Promise<CfsPluginInfo[]>((resolve) => {
			resolve(
				ret
					.slice()
					.sort((a, b) => a.pluginName.localeCompare(b.pluginName))
			);
		});
	}

	/**
	 * Dynamically load a plugin
	 * @param info - The plugin info for the plugin to load.
	 * @returns The loaded CfsPlugin instance.
	 */
	public static async loadPlugin<T>(
		info: CfsPluginInfo
	): Promise<Partial<T>> {
		return new Promise<Partial<T>>((resolve, reject) => {
			const pluginPath = path.resolve(
				dirname(info.pluginPath),
				"index.cjs"
			);

			if (existsSync(pluginPath)) {
				try {
					const pluginRequire = createRequire(import.meta.url);

					// Clear the require cache for this plugin, so we always import the latest plugin
					const resolvedPath = pluginRequire.resolve(pluginPath);
					if (pluginRequire.cache[resolvedPath]) {
						// eslint-disable-next-line @typescript-eslint/no-dynamic-delete
						delete pluginRequire.cache[resolvedPath];
					}

					const pluginModule = pluginRequire(
						pluginPath
					) as CfsPlugin<T>;

					const instance = new pluginModule(info);

					resolve(instance);
				} catch (error) {
					reject(
						new Error(
							`Failed to load plugin from ${pluginPath}: ${(error as Error).message}`
						)
					);
				}
			} else {
				const instance = new GenericPlugin(
					info
				) as unknown as Partial<T>;

				resolve(instance);
			}
		});
	}

	/**
	 * Resolve the best matching plugin for a given ID, optional
	 * version/range, and optional SoC context.
	 * When no version is provided the highest available version
	 * is returned. Returns undefined when no match is found.
	 * @param pluginId - The plugin ID to resolve
	 * @param versionOrRange - Exact version, semver range, or undefined for latest
	 * @param socContext - Optional SoC context to restrict results
	 * @returns The matching plugin info, or undefined
	 */
	public async resolvePlugin(
		pluginId: string,
		versionOrRange?: string,
		socContext?: PluginSocContext
	): Promise<CfsPluginInfo | undefined> {
		if (this.pluginInfo.length === 0) await this.refresh();

		return this.findPluginByVersionOrRange(
			pluginId,
			versionOrRange,
			socContext
		);
	}

	/**
	 * Validate that all the given plugins are available, without
	 * writing anything to disk.
	 * Throws MissingDependencyError listing every missing plugin.
	 * @param requiredPlugins - The plugin IDs and versions or ranges to resolve
	 * @param socContext - Optional SoC context to restrict plugin resolution
	 */
	public async validatePluginAvailability(
		requiredPlugins: RequiredPlugin[],
		socContext?: PluginSocContext
	): Promise<void> {
		if (this.pluginInfo.length === 0) await this.refresh();

		const missingPlugins = this.findMissingPlugins(
			requiredPlugins,
			socContext
		);

		if (missingPlugins.length > 0) {
			throw new MissingDependencyError("plugin", {
				plugins: missingPlugins
			});
		}
	}

	/**
	 * Find the plugins that cannot be resolved for the given ID and
	 * version or range. Duplicate ID/version pairs are reported once.
	 * @param plugins - The plugin IDs and versions or ranges to resolve
	 * @param socContext - Optional SoC context to restrict plugin resolution
	 * @returns The unresolvable plugins, with the versions that are available
	 */
	private findMissingPlugins(
		plugins: RequiredPlugin[],
		socContext?: PluginSocContext
	): MissingPluginInfo[] {
		const missingPlugins: MissingPluginInfo[] = [];

		for (const { id, version } of plugins) {
			if (this.findPluginByVersionOrRange(id, version, socContext)) {
				continue;
			}

			// Check if already in missing list to avoid duplicates
			const alreadyAdded = missingPlugins.some(
				(p) => p.id === id && p.version === version
			);

			if (!alreadyAdded) {
				const availableVersions = this.getAvailableVersions(
					id,
					socContext
				);

				missingPlugins.push({
					id,
					version,
					availableVersions:
						availableVersions.length > 0
							? availableVersions
							: undefined
				});
			}
		}

		return missingPlugins;
	}

	/**
	 * Get all properties supported by the specified plugin for the given scope.
	 * @param pluginId - The ID of the plugin to retrieve properties from.
	 * @param pluginVersion - The version of the plugin to retrieve properties from.
	 * @param scope - The scope of the properties to retrieve, such as "workspace", "project", "code", or "memory".
	 * @param context - Context the plugin will use to parse defaults and conditions
	 * @param socContext - Optional SoC context to restrict plugin resolution
	 * @returns The properties supported by the plugin.
	 */
	public async getProperties(
		pluginId: string,
		pluginVersion: string,
		scope: CfsFeatureScope,
		context?: Record<string, unknown>,
		socContext?: PluginSocContext
	): Promise<CfsPluginProperty[]> {
		if (this.pluginInfo.length === 0) await this.refresh();

		const pluginInfo = this.findPluginByVersionOrRange(
			pluginId,
			pluginVersion,
			socContext
		);

		if (!pluginInfo) {
			const availableVersions = this.getAvailableVersions(
				pluginId,
				socContext
			);

			throw new MissingDependencyError("plugin", {
				plugins: [
					{
						id: pluginId,
						version: pluginVersion,
						availableVersions:
							availableVersions.length > 0
								? availableVersions
								: undefined
					}
				]
			});
		}

		const pluginData = structuredClone(pluginInfo);

		if (context) {
			context.hostPlatform = getHostPlatform();
		}

		const plugin =
			await CfsPluginManager.loadPlugin<CfsPropertyProviderService>(
				pluginData
			);

		if (typeof plugin.getProperties === "function") {
			return plugin.getProperties(scope, context);
		}

		throw new Error(
			`Plugin ${pluginId} does not provide a property provider service.`
		);
	}

	/**
	 * Get all properties supported by the specified plugin for the given scope.
	 * @param pluginId - The ID of the plugin to retrieve properties from.
	 * @param pluginVersion - The version of the plugin to retrieve properties from.
	 * @param scope - The scope of the properties to retrieve, such as "workspace", "project", "code", or "memory".
	 * @param soc - Soc data used to override controls
	 * @param packageId - Package ID used to restrict plugin resolution
	 * @returns The properties supported by the plugin.
	 */
	public async overrideSocControls(
		pluginId: string,
		pluginVersion: string,
		scope: CfsFeatureScope,
		soc: CfsSocDataModel,
		packageId: string
	): Promise<Record<string, SocControl[]>> {
		if (this.pluginInfo.length === 0) await this.refresh();

		const socContext = CfsPluginManager.buildSocContext(
			soc.Name,
			packageId,
			undefined
		);

		const pluginInfo = this.findPluginByVersionOrRange(
			pluginId,
			pluginVersion,
			socContext
		);

		if (!pluginInfo) {
			const availableVersions = this.getAvailableVersions(
				pluginId,
				socContext
			);
			throw new MissingDependencyError("plugin", {
				plugins: [
					{
						id: pluginId,
						version: pluginVersion,
						availableVersions:
							availableVersions.length > 0
								? availableVersions
								: undefined
					}
				]
			});
		}

		const pluginData = structuredClone(pluginInfo);

		const plugin =
			await CfsPluginManager.loadPlugin<CfsSocControlsOverrideService>(
				pluginData
			);

		if (typeof plugin.overrideControls === "function") {
			return plugin.overrideControls(scope, soc);
		}

		throw new Error(
			`Plugin ${pluginId} does not provide a SoC controls provider service.`
		);
	}

	/**
	 * Retrieves the memory access permissions that need to be overridden
	 * for a specific dataModel and core combination.
	 * @param dataModelName - The name of the data model
	 * @param coreId - The ID of the core
	 * @returns An object mapping plugins to arrays of permissions to override memory access.
	 */
	public async getMemoryAccessOverrides(
		dataModelName: string,
		coreId: string
	) {
		if (this.pluginInfo.length === 0) await this.refresh();

		const overrideTable:
			| Record<string, Record<string, string[] | undefined>>
			| undefined = {};

		for (const info of this.pluginInfo) {
			const pluginData = structuredClone(info);

			const plugin =
				await CfsPluginManager.loadPlugin<CfsMemoryAccessOverrideService>(
					pluginData
				);

			if (typeof plugin.getMemoryAccessOverrides === "function") {
				const result = plugin.getMemoryAccessOverrides(
					dataModelName,
					coreId
				);

				if (!result) continue;

				overrideTable[info.pluginId] = result;
			}
		}

		return overrideTable;
	}
	/**
	 * Generate a workspace using the specified plugin.
	 * If generating fails, the workspace folder is removed again, so no
	 * partial workspace is left behind. The folder is created by this call
	 * before generating, so one that already exists is never touched,
	 * generating into it is rejected.
	 * @param cfsWorkspace - The CfsWorkspace to generate the workspace from
	 */
	public async generateWorkspace(
		cfsWorkspace: CfsWorkspace,
		options?: CodeGenerationOptions
	): Promise<void> {
		let workspacePluginId = cfsWorkspace.workspacePluginId;
		let dataModel: CfsSocDataModel | undefined;
		if (!workspacePluginId) {
			// Use the default workspace plugin if no workspace plugin is specified
			workspacePluginId = DEFAULT_WORKSPACE_PLUGIN_ID;
		}

		const workspacePluginVersion =
			cfsWorkspace.workspacePluginVersion;
		let dataModelLoadError: unknown;

		const socContext = CfsPluginManager.buildSocContext(
			cfsWorkspace.soc,
			cfsWorkspace.package,
			cfsWorkspace.board
		);

		// Project plugins resolve by SoC + package only (board-agnostic)
		const projectSocContext = CfsPluginManager.buildSocContext(
			cfsWorkspace.soc,
			cfsWorkspace.package,
			undefined
		);

		// Generate the workspace
		if (cfsWorkspace.soc && cfsWorkspace.package) {
			const { soc, package: socPackage } = cfsWorkspace;

			try {
				dataModel = await this.dataModelManager.getDataModel(
					soc,
					socPackage
				);
			} catch (error) {
				dataModelLoadError = error;
			}
		}

		const extendedCfsWorkspace = {
			...cfsWorkspace
		};

		if (dataModel) {
			extendedCfsWorkspace.dataModelVersion = dataModel.Version;
			extendedCfsWorkspace.dataModelSchemaVersion = dataModel.Schema;
		}

		const workspaceGenerator =
			await this.getPlugin<CfsWorkspaceGenerationService>(
				workspacePluginId,
				workspacePluginVersion,
				socContext
			);

		if (typeof workspaceGenerator.generateWorkspace !== "function") {
			throw new Error(
				`Plugin ${workspacePluginId} does not provide a workspace generator service.`
			);
		}

		const workspacePath = path.join(
			cfsWorkspace.location,
			cfsWorkspace.workspaceName
		);

		// Reserve the workspace directory. mkdir without `recursive` fails if
		// the path already exists, even as a dangling symlink, and only one
		// of several concurrent calls can create it.
		await fs.mkdir(path.dirname(workspacePath), { recursive: true });
		try {
			await fs.mkdir(workspacePath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "EEXIST") {
				throw new Error(`A folder with this name already exists.`);
			}

			throw error;
		}

		// This call created the folder, so anything in it from here on was
		// generated by this call and is removed again if generating fails.
		try {
			await workspaceGenerator.generateWorkspace(
				extendedCfsWorkspace
			);

			// Look for a .cfsconfig file in the .cfs directory
			const dotCfsDirPath = path.join(workspacePath, ".cfs");
			let cfsConfigPath: string | undefined;
			let cfsConfig: CfsConfig | undefined;
			const files = readdirSync(dotCfsDirPath);
			for (const file of files) {
				if (file.endsWith(".cfsconfig")) {
					cfsConfigPath = path.join(dotCfsDirPath, file);
					const content = readFileSync(
						path.join(dotCfsDirPath, file),
						"utf8"
					);
					cfsConfig = JSON.parse(content) as CfsConfig;
					break;
				}
			}

			if (cfsConfigPath !== undefined && !dataModel) {
				if (dataModelLoadError !== undefined) {
					throw dataModelLoadError;
				}

				throw new Error(
					`Could not generate code. Data model for ${cfsWorkspace.soc} ${cfsWorkspace.package} not found.`
				);
			}

			// System config is tied to the primary core, so only its plugin may
			// patch it. Skip if no project has primary core.
			if (Array.isArray(cfsWorkspace.projects) && cfsConfig) {
				const primaryProject = cfsWorkspace.projects.find(
					(p) => p.isPrimary
				);
				const primaryConfigProject = cfsConfig.Projects.find(
					(p) =>
						primaryProject?.id && p.ProjectId === primaryProject.id
				);

				if (
					primaryProject?.isEnabled &&
					primaryProject.pluginId &&
					!primaryConfigProject?.ExternallyManaged
				) {
					const primaryPluginId = primaryProject.pluginId;
					const primaryPluginVersion = primaryProject.pluginVersion;

					try {
						const primaryPlugin =
							await this.getPlugin<CfsSystemConfigService>(
								primaryPluginId,
								primaryPluginVersion,
								projectSocContext
							);

						if (typeof primaryPlugin.configureSystem === "function") {
							cfsConfig =
								await primaryPlugin.configureSystem(cfsConfig);
						}
					} catch (error) {
						if (error instanceof MissingDependencyError) {
							throw error;
						}
						const message =
							error instanceof Error ? error.message : String(error);
						if (
							message !==
							`Plugin ${primaryPluginId} does not support system configuration service`
						) {
							throw new Error(
								`Failed to apply primary core system configuration for plugin ${primaryPluginId}: ${message}`
							);
						}
					}
				}
			}

			let cfsConfigUpdate = false;

			// Generate all projects
			if (Array.isArray(cfsWorkspace.projects)) {
				for (const project of cfsWorkspace.projects) {
					if (!project.isEnabled) continue;

					const augmentedProject: CfsProject = project as CfsProject;
					augmentedProject.soc = cfsWorkspace.soc;
					augmentedProject.package = cfsWorkspace.package;
					augmentedProject.board = cfsWorkspace.board;

					const projectPlugin = await this.getPlugin<
						CfsProjectConfigService & CfsProjectGenerationService
					>(
						project.pluginId,
						project.pluginVersion,
						projectSocContext
					);

					// Consult plugins for contributions to .cfsconfig
					if (cfsConfig !== undefined) {
						const cfsProjectIndex = cfsConfig.Projects.findIndex(
							(p) => project.id && p.ProjectId === project.id
						);

						if (cfsProjectIndex != -1) {
							if (
								typeof projectPlugin.configureProject === "function"
							) {
								cfsConfig.Projects[cfsProjectIndex] =
									await projectPlugin.configureProject(
										cfsConfig.Soc,
										cfsConfig.Projects[cfsProjectIndex]
									);
								cfsConfigUpdate = true;
							}
						}
					}

					if (typeof projectPlugin.generateProject !== "function") {
						throw new Error(
							`Plugin ${String(project.pluginId)} does not provide a project generator service.`
						);
					}

					await projectPlugin.generateProject(
						path
							.join(
								workspacePath,
								(
									project.platformConfig as
										| { ProjectName?: string }
										| undefined
								)?.ProjectName ??
									project.name ??
									""
							)
							.replace(/\\/g, "/"),
						augmentedProject
					);
				}
			}

			if (cfsConfigPath !== undefined && cfsConfigUpdate) {
				await fs.writeFile(
					cfsConfigPath,
					JSON.stringify(cfsConfig, null, 2),
					"utf-8"
				);
			}

			if (cfsConfig && dataModel) {
				await this.generateConfigCode(
					{ cfsconfig: cfsConfig, datamodel: dataModel },
					workspacePath,
					options
				);
			}
		} catch (error) {
			// Best effort, the original error is the one to report.
			await fs
				.rm(workspacePath, { recursive: true, force: true })
				.catch(() => undefined);

			throw error;
		}
	}

	/**
	 * Generates a project using the project specific plugin
	 * @param cfsWorkspace - The CfsWorkspace that contains the projects
	 * @param projectName - The name of the project that needs to be generated
	 */
	public async generateProject(
		cfsWorkspace: CfsWorkspace,
		projectName: string,
		options?: CodeGenerationOptions
	): Promise<void> {
		const workspacePath = path.join(
			cfsWorkspace.location,
			cfsWorkspace.workspaceName
		);

		const socContext = CfsPluginManager.buildSocContext(
			cfsWorkspace.soc,
			cfsWorkspace.package,
			// We don't pass in board, since project plugins should be agnostic to the board
			undefined
		);

		let projectId: string | undefined;

		if (Array.isArray(cfsWorkspace.projects)) {
			const projectToBeGenerated = cfsWorkspace.projects.find(
				(project) =>
					(
						project.platformConfig as
							| { ProjectName?: string }
							| undefined
					)?.ProjectName === projectName ||
					project.name === projectName
			);

			if (!projectToBeGenerated) {
				throw new Error(
					`Project: ${projectName} was not found in the workspace projects list`
				);
			}

			projectId = projectToBeGenerated.id;

			const projectGenerator =
				await this.getPlugin<CfsProjectGenerationService>(
					projectToBeGenerated.pluginId,
					projectToBeGenerated.pluginVersion,
					socContext
				);

			if (typeof projectGenerator.generateProject !== "function") {
				throw new Error(
					`Plugin ${String(projectToBeGenerated.pluginId)} does not provide a project generator service.`
				);
			}

			await projectGenerator.generateProject(
				path
					.join(
						workspacePath,
						(
							projectToBeGenerated.platformConfig as
								| { ProjectName?: string }
								| undefined
						)?.ProjectName ??
							projectToBeGenerated.name ??
							""
					)
					.replace(/\\/g, "/"),
				projectToBeGenerated as CfsProject
			);
		} else {
			throw new Error(
				"Workspace does not count contain an array of projects"
			);
		}

		// Look for a .cfsconfig file in the .cfs directory
		const dotCfsDirPath = path.join(workspacePath, ".cfs");
		let cfsConfig: CfsConfig | undefined;
		const files = readdirSync(dotCfsDirPath);
		for (const file of files) {
			if (file.endsWith(".cfsconfig")) {
				const content = readFileSync(
					path.join(dotCfsDirPath, file),
					"utf8"
				);
				cfsConfig = JSON.parse(content) as CfsConfig;
				break;
			}
		}

		if (cfsWorkspace.soc && cfsWorkspace.package) {
			const { soc, package: socPackage } = cfsWorkspace;

			const dataModel = await this.dataModelManager.getDataModel(
				soc,
				socPackage,
				cfsConfig?.DataModelVersion
			);

			if (cfsConfig && projectId !== undefined) {
				await this.generateConfigCode(
					{
						cfsconfig: cfsConfig,
						datamodel: dataModel
					},
					workspacePath,
					options,
					projectId
				);
			}
		}
	}

	/**
	 * Generate code using the specified plugin
	 * @param data - The CfsConfig and SoC data model to generate code from
	 * @param baseDir - The base directory to generate code into
	 * @param options - Optional host environment context
	 * @param targetProjectId - Generate only this project while preserving the full configuration context
	 */
	public async generateConfigCode(
		data: {
			cfsconfig: CfsConfig<CodegenPlatformConfig>;
			datamodel: CfsSocDataModel;
		},
		baseDir: string,
		options?: CodeGenerationOptions,
		targetProjectId?: string
	): Promise<string[]> {
		const { cfsconfig } = data;

		const socContext = CfsPluginManager.buildSocContext(
			cfsconfig.Soc,
			cfsconfig.Package,
			// We don't pass in board, since project plugins should be agnostic to the board
			undefined
		);

		const result: string[] = [];

		for (const project of cfsconfig.Projects) {
			if (
				(targetProjectId !== undefined &&
					project.ProjectId !== targetProjectId) ||
				!project.PluginId ||
				!project.PluginVersion ||
				project.ExternallyManaged
			)
				continue;

			const plugin = await this.getPlugin<CfsCodeGenerationService>(
				project.PluginId,
				project.PluginVersion,
				socContext
			);

			if (typeof plugin.generateCode === "function") {
				let boardDts;
				let boardDtsReturnCode;
				const boardName = project.PlatformConfig?.ZephyrBoardName;
				const zephyrBase = options?.zephyrBase ?? this.zephyrBase;
				if (boardName) {
					if (zephyrBase) {
						const parsed = await parseBoardDts(zephyrBase, boardName);
						boardDtsReturnCode = parsed.status;
						if (parsed.status === "ok") {
							boardDts = parsed.tree;
						}
					} else {
						boardDtsReturnCode = "not-found";
					}
				}

				await plugin
					.generateCode(
						{
							...data,
							coreId: project.CoreId,
							projectId: project.ProjectId,
							...(boardDts && { boardDts }),
							...(boardDtsReturnCode && { boardDtsReturnCode })
						},
						baseDir
					)
					.then((generatedFiles) => {
						result.push(...generatedFiles);
					});
			}
		}

		return result;
	}

	private async getPluginPackagePaths(): Promise<string[]> {
		if (!this.pkgManager) {
			return [];
		}

		const pluginPackages =
			await this.pkgManager.getInstalledPackageInfo({
				type: "plugin"
			});

		return pluginPackages.map((pkg) => pkg.path);
	}

	/**
	 * Search the plugin directories for plugins
	 */
	private async refresh() {
		const parsedPlugins: CfsPluginInfo[] = [];
		const allSearchPaths = this.searchPaths.concat(
			await this.getPluginPackagePaths()
		);

		const searchPromises = allSearchPaths.map(async (dir) => {
			try {
				// The pattern ensures we only search for .cfsplugin files
				// either at the root or in the immediate subdirectories of the search path
				return await fg("{.cfsplugin,*/.cfsplugin}", {
					cwd: dir.toString(),
					absolute: true,
					onlyFiles: true
				});
			} catch (error) {
				console.error(
					`CfsPluginManager: Error searching directory ${dir.toString()}: ${(error as Error).message}`
				);
				return [];
			}
		});

		const searchResults = await Promise.all(searchPromises);
		const fileList = searchResults.flat();

		for (const file of fileList) {
			try {
				const info = await CfsPluginManager.loadPluginInfo(file);
				info.pluginPath = file;
				parsedPlugins.push(info);
			} catch (err) {
				console.error(
					`CfsPluginManager: Error parsing ${file}: ${(err as Error).message}`
				);
			}
		}

		this.pluginInfo = parsedPlugins;
	}

	private static async loadPluginInfo(file: PathLike) {
		try {
			const content = await fs.readFile(file, "utf8");
			const json: unknown = JSON.parse(content);
			return json as CfsPluginInfo;
		} catch (error) {
			console.error(
				`CfsPluginManager: Error parsing ${file.toString()}: ${(error as Error).message}`
			);
			throw error;
		}
	}

	private async getPlugin<T>(
		pluginId?: string,
		pluginVersion?: string,
		socContext?: PluginSocContext
	) {
		if (this.pluginInfo.length === 0) await this.refresh();

		if (!pluginId) {
			for (const info of this.pluginInfo) {
				if (
					pluginVersion === "undefined" ||
					!pluginVersion ||
					pluginVersion === info.pluginVersion
				) {
					return CfsPluginManager.loadPlugin<T>(info);
				}
			}
			throw new Error(`Plugin not found in plugin directories`);
		}

		// Use semver-aware version matching (undefined/"undefined" treated as "*" for latest)
		const normalizedVersion = normalizePluginVersion(pluginVersion);

		const pluginInfo = this.findPluginByVersionOrRange(
			pluginId,
			normalizedVersion,
			socContext
		);

		if (pluginInfo) {
			return CfsPluginManager.loadPlugin<T>(pluginInfo);
		}

		const availableVersions = this.getAvailableVersions(
			pluginId,
			socContext
		);
		throw new MissingDependencyError("plugin", {
			plugins: [
				{
					id: pluginId,
					version: normalizedVersion,
					availableVersions:
						availableVersions.length > 0
							? availableVersions
							: undefined
				}
			]
		});
	}

	/**
	 * Find a plugin by ID and version or semver range.
	 * If versionOrRange is undefined, returns the latest version (uses "*" range).
	 * When socContext is provided, only plugins whose supportedSocs include a
	 * matching entry are considered. If no plugin matches the SoC filter,
	 * undefined is returned (no fallback to unfiltered results).
	 * @param pluginId - The plugin ID
	 * @param versionOrRange - Exact version, semver range (e.g., "^1.0.0", "~1.2.0"), or undefined for latest
	 * @param socContext - Optional SoC context to restrict results to plugins supporting a specific SoC
	 * @returns The matching plugin info, or undefined if not found
	 */
	private findPluginByVersionOrRange(
		pluginId: string,
		versionOrRange?: string,
		socContext?: PluginSocContext
	): CfsPluginInfo | undefined {
		const hostPlatform = getHostPlatform();

		let matchingPlugins = this.pluginInfo.filter(
			(info) =>
				info.pluginId === pluginId &&
				(!info.supportedHostPlatforms ||
					info.supportedHostPlatforms.includes(hostPlatform))
		);

		if (matchingPlugins.length === 0) {
			return undefined;
		}

		// When SoC context is provided, filter to plugins supporting that SoC.
		// Plugins without supportedSocs are considered universal (backward compat).
		if (socContext) {
			const socFiltered = matchingPlugins.filter((info) => {
				const socs = info.supportedSocs;

				if (!Array.isArray(socs) || socs.length === 0) {
					return true;
				}

				return socs.some((entry) =>
					matchesSocEntry(entry, socContext)
				);
			});

			if (socFiltered.length > 0) {
				matchingPlugins = socFiltered;
			} else {
				return undefined;
			}
		}

		const availableVersions = matchingPlugins.map(
			(info) => info.pluginVersion
		);

		// Treat undefined as "*" (match any, returns highest)
		const range = versionOrRange ?? "*";
		const matchedVersion = findMatchingVersion(
			range,
			availableVersions
		);

		return matchingPlugins.find(
			(info) => info.pluginVersion === matchedVersion
		);
	}

	/**
	 * Get all available versions for a plugin ID.
	 * @param pluginId - The plugin ID
	 * @returns Array of available version strings
	 */
	private getAvailableVersions(
		pluginId: string,
		socContext?: PluginSocContext
	): string[] {
		const hostPlatform = getHostPlatform();

		return this.pluginInfo
			.filter(
				(info) =>
					info.pluginId === pluginId &&
					(!info.supportedHostPlatforms ||
						info.supportedHostPlatforms.includes(hostPlatform)) &&
					(!socContext ||
						!Array.isArray(info.supportedSocs) ||
						info.supportedSocs.length === 0 ||
						info.supportedSocs.some((entry) =>
							matchesSocEntry(entry, socContext)
						))
			)
			.map((info) => info.pluginVersion);
	}

	/**
	 * Build a PluginSocContext from raw SoC name, package, and board values.
	 * Returns undefined when no SoC name is provided.
	 */
	public static buildSocContext(
		soc: string | undefined,
		pkg: string | undefined,
		board: string | undefined
	): PluginSocContext | undefined {
		return soc
			? {
					name: soc,
					package: pkg ?? undefined,
					board: board ?? undefined
				}
			: undefined;
	}
}
