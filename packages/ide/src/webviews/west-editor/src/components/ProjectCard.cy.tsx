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

import type {
	WestProject,
	WestProjectStatus
} from '@west-editor/types';
import {LocalizationProvider} from '@common/contexts/LocaleContext';
import ProjectCard from './ProjectCard';
import type {BadgeStatus} from './StatusBadge';

const l10n = await import('../../../../../l10n/bundle.l10n.en.json');
(window as any).__webview_localization_resources__ = l10n.default;

type CardOverrides = {
	project?: WestProject;
	resolvedUrl?: string;
	effectivePath?: string;
	inheritedRevision?: string;
	searchTerm?: string;
	status?: BadgeStatus;
	disabled?: boolean;
	resolving?: boolean;
	resolveError?: string;
	onRevealPath?: () => void;
};

function mountCard(overrides: CardOverrides = {}) {
	// Spread rather than destructuring defaults, so a test can override
	// `resolvedUrl` back to `undefined`.
	const props = {
		project: {name: 'zephyr', revision: 'main'},
		resolvedUrl: 'https://github.com/zephyrproject-rtos/zephyr',
		effectivePath: 'zephyr',
		inheritedRevision: undefined,
		searchTerm: undefined,
		status: undefined,
		disabled: undefined,
		resolving: undefined,
		resolveError: undefined,
		onRevealPath: undefined,
		...overrides
	};

	cy.mount(
		<LocalizationProvider namespace='west-editor'>
			<ProjectCard
				project={props.project}
				resolvedUrl={props.resolvedUrl}
				effectivePath={props.effectivePath}
				inheritedRevision={props.inheritedRevision}
				index={0}
				searchTerm={props.searchTerm}
				availableGroups={['hal']}
				status={props.status}
				disabled={props.disabled}
				resolving={props.resolving}
				resolveError={props.resolveError}
				onUpdateManifest={cy.stub().as('onUpdateManifest')}
				onUpdateProject={cy.stub().as('onUpdateProject')}
				onDismissResolveError={cy.stub().as('onDismissResolveError')}
				onRevisionChange={cy.stub().as('onRevisionChange')}
				onGroupsChange={cy.stub().as('onGroupsChange')}
				onDelete={cy.stub().as('onDelete')}
				onRevealPath={props.onRevealPath}
				onCopy={cy.stub().as('onCopy')}
			/>
		</LocalizationProvider>
	);
}

