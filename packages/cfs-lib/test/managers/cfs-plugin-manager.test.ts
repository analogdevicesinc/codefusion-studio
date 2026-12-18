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

import { MissingDependencyError } from "../../src/utils/missing-dependency-error.js";
import * as chai from "chai";
import sinon from "sinon";
import { expect } from "chai";
import chaiAsPromised from "chai-as-promised";
import {
	CfsPluginManager,
	type PluginSocContext
} from "../../src/managers/cfs-plugin-manager.js";
import type {
	CfsPluginInfo,
	CfsFeatureScope,
	CfsConfig,
	CfsSocDataModel,
	CfsWorkspace
} from "cfs-types";
import path, { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import fs, { promises as fsp } from "node:fs";
import os from "node:os";
import { CfsDataModelManager } from "../../src/index.js";
import { getHostPlatform } from "../../src/utils/node-utils.js";
import {
	getRequiredConfigPlugins,
	getRequiredWorkspacePlugins
} from "../../src/utils/plugin-requirements.js";

chai.use(chaiAsPromised);

const validateConfigPlugins = (
	manager: CfsPluginManager,
	config: CfsConfig,
	socContext?: PluginSocContext
) =>
	manager.validatePluginAvailability(
		getRequiredConfigPlugins(config),
		socContext
	);

const pluginDirs = [
	path.join(dirname(fileURLToPath(import.meta.url)), "dummyPlugin")
];

const zephyrBaseFixture = path.resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../fixtures/board-dts/zephyr-base"
);

const dataModelDirs = [
	path.resolve(
		fileURLToPath(import.meta.url),
		"../../../../../test-fixtures/cfs-data-model/socs"
	)
];

