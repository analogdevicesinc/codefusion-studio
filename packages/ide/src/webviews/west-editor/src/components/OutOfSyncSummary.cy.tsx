/**
 *
 * Copyright (c) 2026 Analog Devices, Inc.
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
import type {ComponentProps} from 'react';
import {LocalizationProvider} from '@common/contexts/LocaleContext';
import OutOfSyncSummary from './OutOfSyncSummary';

const l10n = await import('../../../../../l10n/bundle.l10n.en.json');
(window as any).__webview_localization_resources__ = l10n.default;

function mountSummary(
	props: Partial<ComponentProps<typeof OutOfSyncSummary>> = {}
) {
	cy.mount(
		<LocalizationProvider namespace='west-editor'>
			<OutOfSyncSummary
				outOfSync={5}
				targets={3}
				pending={false}
				failed={[]}
				readOnly={false}
				onUpdateManifest={cy.stub().as('updateManifest')}
				onUpdateProjects={cy.stub().as('updateProjects')}
				onDismiss={cy.stub().as('dismiss')}
				onReveal={cy.stub().as('reveal')}
				{...props}
			/>
		</LocalizationProvider>
	);
}

describe('OutOfSyncSummary warning', () => {
	it('counts the projects out of sync', () => {
		mountSummary();

		cy.dataTest('west-editor:out-of-sync').should(
			'contain.text',
			'5 projects out of sync with manifest'
		);
	});

	it('words a single project in the singular', () => {
		mountSummary({outOfSync: 1, targets: 1});

		cy.dataTest('west-editor:out-of-sync').should(
			'contain.text',
			'1 project out of sync with manifest'
		);
	});

	it('updates the manifest or the projects with the button clicked', () => {
		mountSummary();

		cy.dataTest('west-editor:out-of-sync-update-manifest').click();
		cy.get('@updateManifest').should('have.been.calledOnce');
		cy.get('@updateProjects').should('not.have.been.called');

		cy.dataTest('west-editor:out-of-sync-update-projects').click();
		cy.get('@updateProjects').should('have.been.calledOnce');
	});

	it('disables both buttons when no project has a different revision', () => {
		mountSummary({outOfSync: 2, targets: 0});

		cy.dataTest('west-editor:out-of-sync').should('exist');
		cy.dataTest('west-editor:out-of-sync-update-manifest').should(
			'have.attr',
			'disabled'
		);
		cy.dataTest('west-editor:out-of-sync-update-projects').should(
			'have.attr',
			'disabled'
		);
	});

	it('disables only Update Manifest on a read-only manifest', () => {
		mountSummary({readOnly: true});

		cy.dataTest('west-editor:out-of-sync-update-manifest').should(
			'have.attr',
			'disabled'
		);
		cy.dataTest('west-editor:out-of-sync-update-projects').should(
			'not.have.attr',
			'disabled'
		);
	});

	it('shows a spinner instead of the buttons while updating', () => {
		mountSummary({pending: true});

		cy.dataTest('west-editor:out-of-sync-resolving').should('exist');
		cy.dataTest('west-editor:out-of-sync-update-manifest').should(
			'not.exist'
		);
		cy.dataTest('west-editor:out-of-sync-update-projects').should(
			'not.exist'
		);
	});

	it('renders nothing with nothing out of sync or failed', () => {
		mountSummary({outOfSync: 0, targets: 0});

		cy.dataTest('west-editor:out-of-sync').should('not.exist');
		cy.dataTest('west-editor:bulk-error').should('not.exist');
	});
});

describe('OutOfSyncSummary failures', () => {
	const failed = ['babblesim_base', 'hal_adi', 'zephyr'];

	it('counts the failures, with the list collapsed', () => {
		mountSummary({failed});

		cy.dataTest('west-editor:bulk-error').should(
			'contain.text',
			'3 projects failed to update'
		);
		cy.dataTest('west-editor:bulk-error-project-0').should(
			'not.exist'
		);
	});

	it('words a single failure in the singular', () => {
		mountSummary({failed: ['zephyr']});

		cy.dataTest('west-editor:bulk-error').should(
			'contain.text',
			'1 project failed to update'
		);
	});

	it('lists the failed projects when expanded, and hides them again', () => {
		mountSummary({failed});

		cy.dataTest('west-editor:bulk-error-toggle').click();
		cy.dataTest('west-editor:bulk-error-project-0').should(
			'have.text',
			'babblesim_base'
		);
		cy.dataTest('west-editor:bulk-error-project-2').should(
			'have.text',
			'zephyr'
		);

		cy.dataTest('west-editor:bulk-error-toggle').click();
		cy.dataTest('west-editor:bulk-error-project-0').should(
			'not.exist'
		);
	});

	it('reveals the project clicked', () => {
		mountSummary({failed});

		cy.dataTest('west-editor:bulk-error-toggle').click();
		cy.dataTest('west-editor:bulk-error-project-1').click();

		cy.get('@reveal').should('have.been.calledOnceWith', 'hal_adi');
	});

	it('closes with the X', () => {
		mountSummary({failed});

		cy.dataTest('west-editor:bulk-error-dismiss').click();

		cy.get('@dismiss').should('have.been.calledOnce');
	});

	it('shows the failures once nothing is out of sync any more', () => {
		mountSummary({outOfSync: 0, targets: 0, failed});

		cy.dataTest('west-editor:out-of-sync').should('not.exist');
		cy.dataTest('west-editor:bulk-error').should('exist');
	});
});
