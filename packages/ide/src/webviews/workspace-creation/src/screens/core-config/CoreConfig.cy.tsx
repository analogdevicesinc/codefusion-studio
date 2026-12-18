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

// Must be imported first: installs the messenger mock before the
// webview modules request their startup data.
import {setupWorkspaceCreationMock} from '../../test-utils/messenger-mocks';
import {NO_RESPONSE} from '@common/test-utils/messenger-mock';
import {
	getPluginPropertiesRequest,
	getPluginsRequest
} from '@constants/messages/workspace-creation-messages';
import {store} from '../../state/store';
import {setActiveScreen} from '../../state/slices/app-context/appContext.reducer';
import {navigationItems} from '../../common/constants/navigation';
import {
	setCoreConfig,
	setCoresInitialState,
	setCurrentCoreConfigStep,
	setCoreToConfigId,
	setSelectedBoardPackage,
	setSelectedSoc,
	toggleCoreEnabled
} from '../../state/slices/workspace-config/workspace-config.reducer';
import WrkspFooter from '../../components/WrkspFooter/WrkspFooter';
import CoreConfig from './CoreConfig';

const mockedPlugins = [
	{
		pluginId: 'MAX32690_zephyr.plugin',
		pluginName: 'MAX32690_zephyr.plugin',
		pluginPath: '',
		pluginDescription: '',
		pluginVersion: '1.0.0',
		pluginApiVersion: 0,
		minConfigSchema: 0,
		maxConfigSchema: 0,
		author: '',
		supportedSocs: [
			{
				name: 'MAX32690',
				dataModel: 'max32690-wlp.json',
				board: 'AD-APARD32690-SL',
				package: 'wlp',
				cores: ['CM4']
			}
		],
		firmwarePlatform: 'zephyr',
		features: [],
		properties: {
			project: [
				{
					category: 'Project Settings',
					default: 'CM4',
					id: 'ProjectName',
					name: 'Project Name',
					readonly: false,
					required: true,
					type: 'string'
				},
				{
					category: 'Build Settings',
					default: 'ninja',
					enum: [],
					id: 'BuildSystem',
					name: 'Build System',
					placeholder: '',
					required: true,
					type: 'array'
				},
				{
					default: 'max32690evkit/max32690/m4',
					id: 'ZephyrBoardName',
					name: 'Zephyr Board Name',
					placeholder: '',
					required: true,
					type: 'string'
				},
				{
					default:
						'# Build for debug (no optimizations) by default\nCONFIG_DEBUG=y\nCONFIG_NO_OPTIMIZATIONS=y\n\n# Enable thread awareness when debugging\nCONFIG_THREAD_NAME=y\nCONFIG_DEBUG_THREAD_INFO=y\nCONFIG_THREAD_ANALYZER=y\n',
					id: 'KConfigFlags',
					name: 'Zephyr KConfig Flags',
					placeholder: '',
					required: false,
					type: 'textarea'
				},
				{
					default:
						'# Include compiler flags to enable source navigation with ELF File Explorer\nzephyr_cc_option(-fstack-usage)\nzephyr_cc_option(-fdump-ipa-cgraph)\nzephyr_cc_option(-gdwarf-4)\n',
					id: 'CMakeArgs',
					name: 'Zephyr Additional CMake Arguments',
					placeholder: '',
					required: false,
					type: 'textarea'
				}
			]
		},
		configOverrides: []
	},
	{
		pluginId: 'MAX32690_Baremetal.plugin',
		pluginName: 'MAX32690_Baremetal.plugin',
		pluginPath: '',
		pluginDescription: '',
		pluginVersion: '1.0.0',
		pluginApiVersion: 0,
		minConfigSchema: 0,
		maxConfigSchema: 0,
		author: '',
		supportedSocs: [
			{
				name: 'MAX32690',
				dataModel: '',
				board: '',
				package: 'wlp'
			}
		],
		firmwarePlatform: 'baremetal',
		features: [],
		properties: {project: []},
		configOverrides: []
	},
	{
		pluginId: 'MAX32690_MSDK.plugin',
		pluginName: 'MAX32690_MSDK.plugin',
		pluginPath: '',
		pluginDescription: '',
		pluginVersion: '1.0.0',
		pluginApiVersion: 0,
		minConfigSchema: 0,
		maxConfigSchema: 0,
		author: '',
		supportedSocs: [
			{
				name: 'MAX32690',
				dataModel: '',
				board: '',
				package: 'wlp',
				cores: ['RV']
			}
		],
		firmwarePlatform: 'baremetal',
		features: [],
		properties: {project: []},
		configOverrides: []
	}
];

