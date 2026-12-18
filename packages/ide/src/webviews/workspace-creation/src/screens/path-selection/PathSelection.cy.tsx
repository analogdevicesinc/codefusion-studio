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
import {
	rejectRequest,
	setupWorkspaceCreationMock
} from '../../test-utils/messenger-mocks';
import {
	NO_RESPONSE,
	sendMockResponse
} from '@common/test-utils/messenger-mock';
import {LocalizationProvider} from '@common/contexts/LocaleContext';
import {checkDirectoryExistsRequest} from '@constants/messages/vscode-api-messages';
import {createWorkspaceRequest} from '@constants/messages/workspace-creation-messages';
import {navigationItems} from '../../common/constants/navigation';
import WrkspFooter from '../../components/WrkspFooter/WrkspFooter';
import {setActiveScreen} from '../../state/slices/app-context/appContext.reducer';
import {
	setWorkspaceName,
	setWorkspacePath
} from '../../state/slices/workspace-config/workspace-config.reducer';
import {store} from '../../state/store';
import PathSelectionScreen from './PathSelection';

const l10n =
	await import('../../../../../../l10n/bundle.l10n.en.json');
(window as any).__webview_localization_resources__ = l10n.default;

function TestComponent() {
	return (
		<LocalizationProvider namespace='wrksp'>
			<div
				style={{
					height: '100vh',
					display: 'flex',
					flexDirection: 'column'
				}}
			>
				<div
					style={{
						height: '100%',
						flexGrow: 1,
						display: 'flex',
						alignItems: 'center'
					}}
				>
					<PathSelectionScreen />
				</div>
				<div style={{flexShrink: 1}}>
					<WrkspFooter />
				</div>
			</div>
		</LocalizationProvider>
	);
}

