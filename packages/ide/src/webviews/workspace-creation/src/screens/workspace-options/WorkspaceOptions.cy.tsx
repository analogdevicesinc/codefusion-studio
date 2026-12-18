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

// Must be imported first: installs the messenger mock before the
// webview modules request their startup data.
import {setupWorkspaceCreationMock} from '../../test-utils/messenger-mocks';
import {
	getHostPlatformRequest,
	getMulticoreTemplatesRequest
} from '@constants/messages/workspace-creation-messages';
import {store} from '../../state/store';
import WorkspaceOptions from './WorkspaceOptions';
import WrkspFooter from '../../components/WrkspFooter/WrkspFooter';
import {
	setSelectedBoardPackage,
	setSelectedSoc
} from '../../state/slices/workspace-config/workspace-config.reducer';

function TestComponent() {
	return (
		<div
			style={{
				width: '100%',
				height: '100vh',
				display: 'flex',
				flexDirection: 'column'
			}}
		>
			<div style={{flex: 1}}>
				<WorkspaceOptions />
			</div>
			<div>
				<WrkspFooter />
			</div>
		</div>
	);
}

const socId = 'MAX32690';
const boardId = 'AD-APARD32690-SL';
const packageId = 'WLP';

describe('WorkspaceOptions', () => {
	beforeEach(() => {
		cy.viewport(1200, 800);

		setupWorkspaceCreationMock({
			[getHostPlatformRequest.method]: 'windows',
			[getMulticoreTemplatesRequest.method]: [
				{
					firmwarePlatform: 'Zephyr 3.7',
					pluginId: 'Hello World',
					pluginName: 'Hello World',
					pluginDescription:
						'A basic getting started program. This version of Hello_World prints an incrementing count to the console UART and toggles LED1 every 500 ms.',
					folders: [
						{
							name: 'm4',
							firmwarePlatform: 'Zephyr 3.7'
						}
					]
				},
				{
					firmwarePlatform: 'MSDK',
					pluginId: 'Hello World (M4 + RISC-V)',
					pluginName: 'Hello World (M4 + RISC-V)',
					pluginDescription:
						'A basic getting started program running on the RISC-V core. This version of Hello_World prints an incrementing count to the console UART and toggles LED1 every 500 ms.',
					folders: [
						{
							name: 'm4',
							firmwarePlatform: 'MSDK'
						},
						{
							name: 'riscv',
							firmwarePlatform: 'Zephyr 3.7'
						}
					]
				},
				{
					firmwarePlatform: 'Zephyr 3.7',
					pluginId: 'Dual Core Sync',
					pluginName: 'Dual Core Sync',
					pluginDescription:
						'Projects Dual_core_sync_arm and Dual_core_sync_riscv demonstrate loading the RISC-V core program from the ARM core and synchronising these two cores by hardware semaphores. ',
					folders: [
						{
							name: 'Dual_core_sync_arm',
							firmwarePlatform: 'Zephyr 3.7'
						},
						{
							name: 'Dual_core_sync_riscv',
							firmwarePlatform: 'Zephyr 3.7'
						}
					]
				}
			]
		});
	});

	it('Should display 1 card, template Selection container and the correct page description', () => {
		const testStore = {...store};
		testStore.dispatch(setSelectedSoc(socId));
		testStore.dispatch(
			setSelectedBoardPackage({
				boardId,
				packageId
			})
		);

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest('layout:mainPanel:workspace-options')
				.should('exist')
				.should(
					'contain.text',
					'How would you like to create your workspace?'
				);

			cy.dataTest('workspaceOptions:card:manualConfig').should(
				'exist'
			);

			cy.dataTest(
				'workspace-options:template-selection:container'
			).should('exist');
		});
	});

	it('Should have predefined configuration selected by default', () => {
		const testStore = {...store};
		testStore.dispatch(setSelectedSoc(socId));
		testStore.dispatch(
			setSelectedBoardPackage({
				boardId,
				packageId
			})
		);

		cy.mount(<TestComponent />, testStore).then(() => {
			cy.dataTest('workspaceOptions:card:manualConfig').should(
				'have.attr',
				'data-active',
				'false'
			);
		});
	});
});