// Two versions of the same plugin where only v1.0.0 supports wlp
const multiVersionPlugins = [
	{
		pluginId: 'MAX32690_MultiVer.plugin',
		pluginName: 'MAX32690 Multi-Version v1',
		pluginPath: '',
		pluginDescription: 'Older version supporting wlp',
		pluginVersion: '1.0.0',
		pluginApiVersion: 0,
		minConfigSchema: 0,
		maxConfigSchema: 0,
		author: '',
		supportedSocs: [
			{
				name: 'MAX32690',
				board: 'AD-APARD32690-SL',
				package: 'wlp'
			}
		],
		firmwarePlatform: 'zephyr',
		features: [],
		properties: {project: []},
		configOverrides: []
	},
	{
		pluginId: 'MAX32690_MultiVer.plugin',
		pluginName: 'MAX32690 Multi-Version v2',
		pluginPath: '',
		pluginDescription: 'Newer version supporting tqfn only',
		pluginVersion: '2.0.0',
		pluginApiVersion: 0,
		minConfigSchema: 0,
		maxConfigSchema: 0,
		author: '',
		supportedSocs: [
			{
				name: 'MAX32690',
				board: 'EvKit_V1',
				package: 'tqfn'
			}
		],
		firmwarePlatform: 'zephyr',
		features: [],
		properties: {project: []},
		configOverrides: []
	}
];

const mockedPluginProperties = [
	{
		id: 'ProjectName',
		name: 'Project Name',
		category: 'Project Settings',
		default: '',
		type: 'string',
		required: true,
		readonly: false
	},
	{
		id: 'BuildSystem',
		name: 'Build System',
		category: 'Build Settings',
		default: 'ninja',
		placeholder: '',
		type: 'array',
		enum: [
			{
				value: 'ninja',
				label: 'Ninja'
			},
			{
				value: 'make',
				label: 'Make'
			}
		],
		required: true
	},
	{
		id: 'ZephyrBoardName',
		name: 'Zephyr Board Name',
		default: '',
		placeholder: '',
		type: 'string',
		required: true
	},
	{
		id: 'KConfigFlags',
		name: 'Zephyr KConfig Flags',
		default:
			'# Build for debug (no optimizations) by default\nCONFIG_DEBUG=y\nCONFIG_NO_OPTIMIZATIONS=y\n\n# Enable thread awareness when debugging\nCONFIG_THREAD_NAME=y\nCONFIG_DEBUG_THREAD_INFO=y\nCONFIG_THREAD_ANALYZER=y\n',
		placeholder: '',
		type: 'textarea',
		required: false
	},
	{
		id: 'EnableCoreDump',
		name: 'Enable Core Dump',
		default: 'true',
		type: 'boolean',
		required: false,
		condition: ''
	},
	{
		id: 'CMakeArgs',
		name: 'Zephyr Additional CMake Arguments',
		default:
			'# Include compiler flags to enable source navigation with ELF File Explorer\nzephyr_cc_option(-fstack-usage)\nzephyr_cc_option(-fdump-ipa-cgraph)\nzephyr_cc_option(-gdwarf-4)\n',
		placeholder: '',
		type: 'textarea',
		required: false
	}
];

function TestComponent() {
	return (
		<div
			style={{
				height: '100%',
				display: 'flex',
				flexDirection: 'column'
			}}
		>
			<div style={{flex: 1}}>
				<CoreConfig />
			</div>
			<div>
				<WrkspFooter />
			</div>
		</div>
	);
}

const zephyrPluginCardId = 'coreConfig:card:MAX32690_zephyr.plugin';

/**
 * Fills the required fields of the plugin form that have no default value.
 *
 * @param projectName - The project name to enter
 */
function fillRequiredFields(projectName: string) {
	cy.dataTest(
		'core-config:dynamic-form:control-ProjectName-control-input'
	)
		.shadow()
		.find('input')
		.clear()
		.type(projectName);
	cy.dataTest(
		'core-config:dynamic-form:control-ZephyrBoardName-control-input'
	)
		.shadow()
		.find('input')
		.clear()
		.type('board');
}