describe('Path Selection', () => {
	beforeEach(() => {
		setupWorkspaceCreationMock({
			[createWorkspaceRequest.method]: undefined
		});
	});

	// Skipped for now to debug why this test is failing only in CI
	it('Should display an error if the required fields are not populated and the user attempts to create a workspace', () => {
		cy.viewport(800, 600);

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);

		cy.mount(<TestComponent />, reduxStore).then(() => {
			cy.log('No errors should display on first mount');

			cy.dataTest(
				'confirmation-screen:workspace-name:input-error'
			).should('not.exist');

			cy.dataTest(
				'confirmation-screen:workspace-path:default-location-checkbox'
			).click();

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-control-input'
			)
				.shadow()
				.find('input')
				.focus()
				.clear();

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-error'
			).should('not.exist');

			cy.dataTest('wrksp-footer:continue-btn').click();

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-name:text-field-error'
			).should('exist');

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-error'
			).should('exist');

			cy.log(
				'Populating the fields with valid data should remove the error messages'
			);

			cy.dataTest(
				'confirmation-screen:workspace-name:text-field-control-input'
			)
				.shadow()
				.find('input')
				.focus();

			cy.focused().type('Test_Workspace');

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-control-input'
			)
				.shadow()
				.find('input')
				.focus();

			cy.wait(500);

			cy.focused().type('test/workspace/path');

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-name:text-field-error'
			).should('not.exist');

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-error'
			).should('not.exist');

			cy.log(
				'Attempting to create a new workspace should not generate new error messages'
			);

			cy.dataTest('wrksp-footer:continue-btn').click();

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-name:text-field-error'
			).should('not.exist');

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-error'
			).should('not.exist');
		});
	});

	it('should display error if invalid path and workspace name is entered', () => {
		cy.viewport(800, 600);

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);

		cy.mount(<TestComponent />, reduxStore).then(() => {
			cy.log('No errors should display on first mount');

			cy.dataTest(
				'confirmation-screen:workspace-name:input-error'
			).should('not.exist');

			cy.dataTest(
				'confirmation-screen:workspace-name:text-field-control-input'
			)
				.shadow()
				.find('input')
				.focus();

			cy.focused().type('Test Workspace Name');

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-control-input'
			)
				.shadow()
				.find('input')
				.focus();

			cy.wait(500);

			cy.focused().type('test/ workspace/ path');

			cy.wait(500);

			cy.dataTest(
				'confirmation-screen:workspace-name:text-field-error'
			).should('exist');

			cy.dataTest(
				'confirmation-screen:workspace-path:text-field-error'
			).should('exist');
		});
	});

	it('should display an error if a workspace with the same name already exists at the location', () => {
		cy.viewport(800, 600);

		const createWorkspace = cy
			.stub()
			.as('createWorkspace')
			.returns(undefined);

		setupWorkspaceCreationMock({
			[checkDirectoryExistsRequest.method]: (message: {
				params: string;
			}) => message.params === '/test/workspace/path/existing',
			[createWorkspaceRequest.method]: createWorkspace
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path'));
		reduxStore.dispatch(setWorkspaceName(''));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-control-input'
		)
			.shadow()
			.find('input')
			.focus();

		cy.focused().type('existing');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.log('Creating the workspace should do nothing');

		cy.dataTest('wrksp-footer:continue-btn').click();

		cy.get('@createWorkspace').should('not.have.been.called');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.log('Another name should remove the error');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-control-input'
		)
			.shadow()
			.find('input')
			.focus();

		cy.focused().clear().type('other');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('not.exist');
	});

	it('should check the directory with a trailing backslash of the location as it is', () => {
		cy.viewport(800, 600);

		// A backslash is part of the directory name on Linux and macOS
		setupWorkspaceCreationMock({
			[checkDirectoryExistsRequest.method]: (message: {
				params: string;
			}) => message.params === '/test/workspace/path\\/existing'
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path\\'));
		reduxStore.dispatch(setWorkspaceName('existing'));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');
	});

	it('should keep the existing workspace warning when the default location is toggled', () => {
		cy.viewport(800, 600);

		setupWorkspaceCreationMock({
			[checkDirectoryExistsRequest.method]: (message: {
				params: string;
			}) => message.params.endsWith('/existing')
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path'));
		reduxStore.dispatch(setWorkspaceName('existing'));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		// Toggling twice leaves the destination as it was, so the check does not run again
		cy.dataTest(
			'confirmation-screen:workspace-path:default-location-checkbox'
		).click();
		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');
		cy.dataTest(
			'confirmation-screen:workspace-path:default-location-checkbox'
		).click();

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');
	});

	it('should not keep the existing workspace warning for another name while it is checked', () => {
		cy.viewport(800, 600);

		setupWorkspaceCreationMock({
			// The check of any other name stays pending
			[checkDirectoryExistsRequest.method]: (message: {
				params: string;
			}) =>
				message.params.endsWith('/existing') ? true : NO_RESPONSE
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path'));
		reduxStore.dispatch(setWorkspaceName('existing'));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-control-input'
		)
			.shadow()
			.find('input')
			.focus();

		cy.focused().clear().type('other');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('not.exist');
	});

	it('should not apply a late check of another destination to the current one', () => {
		cy.viewport(800, 600);

		let existingChecks = 0;
		let lateCheck: unknown;
		const createWorkspace = cy
			.stub()
			.as('createWorkspace')
			.returns(undefined);

		setupWorkspaceCreationMock({
			[checkDirectoryExistsRequest.method]: (message: {
				params: string;
			}) => {
				if (message.params.endsWith('/existing')) {
					existingChecks += 1;

					// The first check happens when the name is entered, the second one
					// when creating the workspace. It is answered later.
					if (existingChecks === 1) return true;

					lateCheck = message;

					return NO_RESPONSE;
				}

				return message.params.endsWith('/other-existing');
			},
			[createWorkspaceRequest.method]: createWorkspace
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path'));
		reduxStore.dispatch(setWorkspaceName('existing'));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.dataTest('wrksp-footer:continue-btn').click();

		cy.log('Switch to another existing workspace').then(() => {
			expect(lateCheck).to.not.equal(undefined);
		});

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-control-input'
		)
			.shadow()
			.find('input')
			.focus();

		cy.focused().clear().type('other-existing');

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.log('The late answer for the first workspace arrives').then(
			() => {
				sendMockResponse(lateCheck, false);
			}
		);

		cy.wait(300);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.dataTest('wrksp-footer:continue-btn').click();

		cy.get('@createWorkspace').should('not.have.been.called');
	});

	it('should check an outdated existing workspace warning again when creating the workspace', () => {
		cy.viewport(800, 600);

		let exists = true;
		const createWorkspace = cy
			.stub()
			.as('createWorkspace')
			.returns(undefined);

		setupWorkspaceCreationMock({
			[checkDirectoryExistsRequest.method]: () => exists,
			[createWorkspaceRequest.method]: createWorkspace
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path'));
		reduxStore.dispatch(setWorkspaceName('existing'));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('contain.text', 'already exists');

		cy.log('The directory is removed outside of the wizard').then(
			() => {
				exists = false;
			}
		);

		cy.dataTest('wrksp-footer:continue-btn').click();

		cy.dataTest(
			'confirmation-screen:workspace-name:text-field-error'
		).should('not.exist');

		cy.get('@createWorkspace').should('not.have.been.called');

		cy.log('Creating the workspace is possible again');

		cy.dataTest('wrksp-footer:continue-btn').click();

		cy.get('@createWorkspace').should('have.been.calledOnce');
	});

	it('should display the error and enable the button again if creating the workspace fails', () => {
		cy.viewport(800, 600);

		setupWorkspaceCreationMock({
			[createWorkspaceRequest.method]: (message: {id: number}) => {
				rejectRequest(
					message,
					'Workspace path already exists: /test/workspace/path/foo'
				);

				return NO_RESPONSE;
			}
		});

		const reduxStore = {...store};

		reduxStore.dispatch(
			setActiveScreen(navigationItems.pathSelection)
		);
		reduxStore.dispatch(setWorkspacePath('/test/workspace/path'));
		reduxStore.dispatch(setWorkspaceName('foo'));

		cy.mount(<TestComponent />, reduxStore);

		cy.dataTest('wrksp-footer:continue-btn')
			.should('contain.text', 'Create Workspace')
			.click();

		cy.dataTest('workspace-details:notification-error').should(
			'contain.text',
			'Workspace path already exists: /test/workspace/path/foo'
		);

		cy.dataTest('wrksp-footer:continue-btn').should(
			'not.contain.text',
			'Creating'
		);
	});
});
