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
import '../../test-utils/messenger-mocks';
import {store} from '../../state/store';
import {
	setCoreConfig,
	setCoresInitialState,
	setSelectedBoardPackage,
	setSelectedSoc,
	setWorkspaceTemplate
} from '../../state/slices/workspace-config/workspace-config.reducer';
import BoardSelection from './BoardSelection';
import WrkspFooter from '../../components/WrkspFooter/WrkspFooter';
import {setActiveScreen} from '../../state/slices/app-context/appContext.reducer';
import {navigationItems} from '../../common/constants/navigation';

const standardBoardsIds = [
	'boardSelection:card:AD-APARD32690-SL___WLP',
	'boardSelection:card:EvKit_V1___TQFN',
	'boardSelection:card:FTHR___'
];
const customBoardsIds = [
	'boardSelection:card:___MAX32690-tqfn',
	'boardSelection:card:___TQFN',
	'boardSelection:card:___WLP'
];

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
				<BoardSelection />
			</div>
			<div>
				<WrkspFooter />
			</div>
		</div>
	);
}

describe('BoardSelection', () => {
	beforeEach(() => {
		cy.viewport(1200, 800);
		cy.mount(<TestComponent />, store);
	});

	it('Should mount the BoardSelection component and display sections and the correct SoC selection', () => {
		const testStore = {...store};
		const socId = 'MAX32655';
		testStore.dispatch(setSelectedSoc(socId));

		cy.mount(<TestComponent />, store).then(() => {
			cy.dataTest('board-selection:container').should('exist');
			cy.contains('h2', 'Standard Boards and Packages').should(
				'exist'
			);
			cy.contains('h2', 'Custom Board Packages').should('exist');
			cy.dataTest('layout:mainPanel:board-selection').should(
				'contain.text',
				`Select one option for ${socId}.`
			);
		});
	});

	it('Should display CfsNotification when no item is selected and "Continue" is clicked', () => {
		const testStore = {...store};

		testStore.dispatch(
			setActiveScreen(navigationItems.boardSelection)
		);

		cy.mount(<TestComponent />, store).then(() => {
			cy.dataTest('board-selection-error').should('not.exist');

			cy.dataTest('wrksp-footer:continue-btn').click();

			cy.dataTest('board-selection-error').should('exist');
			cy.dataTest('board-selection-error').should(
				'contain.text',
				'Please make a selection.'
			);
		});
	});

	it('Should correctly dispatch a board and package id and enable the correct selection card', () => {
		const testStore = {...store};
		testStore.dispatch(setSelectedSoc('MAX32690'));
		testStore.dispatch(
			setSelectedBoardPackage({
				boardId: 'EvKit_V1',
				packageId: 'TQFN'
			})
		);

		cy.mount(<TestComponent />, store).then(() => {
			cy.dataTest(standardBoardsIds[1]).should('exist');
			cy.dataTest(standardBoardsIds[1]).should(
				'have.attr',
				'data-active',
				'true'
			);
		});
	});

	it('Should display an external link for standard boards, but not for custom boards', () => {
		const testStore = {...store};
		testStore.dispatch(setSelectedSoc('MAX32690'));

		cy.mount(<TestComponent />, store).then(() => {
			standardBoardsIds.forEach(id => {
				cy.dataTest(id).should('exist');

				cy.dataTest(id)
					.find('a[href]')
					.should('exist')
					.and('have.attr', 'href');
			});

			customBoardsIds.forEach(id => {
				cy.dataTest(id).should('exist');
				cy.dataTest(id).find('a[href]').should('not.exist');
			});
		});
	});

	it('Should display the SVG icon for all boards', () => {
		const testStore = {...store};
		testStore.dispatch(setSelectedSoc('MAX32690'));

		cy.mount(<TestComponent />, store).then(() => {
			standardBoardsIds.concat(customBoardsIds).forEach(id => {
				cy.dataTest(id).find('svg').should('exist');
			});
		});
	});

	describe('when the board or package changes', () => {
		function createConfiguredStore() {
			const configuredStore = {...store};

			configuredStore.dispatch(setSelectedSoc('MAX32690'));
			configuredStore.dispatch(
				setSelectedBoardPackage({
					boardId: 'EvKit_V1',
					packageId: 'TQFN'
				})
			);
			// The template has to be set first, because setting it removes the cores
			configuredStore.dispatch(
				setWorkspaceTemplate({
					pluginId: 'template-plugin',
					pluginVersion: '1.0.0'
				})
			);
			configuredStore.dispatch(
				setCoresInitialState(['Arm Cortex-M4F'])
			);
			configuredStore.dispatch(
				setCoreConfig({
					id: 'Arm Cortex-M4F',
					config: {
						pluginId: 'core-plugin',
						pluginVersion: '1.0.0',
						firmwarePlatform: 'MSDK',
						platformConfig: {MsdkBoardName: 'EvKit_V1'}
					}
				})
			);

			return configuredStore;
		}

		it('should reset the template and the plugins of the cores but keep the selected cores', () => {
			const configuredStore = createConfiguredStore();

			configuredStore.dispatch(
				setSelectedBoardPackage({boardId: 'FTHR', packageId: ''})
			);

			const state = configuredStore.getState().workspaceConfigReducer;
			const core = state.cores['Arm Cortex-M4F'];

			expect(state.boardPackage.boardId).to.equal('FTHR');
			expect(state.workspaceTemplate).to.equal(undefined);
			expect(core.pluginId).to.equal('');
			expect(core.pluginVersion).to.equal('');
			expect(core.platformConfig).to.deep.equal({});
			expect(core.isEnabled).to.equal(true);
		});

		it('should not reset anything if the same board and package are selected again', () => {
			const configuredStore = createConfiguredStore();

			configuredStore.dispatch(
				setSelectedBoardPackage({
					boardId: 'EvKit_V1',
					packageId: 'TQFN'
				})
			);

			const state = configuredStore.getState().workspaceConfigReducer;
			const core = state.cores['Arm Cortex-M4F'];

			expect(state.workspaceTemplate?.pluginId).to.equal(
				'template-plugin'
			);
			expect(core.pluginId).to.equal('core-plugin');
			expect(core.platformConfig).to.deep.equal({
				MsdkBoardName: 'EvKit_V1'
			});
		});
	});
});