describe('Core Configuration Screen', () => {
	beforeEach(() => {
		cy.viewport(820, 600);
		setupWorkspaceCreationMock({
			[getPluginsRequest.method]: mockedPlugins,
			[getPluginPropertiesRequest.method]: mockedPluginProperties
		});
	});

	it('Should show field error based on validation rules', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['CM4']));
		testStore.dispatch(setCoreToConfigId('CM4'));
		testStore.dispatch(
			setCoreConfig({
				id: 'CM4',
				config: {
					pluginId: mockedPlugins[0].pluginId,
					pluginVersion: mockedPlugins[0].pluginVersion,
					firmwarePlatform: mockedPlugins[0].firmwarePlatform,
					platformConfig: {
						ProjectName: 'CM4 with space',
						BuildSystem:
							mockedPlugins[0].properties.project[1].default,
						ZephyrBoardName:
							mockedPlugins[0].properties.project[2].default,
						KConfigFlags:
							mockedPlugins[0].properties.project[3].default,
						CMakeArgs: mockedPlugins[0].properties.project[4].default
					}
				}
			})
		);

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.wait(1000);
			// Check if the main error notification is displayed
			cy.dataTest('wrksp-footer:continue-btn').click();
			cy.dataTest('core-config:notification-error').should('exist');

			cy.dataTest(
				'core-config:notification-error--noCoreConfig'
			).should(
				'contain.text',
				'Please provide a value for all required fields.'
			);

			// Check if the field error is displayed
			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-error'
			).should('exist');

			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-error'
			).should('contain.text', 'Project Name cannot contain spaces.');

			// Setting project name to a valid input
			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			)
				.shadow()
				.find('input')
				.clear()
				.type('ProjectnameWithoutSpace');

			// Assert error message is not shown anymore
			cy.get(
				'[data-test="core-config:dynamic-form:control-ProjectName-error"]'
			).should('not.exist');
		});
	});

	it('should show core info in the core config page', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));
		testStore.dispatch(
			setCoreConfig({
				id: 'Arm Cortex-M4F',
				config: {
					pluginId: mockedPlugins[0].pluginId,
					pluginVersion: mockedPlugins[0].pluginVersion,
					firmwarePlatform: mockedPlugins[0].firmwarePlatform,
					platformConfig: {
						ProjectName:
							mockedPlugins[0].properties.project[0].default,
						BuildSystem:
							mockedPlugins[0].properties.project[1].default,
						ZephyrBoardName:
							mockedPlugins[0].properties.project[2].default,
						KConfigFlags:
							mockedPlugins[0].properties.project[3].default,
						CMakeArgs: mockedPlugins[0].properties.project[4].default
					}
				}
			})
		);

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest('core-config:header:CM4').should('exist');
		});
	});

	it('Should show NotificationError based on validation rules', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.wait(1000);
			// Check if the error is displayed when trying to apply a config without selecting the plugin
			cy.dataTest('wrksp-footer:continue-btn').click();
			cy.dataTest('core-config:notification-error').should('exist');

			cy.dataTest(
				'core-config:notification-error--noCoreConfig'
			).should(
				'contain.text',
				'Please provide a value for all required fields.'
			);

			// Selecting a plugin should hide the NotificationError and display the Template Settings
			cy.dataTest(`${zephyrPluginCardId}`).should(
				'have.attr',
				'data-active',
				'false'
			);

			cy.dataTest(`${zephyrPluginCardId}`)
				.click()
				.then(() => {
					cy.dataTest('core-config:notification-error').should(
						'not.exist'
					);
				});
		});
	});

	it('Should show the controls by clicking on a plugin', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));
		testStore.dispatch(
			setCoreConfig({
				id: 'Arm Cortex-M4F',
				config: {
					pluginId: mockedPlugins[0].pluginId,
					pluginVersion: mockedPlugins[0].pluginVersion,
					firmwarePlatform: mockedPlugins[0].firmwarePlatform,
					platformConfig: {
						ProjectName:
							mockedPlugins[0].properties.project[0].default,
						BuildSystem:
							mockedPlugins[0].properties.project[1].default,
						ZephyrBoardName:
							mockedPlugins[0].properties.project[2].default,
						KConfigFlags:
							mockedPlugins[0].properties.project[3].default,
						CMakeArgs: mockedPlugins[0].properties.project[4].default
					}
				}
			})
		);

		cy.wait(1000);

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			).should('not.exist');
			cy.dataTest('coreConfig:card:MAX32690_zephyr.plugin').click();

			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			).should('exist');
			cy.dataTest(
				'core-config:dynamic-form:control-ZephyrBoardName-control-input'
			).should('exist');
			cy.dataTest(
				'core-config:dynamic-form:control-KConfigFlags'
			).should('exist');
		});
	});

	it('Should show the controls when the plugin info icon is clicked', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			).should('not.exist');

			cy.dataTest('coreConfig:card:MAX32690_zephyr.plugin')
				.find('[slot="end"] svg')
				.click();

			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			).should('exist');
		});
	});

	it('Should show the controls when the end-slot padding is clicked', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			).should('not.exist');

			cy.dataTest('coreConfig:card:MAX32690_zephyr.plugin')
				.find('[slot="end"]')
				.parent()
				.click(2, 26);

			cy.dataTest(
				'core-config:dynamic-form:control-ProjectName-control-input'
			).should('exist');
		});
	});

	it('Should only show plugins that support the selected core', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));
		testStore.dispatch(
			setCoreConfig({
				id: 'Arm Cortex-M4F',
				config: {
					pluginId: mockedPlugins[0].pluginId,
					pluginVersion: mockedPlugins[0].pluginVersion,
					firmwarePlatform: mockedPlugins[0].firmwarePlatform,
					platformConfig: {
						ProjectName:
							mockedPlugins[0].properties.project[0].default,
						BuildSystem:
							mockedPlugins[0].properties.project[1].default,
						ZephyrBoardName:
							mockedPlugins[0].properties.project[2].default,
						KConfigFlags:
							mockedPlugins[0].properties.project[3].default,
						CMakeArgs: mockedPlugins[0].properties.project[4].default
					}
				}
			})
		);

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest('coreConfig:card:MAX32690_zephyr.plugin').should(
				'exist'
			);
			cy.dataTest('coreConfig:card:MAX32690_Baremetal.plugin').should(
				'exist'
			);

			cy.dataTest('coreConfig:card:MAX32690_MSDK.plugin').should(
				'not.exist'
			);
		});
	});

	it('Should show only the compatible version when a newer version targets a different package', () => {
		setupWorkspaceCreationMock({
			[getPluginsRequest.method]: multiVersionPlugins,
			[getPluginPropertiesRequest.method]: mockedPluginProperties
		});

		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({
				boardId: '',
				packageId: 'wlp'
			})
		);
		testStore.dispatch(setCoresInitialState(['CM4']));
		testStore.dispatch(setCoreToConfigId('CM4'));

		cy.mount(<TestComponent />, testStore).then(() => {
			// V1.0.0 supports wlp — its card should appear
			cy.dataTest('coreConfig:card:MAX32690_MultiVer.plugin').should(
				'exist'
			);

			// The compatible v1.0.0 should be the only card rendered,
			// not the incompatible v2.0.0 that targets tqfn
			cy.dataTest('coreConfig:card:MAX32690_MultiVer.plugin')
				.should('have.length', 1)
				.and('contain.text', 'v1.0.0');
		});
	});

	it('should keep the plugin of a core that was selected before going back', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(
			setCoresInitialState(['Arm Cortex-M4F', 'RISC-V'])
		);
		testStore.dispatch(toggleCoreEnabled('RISC-V'));

		// The first core is configured already
		testStore.dispatch(
			setCoreConfig({
				id: 'Arm Cortex-M4F',
				config: {
					pluginId: mockedPlugins[0].pluginId,
					pluginVersion: mockedPlugins[0].pluginVersion,
					firmwarePlatform: mockedPlugins[0].firmwarePlatform,
					platformConfig: {
						ProjectName:
							mockedPlugins[0].properties.project[0].default,
						BuildSystem:
							mockedPlugins[0].properties.project[1].default,
						ZephyrBoardName:
							mockedPlugins[0].properties.project[2].default,
						KConfigFlags:
							mockedPlugins[0].properties.project[3].default,
						CMakeArgs: mockedPlugins[0].properties.project[4].default
					}
				}
			})
		);

		// Configure the second core
		testStore.dispatch(setCurrentCoreConfigStep(1));
		testStore.dispatch(setCoreToConfigId('RISC-V'));

		cy.mount(<TestComponent />, testStore);

		cy.dataTest('coreConfig:card:MAX32690_MSDK.plugin').click();
		fillRequiredFields('RvProject');

		cy.log('Going back to the first core and returning');

		cy.dataTest('wrksp-footer:back-btn').click();
		cy.dataTest('core-config:header:CM4').should('exist');
		cy.dataTest('wrksp-footer:continue-btn').click();

		cy.dataTest('core-config:header:RV').should('exist');
		cy.dataTest(
			'core-config:dynamic-form:control-ProjectName-control-input'
		)
			.shadow()
			.find('input')
			.should('have.value', 'RvProject');
	});

	it('should keep the plugin of the first core when going back to the cores selection', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));

		cy.mount(<TestComponent />, testStore);

		cy.dataTest(zephyrPluginCardId).click();
		fillRequiredFields('M4Project');

		cy.dataTest('wrksp-footer:back-btn').click();

		cy.wrap(testStore).should(currentStore => {
			const core =
				currentStore.getState().workspaceConfigReducer.cores[
					'Arm Cortex-M4F'
				];

			expect(core.pluginId).to.equal(mockedPlugins[0].pluginId);
			expect(core.platformConfig.ProjectName).to.equal('M4Project');
		});
	});

	it('should not keep an incomplete configuration when going back', () => {
		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));

		cy.mount(<TestComponent />, testStore);

		// The required project name is empty
		cy.dataTest(zephyrPluginCardId).click();
		cy.dataTest(
			'core-config:dynamic-form:control-ProjectName-control-input'
		).should('exist');

		cy.dataTest('wrksp-footer:back-btn').click();

		// The core would be shown as configured otherwise
		cy.wrap(testStore).should(currentStore => {
			expect(
				currentStore.getState().workspaceConfigReducer.cores[
					'Arm Cortex-M4F'
				].pluginId
			).to.equal('');
		});
	});

	it('should ignore the configuration of another core when going back while the form is loading', () => {
		let isZephyrPropertiesPending = false;

		setupWorkspaceCreationMock({
			[getPluginsRequest.method]: mockedPlugins,
			[getPluginPropertiesRequest.method]: (message: {
				params: {pluginInfo: {pluginId: string}};
			}) =>
				isZephyrPropertiesPending &&
				message.params.pluginInfo.pluginId ===
					mockedPlugins[0].pluginId
					? NO_RESPONSE
					: mockedPluginProperties
		});

		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(
			setCoresInitialState(['Arm Cortex-M4F', 'RISC-V'])
		);
		testStore.dispatch(toggleCoreEnabled('RISC-V'));

		// The first core is configured with another plugin than the second one
		testStore.dispatch(
			setCoreConfig({
				id: 'Arm Cortex-M4F',
				config: {
					pluginId: mockedPlugins[0].pluginId,
					pluginVersion: mockedPlugins[0].pluginVersion,
					firmwarePlatform: mockedPlugins[0].firmwarePlatform,
					platformConfig: {ProjectName: 'M4Project'}
				}
			})
		);
		testStore.dispatch(setCurrentCoreConfigStep(1));
		testStore.dispatch(setCoreToConfigId('RISC-V'));

		cy.mount(<TestComponent />, testStore);

		cy.dataTest('coreConfig:card:MAX32690_MSDK.plugin').click();
		fillRequiredFields('RvProject');

		cy.log('The form of the first core never finishes loading').then(
			() => {
				isZephyrPropertiesPending = true;
			}
		);

		cy.dataTest('wrksp-footer:back-btn').click();
		cy.dataTest('core-config:header:CM4').should('exist');
		cy.dataTest('wrksp-footer:back-btn').click();

		cy.wrap(testStore).should(currentStore => {
			const core =
				currentStore.getState().workspaceConfigReducer.cores[
					'Arm Cortex-M4F'
				];

			expect(core.pluginId).to.equal(mockedPlugins[0].pluginId);
			expect(core.platformConfig.ProjectName).to.equal('M4Project');
		});
	});

	it('should not keep the previous plugin when going back while the properties of the new plugin are loading', () => {
		let isBaremetalPropertiesPending = false;

		setupWorkspaceCreationMock({
			[getPluginsRequest.method]: mockedPlugins,
			[getPluginPropertiesRequest.method]: (message: {
				params: {pluginInfo: {pluginId: string}};
			}) =>
				isBaremetalPropertiesPending &&
				message.params.pluginInfo.pluginId ===
					mockedPlugins[1].pluginId
					? NO_RESPONSE
					: mockedPluginProperties
		});

		const testStore = {...store};
		testStore.dispatch(setActiveScreen(navigationItems.coreConfig));
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({boardId: '', packageId: 'wlp'})
		);
		testStore.dispatch(setCoresInitialState(['Arm Cortex-M4F']));
		testStore.dispatch(setCoreToConfigId('Arm Cortex-M4F'));

		cy.mount(<TestComponent />, testStore);

		// A complete configuration of the first plugin
		cy.dataTest(zephyrPluginCardId).click();
		fillRequiredFields('M4Project');

		cy.log(
			'The properties of the second plugin never finish loading'
		).then(() => {
			isBaremetalPropertiesPending = true;
		});

		cy.dataTest('coreConfig:card:MAX32690_Baremetal.plugin').click();
		cy.dataTest('wrksp-footer:back-btn').click();

		// The configuration of the first plugin must not be saved, because
		// the second plugin is the one that is selected
		cy.wrap(testStore).should(currentStore => {
			expect(
				currentStore.getState().workspaceConfigReducer.cores[
					'Arm Cortex-M4F'
				].pluginId
			).to.equal('');
		});
	});
});