describe('ProjectCard', () => {
	it('shows a pill for each of the project groups', () => {
		mountCard({project: {name: 'zephyr', groups: ['hal', 'tools']}});

		cy.dataTest('west-editor:project-group-0-hal').should(
			'contain.text',
			'hal'
		);
		cy.dataTest('west-editor:project-group-0-tools').should(
			'contain.text',
			'tools'
		);
		cy.dataTest('west-editor:project-group-remove-0-tools').click();
		cy.get('@onGroupsChange').should('have.been.calledOnceWith', [
			'hal'
		]);
	});

	it('renders the project name as the card heading', () => {
		mountCard();

		cy.dataTest('west-editor:project-name-0')
			.should('have.prop', 'tagName', 'H2')
			.and('have.text', 'zephyr');
	});

	it('highlights every occurrence of the search term in the name', () => {
		mountCard({
			project: {name: 'test_esim'},
			searchTerm: 'es'
		});

		cy.dataTest('west-editor:project-name-0')
			.should('have.text', 'test_esim')
			.find('mark')
			.should('have.length', 2)
			.each($mark => {
				expect($mark.text()).to.equal('es');
			});
	});

	it('leaves the name unmarked without a search term', () => {
		mountCard();

		cy.dataTest('west-editor:project-name-0')
			.should('have.text', 'zephyr')
			.find('mark')
			.should('not.exist');
	});

	it('renders the resolved path and URL', () => {
		mountCard();

		cy.dataTest('west-editor:project-path-0').should(
			'have.text',
			'zephyr'
		);
		cy.dataTest('west-editor:project-url-0').should(
			'have.text',
			'https://github.com/zephyrproject-rtos/zephyr'
		);
	});

	it('truncates the path and URL at the end, keeping their start', () => {
		mountCard();

		for (const field of ['path', 'url']) {
			cy.dataTest(`west-editor:project-${field}-0`).should(
				'have.css',
				'direction',
				'ltr'
			);
		}
	});

	it('omits the URL row when no URL resolves', () => {
		mountCard({resolvedUrl: undefined});

		cy.dataTest('west-editor:project-path-0').should('exist');
		cy.dataTest('west-editor:project-url-0').should('not.exist');
	});

	it('shows an inherited revision as a placeholder rather than a value', () => {
		mountCard({project: {name: 'zephyr'}, inheritedRevision: 'main'});

		cy.dataTest('west-editor:project-revision-0-control-input')
			.should('have.value', '')
			.and('have.attr', 'placeholder', 'main');
	});

	it('reports a typed revision', () => {
		mountCard({project: {name: 'zephyr', revision: ''}});

		cy.dataTest('west-editor:project-revision-0-control-input')
			.shadow()
			.find('input')
			.type('v');

		cy.get('@onRevisionChange').should('have.been.calledWith', 'v');
	});

	it('reports a delete', () => {
		mountCard();

		cy.dataTest('west-editor:project-remove-0').click();

		cy.get('@onDelete').should('have.been.called');
	});

	it('shows no status badge without a status', () => {
		mountCard();

		cy.dataTest('west-editor:project-status-0').should('not.exist');
	});

	// The icon's selector: a codicon class, or svg for the badges' own icons.
	const badges: Array<[WestProjectStatus, string, string]> = [
		['in-sync', 'In Sync', '.codicon-pass'],
		['different-revision', 'Different Revision', '.codicon-warning'],
		['not-cloned', 'Not Cloned', '.codicon-warning'],
		['modified-files', 'Modified Files', 'svg'],
		['untracked-files', 'Untracked Files', 'svg'],
		['disabled', 'Disabled', '.codicon-circle-slash']
	];

	it('shows a spinner and Loading while the status is read', () => {
		mountCard({status: 'loading'});

		cy.dataTest('west-editor:project-status-0')
			.should('have.text', 'Loading')
			.find('vscode-progress-ring')
			.should('exist');
	});

	it('colors the Modified and Untracked Files icons in the warning yellow', () => {
		for (const status of [
			'modified-files',
			'untracked-files'
		] as const) {
			mountCard({status});

			// #CCA700: the chart-yellow fallback, as no VS Code theme is loaded here.
			cy.dataTest('west-editor:project-status-0')
				.find('svg')
				.should('have.css', 'color', 'rgb(204, 167, 0)');
		}
	});

	for (const [status, label, icon] of badges) {
		it(`shows the ${label} badge beside the name`, () => {
			mountCard({status});

			cy.dataTest('west-editor:project-status-0')
				.should('have.text', label)
				.find(icon)
				.should('exist');
		});
	}

	it('truncates a long name so the badge stays whole in a narrow pane', () => {
		cy.viewport(400, 600);
		mountCard({
			project: {name: 'babblesim_ext_2G4_device_burst_interferer'},
			status: 'not-cloned'
		});

		cy.dataTest('west-editor:project-name-0').then($name => {
			expect($name[0].scrollWidth).to.be.greaterThan(
				$name[0].clientWidth
			);
			const name = $name[0].getBoundingClientRect();

			cy.dataTest('west-editor:project-status-0').then($badge => {
				const badge = $badge[0].getBoundingClientRect();
				expect(badge.left).to.be.at.least(name.right);

				cy.dataTest('west-editor:project-card-0').then($card => {
					expect(badge.right).to.be.at.most(
						$card[0].getBoundingClientRect().right
					);
				});
			});
		});
	});

	it('reveals the path only when it is given a handler', () => {
		mountCard({onRevealPath: cy.stub().as('onRevealPath')});

		cy.dataTest('west-editor:project-path-0')
			.parent()
			.should('have.prop', 'tagName', 'BUTTON')
			.click();
		cy.get('@onRevealPath').should('have.been.calledOnce');

		mountCard();

		cy.dataTest('west-editor:project-path-0')
			.parent()
			.should('have.prop', 'tagName', 'SPAN');
	});

	it('copies the path and the URL', () => {
		mountCard();

		cy.dataTest('west-editor:project-copy-path-0').click();
		cy.get('@onCopy').should('have.been.calledWith', 'zephyr');

		cy.dataTest('west-editor:project-copy-url-0').click();
		cy.get('@onCopy').should(
			'have.been.calledWith',
			'https://github.com/zephyrproject-rtos/zephyr'
		);
	});

	it('links only http(s) URLs, but copies any', () => {
		mountCard();

		cy.dataTest('west-editor:project-url-0')
			.parent()
			.should('have.prop', 'tagName', 'A')
			.and(
				'have.attr',
				'href',
				'https://github.com/zephyrproject-rtos/zephyr'
			);

		mountCard({resolvedUrl: 'git@host:app.git'});

		cy.dataTest('west-editor:project-url-0')
			.parent()
			.should('have.prop', 'tagName', 'SPAN');
		cy.dataTest('west-editor:project-copy-url-0').click();
		cy.get('@onCopy').should(
			'have.been.calledWith',
			'git@host:app.git'
		);
	});

	describe('resolving a different revision', () => {
		it('offers both updates only for a different revision', () => {
			mountCard({status: 'different-revision'});

			cy.dataTest('west-editor:project-update-manifest-0')
				.should('contain.text', 'Update Manifest')
				.find('.codicon-arrow-up')
				.should('exist');
			cy.dataTest('west-editor:project-update-project-0')
				.should('contain.text', 'Update Project')
				.find('.codicon-arrow-down')
				.should('exist');

			for (const status of [
				'in-sync',
				'not-cloned',
				'loading'
			] as const) {
				mountCard({status});

				cy.dataTest('west-editor:project-update-manifest-0').should(
					'not.exist'
				);
				cy.dataTest('west-editor:project-update-project-0').should(
					'not.exist'
				);
			}
		});

		it('calls the matching handler for each button', () => {
			mountCard({status: 'different-revision'});

			cy.dataTest('west-editor:project-update-manifest-0').click();
			cy.get('@onUpdateManifest').should('have.been.calledOnce');
			cy.get('@onUpdateProject').should('not.have.been.called');

			cy.dataTest('west-editor:project-update-project-0').click();
			cy.get('@onUpdateProject').should('have.been.calledOnce');
		});

		it('keeps Update Manifest disabled for a read-only manifest, but not Update Project', () => {
			mountCard({status: 'different-revision', disabled: true});

			cy.dataTest('west-editor:project-update-manifest-0').should(
				'have.attr',
				'disabled'
			);
			cy.dataTest('west-editor:project-update-project-0').should(
				'not.have.attr',
				'disabled'
			);
		});

		it('replaces the buttons with a spinner while an update runs', () => {
			mountCard({status: 'different-revision', resolving: true});

			cy.dataTest('west-editor:project-resolving-0').should('exist');
			cy.dataTest('west-editor:project-update-manifest-0').should(
				'not.exist'
			);
			cy.dataTest('west-editor:project-update-project-0').should(
				'not.exist'
			);
			cy.dataTest('west-editor:project-remove-0').should('exist');
		});

		it('shows why an update failed, until dismissed', () => {
			mountCard({
				status: 'different-revision',
				resolveError: 'west update exited with code 1'
			});

			cy.dataTest('west-editor:project-resolve-error-0').should(
				'contain.text',
				'Update failed: west update exited with code 1'
			);
			cy.dataTest('west-editor:project-update-manifest-0').should(
				'exist'
			);

			cy.dataTest(
				'west-editor:project-resolve-error-dismiss-0'
			).click();
			cy.get('@onDismissResolveError').should('have.been.calledOnce');
		});

		it('shows no error row without an error', () => {
			mountCard({status: 'different-revision'});

			cy.dataTest('west-editor:project-resolve-error-0').should(
				'not.exist'
			);
		});
	});
});