describe("CfsPluginManager", () => {
	after(async () => {
		const workspacePath = path.resolve("test/test-workspace");
		try {
			if (fs.existsSync(workspacePath)) {
				await fsp.rm(workspacePath, {
					recursive: true,
					force: true
				});
			}
		} catch (error) {
			console.error("Error during afterEach cleanup:", error);
		}
	});

	const dummyWorkspace = {
		workspacePluginId: "com.analog.test.dummy.plugin",
		workspacePluginVersion: "1.0.0",
		workspaceName: "test-workspace",
		location: "./test",
		board: "test-board",
		soc: "test-soc",
		package: "test-package"
	};

	const projects = [
		{
			package: "test-package",
			board: "test-board",
			soc: "test-soc",
			name: "test-project",
			path: "project-test-path/project",
			pluginId: "com.analog.test.dummy.plugin",
			pluginVersion: "1.0.0",
			pluginConfig: {},
			projects: [
				{
					name: "riscv",
					path: "./riscv"
				}
			],
			platformConfig: {
				ProjectName: "riscv",
				Cflags:
					"-fdump-rtl-expand\n-fdump-rtl-dfinish\n-fdump-ipa-cgraph\n-fstack-usage\n-gdwarf-4"
			}
		}
	];

	const dataModelManagerMock = {
		getDataModel: sinon.stub().resolves(undefined)
	} as unknown as CfsDataModelManager;

	it("constructor", () => {
		new CfsPluginManager(dataModelManagerMock, undefined, {
			pluginsCustomSearchPaths: [...pluginDirs, ...dataModelDirs]
		});
	});

	it("loadPlugin", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: [...pluginDirs, ...dataModelDirs] }
		);
		const plugins = await manager.getPluginsInfoList(
			// eslint-disable-next-line @typescript-eslint/no-unused-vars
			(cfsPluginInfo: CfsPluginInfo) => {
				return true;
			}
		);
		await CfsPluginManager.loadPlugin(plugins[0]);
	});

	it("getPluginsInfoList returns plugins sorted alphabetically by name", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: [...pluginDirs, ...dataModelDirs] }
		);

		const result = await manager.getPluginsInfoList();

		// If we have multiple plugins, verify they are sorted
		if (result.length > 1) {
			for (let i = 0; i < result.length - 1; i++) {
				const currentName = result[i].pluginName;
				const nextName = result[i + 1].pluginName;
				const comparisonResult = currentName.localeCompare(nextName);

				expect(comparisonResult).to.be.lessThanOrEqual(
					0,
					`Plugin "${currentName}" should come before or equal to "${nextName}"`
				);
			}
		}
	});

	it("generateWorkspace", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: [...pluginDirs, ...dataModelDirs] }
		);
		await manager.generateWorkspace(dummyWorkspace);
	});

	it("generateWorkspace - projects", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: [...pluginDirs, ...dataModelDirs] }
		);

		await expect(
			manager.generateWorkspace({
				workspacePluginId: "",
				workspacePluginVersion: "",
				workspaceName: "test-workspace",
				location: "./test",
				board: "test-board",
				soc: "test-soc",
				package: "test-package",
				projects: undefined
			})
		).to.be.rejected;
	});

	describe("generateWorkspace - failure", () => {
		let location: string;

		const createManager = () =>
			new CfsPluginManager(dataModelManagerMock, undefined, {
				pluginsCustomSearchPaths: [...pluginDirs, ...dataModelDirs]
			});

		// The workspace itself is generated, the plugin of the project
		// is only looked up afterwards and does not exist.
		const failingWorkspace = (workspaceName: string) => ({
			...dummyWorkspace,
			workspaceName,
			location,
			projects: [
				{
					...projects[0],
					id: "proj",
					isEnabled: true,
					pluginId: "com.nonexistent.plugin"
				}
			]
		});

		beforeEach(async () => {
			location = await fsp.mkdtemp(
				path.join(os.tmpdir(), "cfs-generate-failure-")
			);
		});

		afterEach(async () => {
			await fsp.rm(location, { recursive: true, force: true });
		});

		it("should remove the workspace folder if generating fails", async () => {
			await expect(
				createManager().generateWorkspace(failingWorkspace("failing"))
			).to.be.rejectedWith(MissingDependencyError);

			expect(fs.existsSync(path.join(location, "failing"))).to.be
				.false;
			expect(fs.existsSync(location)).to.be.true;
		});

		it("should keep an existing folder untouched", async () => {
			const existing = path.join(location, "existing");
			await fsp.mkdir(existing);
			await fsp.writeFile(path.join(existing, "keep.txt"), "keep");

			await expect(
				createManager().generateWorkspace(
					failingWorkspace("existing")
				)
			).to.be.rejectedWith("already exists");

			expect(
				await fsp.readFile(path.join(existing, "keep.txt"), "utf8")
			).to.equal("keep");
		});

		it("should keep a dangling symlink untouched", async function () {
			if (process.platform === "win32") this.skip();

			const link = path.join(location, "dangling");
			await fsp.symlink(path.join(location, "nowhere"), link);

			await expect(
				createManager().generateWorkspace(
					failingWorkspace("dangling")
				)
			).to.be.rejectedWith("already exists");

			expect(fs.lstatSync(link).isSymbolicLink()).to.be.true;
		});

		it("should let only one of two concurrent calls generate into the same folder", async () => {
			const workspace = {
				...dummyWorkspace,
				workspaceName: "concurrent",
				location
			};

			const results = await Promise.allSettled([
				createManager().generateWorkspace(workspace),
				createManager().generateWorkspace(workspace)
			]);

			expect(
				results.map((result) => result.status).sort()
			).to.deep.equal(["fulfilled", "rejected"]);
			const rejected = results.find(
				(result) => result.status === "rejected"
			) as PromiseRejectedResult;
			expect(rejected.reason.message).to.contain("already exists");
			expect(
				fs.existsSync(path.join(location, "concurrent", ".cfs")),
				"the output of the successful call should be kept"
			).to.be.true;
		});
	});

	it("generateWorkspace skips configureSystem when the primary core is disabled", async () => {
		const manager = new CfsPluginManager(
			{
				getDataModel: sinon
					.stub()
					.resolves({ Version: "1.0.0", Schema: "1.0.0" })
			} as unknown as CfsDataModelManager,
			undefined,
			{ pluginsCustomSearchPaths: pluginDirs }
		);

		const workspaceName = "test-workspace";
		const tempDir = fs.mkdtempSync(
			path.join(os.tmpdir(), "cfs-workspace-create-")
		);
		const workspacePath = path.join(tempDir, workspaceName);

		const primaryProject = {
			...projects[0],
			id: "primary-project",
			name: "primary-project",
			isPrimary: true,
			isEnabled: false,
			platformConfig: { ProjectName: "primary-project" }
		};

		const configureSystemSpy = sinon.spy();
		const loadPluginStub = sinon
			.stub(CfsPluginManager, "loadPlugin")
			.resolves({
				generateWorkspace: sinon.stub().callsFake(async () => {
					const dotCfsDir = path.join(workspacePath, ".cfs");
					fs.mkdirSync(dotCfsDir, { recursive: true });
					fs.writeFileSync(
						path.join(dotCfsDir, `${workspaceName}.cfsconfig`),
						JSON.stringify({
							Soc: dummyWorkspace.soc,
							Package: dummyWorkspace.package,
							Projects: [
								{
									ProjectId: "primary-project",
									PluginId: primaryProject.pluginId,
									PluginVersion: primaryProject.pluginVersion,
									ExternallyManaged: false
								}
							]
						})
					);
				}),
				generateProject: sinon.spy(),
				configureSystem: configureSystemSpy
			});

		try {
			await manager.generateWorkspace({
				...dummyWorkspace,
				location: tempDir,
				workspaceName,
				projects: [primaryProject]
			});

			expect(configureSystemSpy.called).to.be.false;
		} finally {
			loadPluginStub.restore();
			await fsp.rm(tempDir, { recursive: true, force: true });
		}
	});

	it("generateProject", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: pluginDirs }
		);
		await expect(
			manager.generateProject(
				{
					...dummyWorkspace,
					projects
				},
				projects[0].name
			)
		).not.to.be.rejected;
	});

	it("should reject if project name is not found", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{
				pluginsCustomSearchPaths: pluginDirs
			}
		);
		await expect(
			manager.generateProject(
				{
					...dummyWorkspace,
					projects
				},
				"invalid-project-name"
			)
		).to.be.rejected;
	});

	it("generateProject resolves project by ProjectName and generates into ProjectName folder", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: pluginDirs }
		);

		const generateProjectSpy = sinon.spy();
		const loadPluginStub = sinon
			.stub(CfsPluginManager, "loadPlugin")
			.resolves({
				generateProject: generateProjectSpy
			});

		try {
			// Use ProjectName ("riscv") to look up the project whose
			// display name is "test-project"
			await manager.generateProject(
				{
					...dummyWorkspace,
					projects
				},
				projects[0].platformConfig.ProjectName
			);

			expect(generateProjectSpy.calledOnce).to.be.true;

			const baseDirArg = generateProjectSpy.firstCall
				.args[0] as string;
			const projectArg = generateProjectSpy.firstCall
				.args[1] as (typeof projects)[0];

			// baseDir must end with the ProjectName folder, not the display name
			expect(baseDirArg).to.include(
				projects[0].platformConfig.ProjectName
			);
			expect(baseDirArg).to.not.include(projects[0].name);

			// The correct project should have been selected
			expect(projectArg.name).to.equal(projects[0].name);
		} finally {
			loadPluginStub.restore();
		}
	});

	it("generateProject falls back to project.name when ProjectName is missing", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: pluginDirs }
		);

		const generateProjectSpy = sinon.spy();
		const loadPluginStub = sinon
			.stub(CfsPluginManager, "loadPlugin")
			.resolves({
				generateProject: generateProjectSpy
			});

		const projectsWithoutProjectName = [
			{
				...projects[0],
				platformConfig: {
					Cflags: projects[0].platformConfig.Cflags
					// ProjectName intentionally omitted
				}
			}
		];

		try {
			await manager.generateProject(
				{
					...dummyWorkspace,
					projects: projectsWithoutProjectName
				},
				projectsWithoutProjectName[0].name
			);

			expect(generateProjectSpy.calledOnce).to.be.true;

			const baseDirArg = generateProjectSpy.firstCall
				.args[0] as string;

			// baseDir must use the display name as fallback
			expect(baseDirArg).to.include(
				projectsWithoutProjectName[0].name
			);
		} finally {
			loadPluginStub.restore();
		}
	});

	it("generateProject generates only the selected project with full configuration context", async () => {
		const manager = new CfsPluginManager(
			dataModelManagerMock,
			undefined,
			{ pluginsCustomSearchPaths: pluginDirs }
		);
		const selectedProject = {
			...projects[0],
			id: "selected-project"
		};
		const otherProject = {
			...projects[0],
			id: "other-project",
			name: "other-project",
			platformConfig: { ProjectName: "other-project" }
		};
		const tempDir = fs.mkdtempSync(
			path.join(os.tmpdir(), "cfs-project-create-")
		);
		const workspacePath = path.join(tempDir, "test-workspace");
		const dotCfsDir = path.join(workspacePath, ".cfs");
		fs.mkdirSync(dotCfsDir, { recursive: true });
		fs.writeFileSync(
			path.join(dotCfsDir, "workspace.cfsconfig"),
			JSON.stringify({
				Soc: dummyWorkspace.soc,
				Package: dummyWorkspace.package,
				Projects: [
					{
						ProjectId: "selected-project",
						PluginId: selectedProject.pluginId,
						PluginVersion: selectedProject.pluginVersion
					},
					{
						ProjectId: "other-project",
						PluginId: otherProject.pluginId,
						PluginVersion: otherProject.pluginVersion
					}
				]
			})
		);

		const configGenerationSpy = sinon.spy(
			manager,
			"generateConfigCode"
		);
		const generateCodeStub = sinon.stub().resolves([]);
		const loadPluginStub = sinon
			.stub(CfsPluginManager, "loadPlugin")
			.resolves({
				generateProject: sinon.spy(),
				generateCode: generateCodeStub
			});

		try {
			await manager.generateProject(
				{
					...dummyWorkspace,
					location: tempDir,
					workspaceName: "test-workspace",
					projects: [selectedProject, otherProject]
				},
				selectedProject.name
			);

			expect(generateCodeStub.calledOnce).to.be.true;
			const payload = generateCodeStub.firstCall.args[0] as {
				projectId: string;
				cfsconfig: CfsConfig;
			};
			expect(payload.projectId).to.equal("selected-project");
			expect(
				payload.cfsconfig.Projects.map((project) => project.ProjectId)
			).to.deep.equal(["selected-project", "other-project"]);

			generateCodeStub.resetHistory();
			await manager.generateConfigCode(
				configGenerationSpy.firstCall.args[0],
				workspacePath
			);
			expect(generateCodeStub.calledTwice).to.be.true;
			expect(
				generateCodeStub
					.getCalls()
					.map((call) => call.args[0].projectId)
			).to.deep.equal(["selected-project", "other-project"]);
		} finally {
			loadPluginStub.restore();
			configGenerationSpy.restore();
			await fsp.rm(tempDir, { recursive: true, force: true });
		}
	});

	describe("generateConfigCode() board DTS injection", () => {
		const makeConfig = (boardName?: string): CfsConfig =>
			({
				Soc: "test-soc",
				Package: "test-package",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.dummy.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false,
						PlatformConfig: boardName
							? { ZephyrBoardName: boardName }
							: {}
					}
				]
			}) as unknown as CfsConfig;

		const datamodel = {} as unknown as CfsSocDataModel;

		const runGenerate = async (
			manager: CfsPluginManager,
			config: CfsConfig,
			options?: { zephyrBase?: string }
		) => {
			const generateCodeSpy = sinon.stub().resolves([]);
			const loadPluginStub = sinon
				.stub(CfsPluginManager, "loadPlugin")
				.resolves({ generateCode: generateCodeSpy });

			try {
				await manager.generateConfigCode(
					{ cfsconfig: config, datamodel },
					"./test/test-generate-config",
					options
				);
			} finally {
				loadPluginStub.restore();
			}

			return generateCodeSpy;
		};

		it("injects the parsed board DTS tree into plugin generation", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const spy = await runGenerate(
				manager,
				makeConfig("mappedboard/testsoc/m4"),
				{ zephyrBase: zephyrBaseFixture }
			);

			expect(spy.calledOnce).to.be.true;

			const payload = spy.firstCall.args[0] as {
				boardDts?: unknown;
				boardDtsReturnCode?: string;
			};

			expect(payload.boardDts).to.be.an("object");
			expect(payload.boardDtsReturnCode).to.equal("ok");
			expect(JSON.stringify(payload.boardDts)).to.include(
				"zephyr,mapped-partition"
			);
		});

		it("falls back to the manager's zephyrBase when options omit it", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			manager.zephyrBase = zephyrBaseFixture;
			await manager.getPluginsInfoList();

			const spy = await runGenerate(
				manager,
				makeConfig("mappedboard/testsoc/m4")
			);

			const payload = spy.firstCall.args[0] as {
				boardDtsReturnCode: any;
				boardDts?: unknown;
			};

			expect(payload.boardDts).to.be.an("object");
			expect(payload.boardDtsReturnCode).to.equal("ok");
		});

		it("omits boardDts when the DTS cannot be parsed (missing path fallback)", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const spy = await runGenerate(
				manager,
				makeConfig("mappedboard/testsoc/m4"),
				{ zephyrBase: "/nonexistent-zephyr-base" }
			);

			const payload = spy.firstCall.args[0] as Record<
				string,
				unknown
			>;

			expect("boardDts" in payload).to.be.false;
			expect(payload.boardDtsReturnCode).to.equal("not-found");
		});

		it("omits boardDts when no zephyrBase is available", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const spy = await runGenerate(
				manager,
				makeConfig("mappedboard/testsoc/m4")
			);

			const payload = spy.firstCall.args[0] as Record<
				string,
				unknown
			>;

			expect("boardDts" in payload).to.be.false;
			expect(payload.boardDtsReturnCode).to.equal("not-found");
		});

		it("omits boardDts when the project has no Zephyr board name", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const spy = await runGenerate(manager, makeConfig(), {
				zephyrBase: zephyrBaseFixture
			});

			const payload = spy.firstCall.args[0] as Record<
				string,
				unknown
			>;

			expect("boardDts" in payload).to.be.false;
		});
	});

	describe("validatePluginAvailability() for configs", () => {
		it("should validate successfully when all plugins exist", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.dummy.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Should not throw
			await validateConfigPlugins(manager, config);
		});

		it("should skip externally managed projects", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.dummy.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					},
					{
						ProjectId: "proj2",
						CoreId: "core2",
						PluginId: "com.nonexistent.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: true // Should be skipped
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Should not throw because externally managed project is skipped
			await validateConfigPlugins(manager, config);
		});

		it("should throw MissingDependencyError for single missing plugin", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.nonexistent.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			try {
				await validateConfigPlugins(manager, config);
				expect.fail("Expected MissingDependencyError to be thrown");
			} catch (error) {
				expect(error).to.be.instanceOf(MissingDependencyError);
				const pluginError = error as MissingDependencyError;
				const details = pluginError.details as { plugins: unknown[] };
				expect(details.plugins).to.have.lengthOf(1);
				const plugin0 = details.plugins[0] as Record<string, unknown>;
				expect(plugin0.id).to.equal("com.nonexistent.plugin");
				expect(plugin0.version).to.equal("1.0.0");
				expect(plugin0.availableVersions).to.be.undefined;
			}
		});

		it("should throw MissingDependencyError for multiple missing plugins", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.nonexistent.plugin.one",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					},
					{
						ProjectId: "proj2",
						CoreId: "core2",
						PluginId: "com.nonexistent.plugin.two",
						PluginVersion: "2.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			try {
				await validateConfigPlugins(manager, config);
				expect.fail("Expected MissingDependencyError to be thrown");
			} catch (error) {
				const pluginError = error as MissingDependencyError;
				expect(pluginError).to.be.instanceOf(MissingDependencyError);
				const details = pluginError.details as { plugins: unknown[] };
				expect(details.plugins).to.have.lengthOf(2);
			}
		});

		it("should deduplicate missing plugins", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.nonexistent.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					},
					{
						ProjectId: "proj2",
						CoreId: "core2",
						PluginId: "com.nonexistent.plugin", // Same plugin
						PluginVersion: "1.0.0", // Same version
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			try {
				await validateConfigPlugins(manager, config);
				expect.fail("Expected MissingDependencyError to be thrown");
			} catch (error) {
				expect(error).to.be.instanceOf(MissingDependencyError);
				const pluginError = error as MissingDependencyError;
				// Should only report the plugin once
				const details = pluginError.details as { plugins: unknown[] };
				expect(details.plugins).to.have.lengthOf(1);
				const plugin0 = details.plugins[0] as Record<string, unknown>;
				expect(plugin0.id).to.equal("com.nonexistent.plugin");
			}
		});

		it("should include available versions for wrong version", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.dummy.plugin",
						PluginVersion: "9.9.9", // Wrong version
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			try {
				await validateConfigPlugins(manager, config);
				expect.fail("Expected MissingDependencyError to be thrown");
			} catch (error) {
				const pluginError = error as MissingDependencyError;
				expect(pluginError).to.be.instanceOf(MissingDependencyError);
				const details = pluginError.details as { plugins: unknown[] };
				expect(details.plugins).to.have.lengthOf(1);
				const plugin0 = details.plugins[0] as Record<string, unknown>;
				const availVersions = plugin0.availableVersions as string[];
				expect(availVersions).to.include("1.0.0");
			}
		});

		it("should validate empty projects array successfully", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "TEST_SOC",
				Package: "TEST_PKG",
				Projects: [],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Should not throw for empty projects
			await validateConfigPlugins(manager, config);
		});
	});

	describe("plugin not found errors", () => {
		it("should include available versions when specific version not found", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			// Trigger plugin discovery
			await manager.getPluginsInfoList();

			try {
				await manager.getProperties(
					"com.analog.test.dummy.plugin",
					"9.9.9", // non-existent version
					"workspace" as CfsFeatureScope
				);
				expect.fail("Should have thrown an error");
			} catch (error) {
				const pluginError = error as MissingDependencyError;
				expect(pluginError).to.be.instanceOf(MissingDependencyError);
				const details = pluginError.details as {
					plugins?: unknown[];
				};
				if (details.plugins && details.plugins.length > 0) {
					const plugin0 = details.plugins[0] as Record<
						string,
						unknown
					>;
					expect(plugin0.id).to.equal("com.analog.test.dummy.plugin");
					expect(plugin0.version).to.equal("9.9.9");
					const availVersions = plugin0.availableVersions as string[];
					expect(availVersions).to.include("1.0.0");
				}
			}
		});

		it("should indicate no versions when plugin ID not found", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: pluginDirs }
			);
			// Trigger plugin discovery
			await manager.getPluginsInfoList();

			try {
				await manager.getProperties(
					"com.nonexistent.plugin",
					"1.0.0",
					"workspace" as CfsFeatureScope
				);
				expect.fail("Should have thrown an error");
			} catch (error) {
				const pluginError = error as MissingDependencyError;
				expect(pluginError).to.be.instanceOf(MissingDependencyError);
				const details = pluginError.details as {
					plugins?: unknown[];
				};
				expect(details.plugins).to.have.lengthOf(1);
				const plugin0 = (
					details.plugins as Record<string, unknown>[]
				)[0];
				expect(plugin0.id).to.equal("com.nonexistent.plugin");
				// No versions available for a completely unknown plugin — normalized to undefined
				expect(plugin0.availableVersions).to.be.undefined;
			}
		});
	});

	describe("validatePluginAvailability() for workspaces", () => {
		const socPluginDirs = [
			path.join(
				dirname(fileURLToPath(import.meta.url)),
				"dummyPluginSocAware"
			)
		];

		const createManager = (dirs: string[] = pluginDirs) =>
			new CfsPluginManager(dataModelManagerMock, undefined, {
				pluginsCustomSearchPaths: dirs
			});

		const createProject = (
			overrides: Record<string, unknown> = {}
		) => ({
			id: "proj1",
			name: "proj1",
			isEnabled: true,
			pluginId: "com.analog.test.dummy.plugin",
			pluginVersion: "1.0.0",
			...overrides
		});

		const createWorkspace = (
			projects: Record<string, unknown>[] | undefined,
			overrides: Record<string, unknown> = {}
		) =>
			({
				workspaceName: "test-workspace",
				location: "./test",
				soc: "test-soc",
				package: "test-package",
				projects,
				...overrides
			}) as unknown as CfsWorkspace;

		const validateWorkspace = (
			manager: CfsPluginManager,
			workspace: CfsWorkspace
		) =>
			manager.validatePluginAvailability(
				getRequiredWorkspacePlugins(workspace),
				CfsPluginManager.buildSocContext(
					workspace.soc,
					workspace.package,
					undefined
				)
			);

		const getMissingPlugins = async (
			validation: Promise<void>
		): Promise<Record<string, unknown>[]> => {
			const error = await validation.then(
				() => undefined,
				(e: unknown) => e
			);

			expect(error).to.be.instanceOf(MissingDependencyError);
			const { details, dependencyType } =
				error as MissingDependencyError;
			expect(dependencyType).to.equal("plugin");

			return details.plugins as Record<string, unknown>[];
		};

		it("should pass when all enabled project plugins exist", async () => {
			await validateWorkspace(
				createManager(),
				createWorkspace([createProject()])
			);
		});

		it("should report a plugin that does not exist", async () => {
			const plugins = await getMissingPlugins(
				validateWorkspace(
					createManager(),
					createWorkspace([
						createProject({ pluginId: "com.nonexistent.plugin" })
					])
				)
			);

			expect(plugins).to.deep.equal([
				{
					id: "com.nonexistent.plugin",
					version: "1.0.0",
					availableVersions: undefined
				}
			]);
		});

		it("should report the available versions when the requested version is missing", async () => {
			const plugins = await getMissingPlugins(
				validateWorkspace(
					createManager(),
					createWorkspace([createProject({ pluginVersion: "2.0.0" })])
				)
			);

			expect(plugins).to.deep.equal([
				{
					id: "com.analog.test.dummy.plugin",
					version: "2.0.0",
					availableVersions: ["1.0.0"]
				}
			]);
		});

		it("should report every missing plugin once", async () => {
			const plugins = await getMissingPlugins(
				validateWorkspace(
					createManager(),
					createWorkspace([
						createProject({ id: "a", pluginId: "com.missing.a" }),
						createProject({ id: "b", pluginId: "com.missing.a" }),
						createProject({ id: "c", pluginId: "com.missing.b" }),
						createProject({ id: "d" })
					])
				)
			);

			expect(plugins.map((plugin) => plugin.id)).to.deep.equal([
				"com.missing.a",
				"com.missing.b"
			]);
		});

		it("should report the normalized version of a missing plugin", async () => {
			const plugins = await getMissingPlugins(
				validateWorkspace(
					createManager(),
					createWorkspace([
						createProject({
							pluginId: "com.nonexistent.plugin",
							pluginVersion: "undefined"
						})
					])
				)
			);

			expect(plugins[0].version).to.be.undefined;
		});

		it("should resolve project plugins regardless of the board", async () => {
			await validateWorkspace(
				createManager(socPluginDirs),
				createWorkspace(
					[
						createProject({
							pluginId: "com.analog.test.soc.plugin"
						})
					],
					{
						soc: "max32690",
						package: "WLP",
						board: "a-board-the-plugin-does-not-list"
					}
				)
			);
		});

		it("should report a plugin that does not support the workspace SoC", async () => {
			const plugins = await getMissingPlugins(
				validateWorkspace(
					createManager(socPluginDirs),
					createWorkspace(
						[
							createProject({
								pluginId: "com.analog.test.soc.plugin"
							})
						],
						{ soc: "max32670", package: "TQFN" }
					)
				)
			);

			expect(plugins).to.have.lengthOf(1);
			expect(plugins[0].id).to.equal("com.analog.test.soc.plugin");
		});

		it("should not write anything to disk", async () => {
			const location = await fsp.mkdtemp(
				path.join(os.tmpdir(), "cfs-validate-")
			);

			try {
				await getMissingPlugins(
					validateWorkspace(
						createManager(),
						createWorkspace(
							[createProject({ pluginId: "com.nonexistent.plugin" })],
							{ location }
						)
					)
				);

				expect(fs.readdirSync(location)).to.be.empty;
			} finally {
				await fsp.rm(location, { recursive: true, force: true });
			}
		});
	});

	describe("SoC-aware plugin resolution", () => {
		// Single fixture with multiple supportedSocs entries:
		//   {name: "max32690", board: "EvKit_V1", package: "WLP"}
		//   {name: "max32655", board: "EvKit_V1", package: "WLP"}
		//   {name: "max32690", package: "BGA"}               (no board)
		//   {name: "max32690", board: "EvKit_V1", package: "TQFN"}
		const socPluginDirs = [
			path.join(
				dirname(fileURLToPath(import.meta.url)),
				"dummyPluginSocAware"
			)
		];

		it("should resolve correct plugin when SoC context matches", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);

			const allPlugins = await manager.getPluginsInfoList();
			const socPlugins = allPlugins.filter(
				(p) => p.pluginId === "com.analog.test.soc.plugin"
			);
			expect(socPlugins).to.have.lengthOf(1);

			const config = {
				Soc: "max32690",
				Package: "WLP",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Should succeed: plugin has a supportedSocs entry for max32690
			await validateConfigPlugins(manager, config, {
				name: "max32690",
				package: "WLP"
			});
		});

		it("should reject when SoC context does not match any plugin", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32670",
				Package: "TQFN",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Should throw: no supportedSocs entry for max32670
			try {
				await validateConfigPlugins(manager, config, {
					name: "max32670",
					package: "TQFN"
				});
				expect.fail("Expected MissingDependencyError to be thrown");
			} catch (error) {
				expect(error).to.be.instanceOf(MissingDependencyError);
			}
		});

		it("should not fall back to unfiltered results when SoC is provided", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32670",
				Package: "TQFN",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			try {
				await validateConfigPlugins(manager, config, {
					name: "max32670"
				});
				expect.fail(
					"Expected MissingDependencyError — should not fall back"
				);
			} catch (error) {
				expect(error).to.be.instanceOf(MissingDependencyError);
				const pluginError = error as MissingDependencyError;
				const details = pluginError.details as {
					plugins: unknown[];
				};
				expect(details.plugins).to.have.lengthOf(1);
			}
		});

		it("should match SoC name case-insensitively", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "MAX32690",
				Package: "WLP",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Should succeed with uppercase SoC name
			await validateConfigPlugins(manager, config, {
				name: "MAX32690",
				package: "wlp"
			});
		});

		it("should resolve without SoC context for backward compatibility", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "WLP",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Without SoC context, should resolve (backward compat)
			await validateConfigPlugins(manager, config);
		});

		it("should match a no-board entry when only package is specified", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "BGA",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// The BGA entry has no board — should match with package only
			await validateConfigPlugins(manager, config, {
				name: "max32690",
				package: "BGA"
			});
		});

		it("should match a no-board entry when a board is specified", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "BGA",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// The BGA entry has no board, but it should still match when
			// the context specifies a board
			await validateConfigPlugins(manager, config, {
				name: "max32690",
				package: "BGA",
				board: "EvKit_V1"
			});
		});

		it("should match a board-specified entry when that board is queried", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "TQFN",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// The TQFN entry has board "EvKit_V1" — should match exact board
			await validateConfigPlugins(manager, config, {
				name: "max32690",
				package: "TQFN",
				board: "EvKit_V1"
			});
		});

		it("should match a board-specified entry when board is undefined", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "TQFN",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// The TQFN entry has board "EvKit_V1" — should also match when
			// only the package is specified (board undefined)
			await validateConfigPlugins(manager, config, {
				name: "max32690",
				package: "TQFN"
			});
		});

		it("should match MAX32675C plugin declaring TQFN when LGA is requested", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "MAX32675C",
				Package: "LGA",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.plugin",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// Backward compatibility: LGA request should resolve against TQFN declaration
			await validateConfigPlugins(manager, config, {
				name: "MAX32675C",
				package: "LGA"
			});
		});
	});

	describe("Multi-version SoC-aware plugin resolution", () => {
		// Three versions of the same plugin:
		//   v1.0.0 supports max32690/EvKit_V1/WLP
		//   v1.1.0 supports max32690/EvKit_V1/WLP
		//   v2.0.0 supports max32655/EvKit_V1/WLP
		const multiVersionDirs = [
			path.join(
				dirname(fileURLToPath(import.meta.url)),
				"dummyPluginSocMultiVersion"
			)
		];

		it("should resolve highest compatible version when newest version targets a different SoC", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);

			// v2.0.0 is the globally newest but only supports max32655.
			// For max32690, the resolver should skip v2.0.0 and pick
			// v1.1.0 (highest among the two compatible versions).
			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.multiversion",
				undefined,
				{ name: "max32690", package: "WLP", board: "EvKit_V1" }
			);

			expect(resolved).to.exist;
			expect(resolved?.pluginVersion).to.equal("1.1.0");
		});

		it("should resolve newer version when its SoC context matches", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);

			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.multiversion",
				undefined,
				{ name: "max32655", package: "WLP", board: "EvKit_V1" }
			);

			expect(resolved).to.exist;
			expect(resolved?.pluginVersion).to.equal("2.0.0");
		});

		it("should resolve newest version when no SoC context is provided", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);

			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.multiversion"
			);

			expect(resolved).to.exist;
			expect(resolved?.pluginVersion).to.equal("2.0.0");
		});

		it("should return undefined when no version matches the SoC context", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);

			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.multiversion",
				undefined,
				{ name: "max32670", package: "TQFN" }
			);

			expect(resolved).to.be.undefined;
		});

		it("should resolve via semver range independently of SoC filter", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);

			// Both v1.0.0 and v1.1.0 match the max32690 SoC context.
			// The range ^1.0.0 matches 1.x but not 2.x, so it must
			// pick v1.1.0 — proving the range selects the highest
			// match within the SoC-filtered candidates.
			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.multiversion",
				"^1.0.0",
				{ name: "max32690", package: "WLP", board: "EvKit_V1" }
			);

			expect(resolved).to.exist;
			expect(resolved?.pluginVersion).to.equal("1.1.0");
		});

		it("should validate config with older compatible version", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "WLP",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.multiversion",
						PluginVersion: "1.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// v1.0.0 supports max32690 — should succeed
			await validateConfigPlugins(manager, config, {
				name: "max32690",
				package: "WLP",
				board: "EvKit_V1"
			});
		});

		it("should reject newer version when it does not match SoC context", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: multiVersionDirs }
			);
			await manager.getPluginsInfoList();

			const config = {
				Soc: "max32690",
				Package: "WLP",
				Projects: [
					{
						ProjectId: "proj1",
						CoreId: "core1",
						PluginId: "com.analog.test.soc.multiversion",
						PluginVersion: "2.0.0",
						ExternallyManaged: false
					}
				],
				Pins: [],
				ClockNodes: []
			} as unknown as CfsConfig;

			// v2.0.0 only supports max32655 — should fail for max32690
			try {
				await validateConfigPlugins(manager, config, {
					name: "max32690",
					package: "WLP",
					board: "EvKit_V1"
				});
				expect.fail("Expected MissingDependencyError to be thrown");
			} catch (error) {
				expect(error).to.be.instanceOf(MissingDependencyError);
			}
		});
	});

	describe("Project vs workspace plugin board resolution", () => {
		const socPluginDirs = [
			path.join(
				dirname(fileURLToPath(import.meta.url)),
				"dummyPluginSocAware"
			)
		];

		it("should resolve project plugin regardless of board (board not in context)", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);

			// Project plugin resolution: SoC + package only, no board
			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.plugin",
				undefined,
				{ name: "max32690", package: "WLP" }
			);

			expect(resolved).to.exist;
			expect(resolved?.pluginVersion).to.equal("1.0.0");
		});

		it("should resolve workspace plugin when board matches", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);

			// Workspace plugin resolution: SoC + package + board
			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.plugin",
				undefined,
				{ name: "max32690", package: "WLP", board: "EvKit_V1" }
			);

			expect(resolved).to.exist;
			expect(resolved?.pluginVersion).to.equal("1.0.0");
		});

		it("should NOT resolve workspace plugin when board does not match", async () => {
			const manager = new CfsPluginManager(
				dataModelManagerMock,
				undefined,
				{ pluginsCustomSearchPaths: socPluginDirs }
			);

			// Workspace plugin resolution with wrong board
			const resolved = await manager.resolvePlugin(
				"com.analog.test.soc.plugin",
				undefined,
				{
					name: "max32690",
					package: "WLP",
					board: "NonExistentBoard"
				}
			);

			expect(resolved).to.be.undefined;
		});
	});

	describe("Host platform filtering", () => {
		// Fixtures: five plugin dirs, each with a .cfsplugin.
		// "com.analog.test.hostplatform.plugin" has 3 versions:
		//   v1.0.0 - supportedHostPlatforms: ["windows"]
		//   v2.0.0 - supportedHostPlatforms: ["linux"]
		//   v3.0.0 - supportedHostPlatforms: ["osx"]
		// "com.analog.test.hostplatform.universal" v1.0.0 - no supportedHostPlatforms
		// "com.analog.test.hostplatform.multi" v1.0.0 - supportedHostPlatforms: ["windows","linux"]
		const hostPlatformDirs = [
			path.join(
				dirname(fileURLToPath(import.meta.url)),
				"dummyPluginHostPlatform"
			)
		];

		// Use the real getHostPlatform() so tests are platform-agnostic
		// (no os.platform() stubbing — ESM makes cross-module stubs unreliable).
		const currentPlatform = getHostPlatform();

		// Map platform → expected version for the single-platform plugin
		const platformVersionMap: Record<string, string> = {
			windows: "1.0.0",
			linux: "2.0.0",
			osx: "3.0.0"
		};
		const compatibleVersion = platformVersionMap[currentPlatform];
		const incompatibleVersions = Object.entries(platformVersionMap)
			.filter(([p]) => p !== currentPlatform)
			.map(([, v]) => v);

		// Multi-platform plugin supports windows+linux
		const multiPlatformSupported = ["windows", "linux"].includes(
			currentPlatform
		);

		describe("getPluginsInfoList", () => {
			it("should include plugins matching the current host platform", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const plugins = await manager.getPluginsInfoList();
				const platformPlugin = plugins.find(
					(p) =>
						p.pluginId === "com.analog.test.hostplatform.plugin" &&
						p.pluginVersion === compatibleVersion
				);
				expect(platformPlugin).to.exist;
			});

			it("should exclude plugins not matching the current host platform", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const plugins = await manager.getPluginsInfoList();

				for (const version of incompatibleVersions) {
					const plugin = plugins.find(
						(p) =>
							p.pluginId === "com.analog.test.hostplatform.plugin" &&
							p.pluginVersion === version
					);
					expect(plugin).to.be.undefined;
				}
			});

			it("should include plugins without supportedHostPlatforms (universal)", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const plugins = await manager.getPluginsInfoList();
				const universalPlugin = plugins.find(
					(p) =>
						p.pluginId === "com.analog.test.hostplatform.universal"
				);
				expect(universalPlugin).to.exist;
			});

			it("should include multi-platform plugins when host matches one of the listed platforms", async function () {
				if (!multiPlatformSupported) {
					this.skip();
				}

				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const plugins = await manager.getPluginsInfoList();
				const multiPlugin = plugins.find(
					(p) => p.pluginId === "com.analog.test.hostplatform.multi"
				);
				expect(multiPlugin).to.exist;
			});

			it("should exclude multi-platform plugins when host does not match any", async function () {
				if (multiPlatformSupported) {
					this.skip();
				}

				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const plugins = await manager.getPluginsInfoList();
				const multiPlugin = plugins.find(
					(p) => p.pluginId === "com.analog.test.hostplatform.multi"
				);
				expect(multiPlugin).to.be.undefined;
			});

			it("should return only one version of the single-platform plugin", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const plugins = await manager.getPluginsInfoList();
				const platformPlugins = plugins.filter(
					(p) => p.pluginId === "com.analog.test.hostplatform.plugin"
				);

				expect(platformPlugins).to.have.lengthOf(1);
				expect(platformPlugins[0].pluginVersion).to.equal(
					compatibleVersion
				);
			});
		});

		describe("resolvePlugin (findPluginByVersionOrRange)", () => {
			it("should resolve plugin when version matches current platform", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const resolved = await manager.resolvePlugin(
					"com.analog.test.hostplatform.plugin",
					compatibleVersion
				);
				expect(resolved).to.exist;
				expect(resolved?.pluginVersion).to.equal(compatibleVersion);
			});

			it("should not resolve plugin when version targets a different platform", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				for (const version of incompatibleVersions) {
					const resolved = await manager.resolvePlugin(
						"com.analog.test.hostplatform.plugin",
						version
					);
					expect(resolved).to.be.undefined;
				}
			});

			it("should resolve latest compatible version when no version specified", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				// Only one version is compatible with the current platform
				const resolved = await manager.resolvePlugin(
					"com.analog.test.hostplatform.plugin"
				);
				expect(resolved).to.exist;
				expect(resolved?.pluginVersion).to.equal(compatibleVersion);
			});

			it("should resolve universal plugin regardless of platform", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const resolved = await manager.resolvePlugin(
					"com.analog.test.hostplatform.universal",
					"1.0.0"
				);
				expect(resolved).to.exist;
				expect(resolved?.pluginVersion).to.equal("1.0.0");
			});

			it("should return undefined for multi-platform plugin when host is not listed", async function () {
				if (multiPlatformSupported) {
					this.skip();
				}

				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);

				const resolved = await manager.resolvePlugin(
					"com.analog.test.hostplatform.multi",
					"1.0.0"
				);
				expect(resolved).to.be.undefined;
			});
		});

		describe("getAvailableVersions (via validatePluginAvailability)", () => {
			it("should only list platform-compatible versions", async () => {
				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);
				await manager.getPluginsInfoList();

				const config = {
					Soc: "TEST_SOC",
					Package: "TEST_PKG",
					Projects: [
						{
							ProjectId: "proj1",
							CoreId: "core1",
							PluginId: "com.analog.test.hostplatform.plugin",
							PluginVersion: "9.9.9", // non-existent
							ExternallyManaged: false
						}
					],
					Pins: [],
					ClockNodes: []
				} as unknown as CfsConfig;

				try {
					await validateConfigPlugins(manager, config);
					expect.fail("Expected MissingDependencyError");
				} catch (error) {
					const pluginError = error as MissingDependencyError;
					expect(pluginError).to.be.instanceOf(
						MissingDependencyError
					);
					const details = pluginError.details as {
						plugins: unknown[];
					};
					expect(details.plugins).to.have.lengthOf(1);
					const plugin0 = details.plugins[0] as Record<
						string,
						unknown
					>;
					const availVersions = plugin0.availableVersions as string[];
					expect(availVersions).to.include(compatibleVersion);
					for (const v of incompatibleVersions) {
						expect(availVersions).to.not.include(v);
					}
				}
			});

			it("should report missing when no versions match the platform", async function () {
				if (multiPlatformSupported) {
					this.skip();
				}

				const manager = new CfsPluginManager(
					dataModelManagerMock,
					undefined,
					{
						pluginsCustomSearchPaths: hostPlatformDirs
					}
				);
				await manager.getPluginsInfoList();

				const config = {
					Soc: "TEST_SOC",
					Package: "TEST_PKG",
					Projects: [
						{
							ProjectId: "proj1",
							CoreId: "core1",
							PluginId: "com.analog.test.hostplatform.multi",
							PluginVersion: "1.0.0",
							ExternallyManaged: false
						}
					],
					Pins: [],
					ClockNodes: []
				} as unknown as CfsConfig;

				try {
					await validateConfigPlugins(manager, config);
					expect.fail("Expected MissingDependencyError");
				} catch (error) {
					const pluginError = error as MissingDependencyError;
					expect(pluginError).to.be.instanceOf(
						MissingDependencyError
					);
				}
			});
		});
	});
});
