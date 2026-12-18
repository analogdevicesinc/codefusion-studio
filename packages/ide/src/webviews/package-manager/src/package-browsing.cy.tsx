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

import App from './app';
import {resetStore, store} from './state/store';
import {
	getPackageListRequest,
	isLoggedInStatusType,
	packageListRefreshingType,
	packageManagerRemotesUpdatedType,
	signInRequest
} from '@constants/messages/package-manager-messages';
import {sendMockMessage} from '../../common/test-utils/messenger-mock';
import {
	entry,
	mockPackageManager,
	release
} from './test-utils/package-manager-mock';
import {mountPackageManager} from './test-utils/mount';

/** Backend state holding `count` packages, all on version 1.0.0. */
const manyPackages = (count: number) => ({
	entries: Array.from({length: count}, (_, i) =>
		entry(`test_pkg_${String(i).padStart(2, '0')}`)
	)
});

describe('Package manager - browsing', () => {
	beforeEach(() => {
		cy.viewport(1920, 1080);
		store.dispatch(resetStore());
	});

	describe('missing access', () => {
		it('warns about required packages the account cannot see', () => {
			mockPackageManager({
				entries: [entry('test_pkg1')],
				missingRequiredPackages: [
					{name: 'private_pkg', versions: ['1.0.0', '2.0.0']}
				]
			});

			mountPackageManager(<App />);

			cy.dataTest('missing-packages-alert')
				.should('be.visible')
				.and('contain.text', 'private_pkg/[1.0.0, 2.0.0]');
		});
	});

	describe('pagination', () => {
		it('pages through the loaded list', () => {
			const pm = mockPackageManager(manyPackages(25));

			mountPackageManager(<App />);

			cy.dataTest('pagination-range').should(
				'contain.text',
				'1-10 of 25'
			);
			cy.dataTest('package-card-test_pkg_00').should('exist');
			cy.dataTest('package-card-test_pkg_10').should('not.exist');

			let listCalls = 0;
			cy.then(() => {
				listCalls = pm.callCount(getPackageListRequest.method);
			});

			cy.dataTest('pagination-next').click();

			cy.dataTest('pagination-range').should(
				'contain.text',
				'11-20 of 25'
			);
			cy.dataTest('package-card-test_pkg_10').should('exist');

			cy.dataTest('pagination-last').click();
			cy.dataTest('pagination-range').should(
				'contain.text',
				'21-25 of 25'
			);
			cy.dataTest('pagination-next').should('have.attr', 'disabled');

			// Paging does not fetch the list again.
			cy.then(() => {
				expect(pm.callCount(getPackageListRequest.method)).to.equal(
					listCalls
				);
			});
		});

		it('returns to the first page when a filter changes', () => {
			mockPackageManager(manyPackages(25));

			mountPackageManager(<App />);

			cy.dataTest('pagination-next').click();
			cy.dataTest('pagination-range').should(
				'contain.text',
				'11-20 of 25'
			);

			cy.dataTest('package-search').type('test_pkg_2');

			cy.dataTest('pagination-range').should(
				'contain.text',
				'1-5 of 5'
			);
		});
	});

	describe('search', () => {
		const searchFor = (query: string) => {
			mockPackageManager({
				entries: [
					entry('test_pkg1'),
					entry('test_pkg2', {
						releases: {
							'1.0.0': release('test_pkg2', '1.0.0', {
								description: 'Sensor drivers'
							})
						}
					}),
					entry('test_pkg3', {
						releases: {
							'1.0.0': release('test_pkg3', '1.0.0', {socs: ['SOC9']})
						}
					})
				]
			});

			mountPackageManager(<App />);

			cy.dataTest('package-search').type(query);
			cy.dataTest('pagination-range').should(
				'contain.text',
				'1-1 of 1'
			);
		};

		it('matches the package name', () => {
			searchFor('test_pkg1');
		});

		it('matches a version description', () => {
			searchFor('sensor');
		});

		it('matches a supported SoC', () => {
			searchFor('soc9');
		});
	});

	describe('authentication', () => {
		it('prompts to sign in when the backend reports a signed-out user', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);

			cy.dataTest('onboarding').should('be.visible');
			cy.dataTest('onboarding-sign-in').click();

			cy.then(() => {
				expect(pm.callCount(signInRequest.method)).to.equal(1);
			});
		});

		it('dismisses the sign-in prompt once the extension confirms sign-in', () => {
			mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);

			cy.dataTest('onboarding').should('be.visible');
			cy.dataTest('onboarding-sign-in').click();

			// Sign-in completes out of band: the extension runs the browser
			// flow and pushes the new status back, which is what clears the
			// prompt — clicking alone must not.
			cy.dataTest('onboarding').should('be.visible');

			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a'
				});
			});

			cy.dataTest('onboarding').should('not.exist');
			cy.dataTest('package-card-test_pkg1').should('exist');
		});

		it('shows the refresh after a login until the new packages are listed', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('package-card-test_pkg1').should('exist');

			// The login is announced at once; the new list comes later
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 1
				});
			});
			cy.dataTest('onboarding-refreshing').should(
				'contain.text',
				'Your package list is being refreshed, please stand by.'
			);
			cy.dataTest('onboarding-sign-in').should('not.exist');

			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 1
				});
			});
			cy.dataTest('onboarding-refreshing').should('exist');

			cy.then(() => {
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('onboarding').should('not.exist');
			cy.dataTest('package-card-test_pkg1').should('exist');
		});

		it('shows the refresh after a logout, then the sign-in prompt', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: true
			});

			mountPackageManager(<App />);
			cy.dataTest('package-card-test_pkg1').should('exist');
			cy.dataTest('onboarding').should('not.exist');

			// The logout is announced at once; the new list comes later
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'logged-out',
					generation: 1
				});
			});
			cy.dataTest('onboarding-refreshing').should('be.visible');
			cy.dataTest('onboarding-sign-in').should('not.exist');

			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: false,
					authSignature: 'logged-out',
					generation: 1
				});
			});
			cy.dataTest('onboarding-refreshing').should('exist');

			cy.then(() => {
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
			cy.dataTest('onboarding-sign-in').should('be.visible');
		});

		it('prompts again after a login and logout missed while hidden', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('onboarding-dismiss').click();
			cy.dataTest('onboarding').should('not.exist');

			// Shown again: the replay has the refresh and the latest status only
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'logged-out',
					generation: 2
				});
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: false,
					authSignature: 'logged-out',
					generation: 2
				});
			});
			cy.dataTest('onboarding-refreshing').should('exist');

			cy.then(() => {
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('onboarding-sign-in').should('be.visible');
		});

		it('announces the refresh to screen readers', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: true
			});

			mountPackageManager(<App />);
			cy.get('[role="status"]').should('exist').and('have.text', '');

			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'logged-out',
					generation: 1
				});
			});
			cy.get('[role="status"]').should('not.have.text', '');

			cy.then(() => {
				pm.flush(getPackageListRequest.method);
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: false,
					authSignature: 'logged-out',
					generation: 1
				});
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
		});

		it('keeps the refresh until the latest session is listed', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('package-card-test_pkg1').should('exist');

			// Log in, then log out before the login's list has loaded
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'logged-out',
					generation: 2
				});
			});
			cy.dataTest('onboarding-refreshing').should('exist');

			// The login's list does not end the logout's refresh
			cy.then(() => {
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('package-card-test_pkg1').should('exist');
			cy.dataTest('onboarding-refreshing').should('exist');

			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: false,
					authSignature: 'logged-out',
					generation: 2
				});
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
			cy.dataTest('onboarding-sign-in').should('be.visible');
		});

		it('keeps the refresh through a login, logout and login of the same account', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('package-card-test_pkg1').should('exist');

			// All three are announced before the first sync has finished
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'logged-out',
					generation: 2
				});
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 3
				});
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 1
				});
			});

			// The first login's list is for the same account, but not the last login
			cy.then(() => {
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('package-card-test_pkg1').should('exist');
			cy.dataTest('onboarding-refreshing').should('exist');

			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: false,
					authSignature: 'logged-out',
					generation: 2
				});
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 3
				});
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
			cy.dataTest('package-card-test_pkg1').should('exist');
		});

		it('ends the refresh with the latest list when an older one answers first', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('package-card-test_pkg1').should('exist');

			// A remotes change fetches the list again while the login's list loads
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(
					packageManagerRemotesUpdatedType.method,
					undefined
				);
			});
			cy.then(() => {
				expect(pm.callCount(getPackageListRequest.method)).to.equal(
					3
				);
			});

			// The login's own list is stale by now: it must not end the refresh
			cy.then(() => {
				pm.release(getPackageListRequest.method, 0);
			});
			cy.dataTest('onboarding-refreshing').should('exist');

			cy.then(() => {
				pm.release(getPackageListRequest.method, 1);
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
			cy.dataTest('package-card-test_pkg1').should('exist');
		});

		it('ends the refresh with the latest list when it answers first', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('package-card-test_pkg1').should('exist');

			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 1
				});
				sendMockMessage(
					packageManagerRemotesUpdatedType.method,
					undefined
				);
			});

			// The latest list is shown: the stale one is not waited for
			cy.then(() => {
				pm.release(getPackageListRequest.method, 1);
			});
			cy.wrap(null).should(() => {
				expect(
					store.getState().packagesReducer.packageListLoading
				).to.equal(false);
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
			cy.dataTest('package-card-test_pkg1').should('exist');

			cy.then(() => {
				pm.release(getPackageListRequest.method, 0);
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
		});

		it('shows the refresh after a dismissal, and the prompt again after a logout', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);
			cy.dataTest('onboarding-dismiss').click();
			cy.dataTest('onboarding').should('not.exist');

			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'user-a',
					generation: 1
				});
			});
			cy.dataTest('onboarding-refreshing').should('be.visible');
			cy.dataTest('onboarding-dismiss').should('not.exist');

			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a',
					generation: 1
				});
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('onboarding').should('not.exist');

			// The login ended the dismissal, so the logout ends on the prompt
			cy.then(() => {
				pm.hold(getPackageListRequest.method);
				sendMockMessage(packageListRefreshingType.method, {
					authSignature: 'logged-out',
					generation: 2
				});
			});
			cy.dataTest('onboarding-refreshing').should('be.visible');
			cy.then(() => {
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: false,
					authSignature: 'logged-out',
					generation: 2
				});
				pm.flush(getPackageListRequest.method);
			});
			cy.dataTest('onboarding-refreshing').should('not.exist');
			cy.dataTest('onboarding-sign-in').should('be.visible');
		});

		it('pins one sign-in prompt above both tabs and keeps it dismissed across them', () => {
			mockPackageManager({
				entries: [entry('test_pkg1')],
				loggedIn: false
			});

			mountPackageManager(<App />);

			cy.dataTest('onboarding').should('be.visible');
			cy.dataTest('package-manager:view-tabs:remotes').click();
			cy.dataTest('onboarding')
				.should('have.length', 1)
				.and('be.visible');

			// The side panel must fill the tab body below the banner. If it is
			// sized to the viewport instead, it overflows and gets clipped.
			cy.dataTest('remotes:add').click();
			cy.dataTest('remote-sidebar').then($panel => {
				const panel = $panel[0].getBoundingClientRect();
				const body = $panel.parent()[0].getBoundingClientRect();

				expect(panel.top).to.equal(body.top);
				expect(panel.bottom).to.equal(body.bottom);
			});
			cy.dataTest('remote-sidebar:close').click();

			cy.dataTest('onboarding-dismiss').click();
			cy.dataTest('onboarding').should('not.exist');

			cy.dataTest('package-manager:view-tabs:packages').click();
			cy.dataTest('package-card-test_pkg1').should('exist');
			cy.dataTest('onboarding').should('not.exist');
		});

		it('stays out of the way when the user is already signed in', () => {
			mockPackageManager({entries: [entry('test_pkg1')]});

			mountPackageManager(<App />);

			cy.dataTest('package-card-test_pkg1').should('exist');
			cy.dataTest('onboarding').should('not.exist');
		});

		it('reloads the catalog when the signed-in identity changes', () => {
			const pm = mockPackageManager({
				entries: [entry('test_pkg_public')],
				loggedIn: false
			});

			mountPackageManager(<App />);

			cy.dataTest('package-card-test_pkg_public').should('exist');

			// Signing in widens what the catalog returns; the webview must
			// discard the signed-out list rather than merge into it.
			cy.then(() => {
				pm.state.entries = [entry('test_pkg_private')];
				sendMockMessage(isLoggedInStatusType.method, {
					loggedIn: true,
					authSignature: 'user-a'
				});
			});

			cy.dataTest('package-card-test_pkg_private').should('exist');
			cy.dataTest('package-card-test_pkg_public').should('not.exist');
			cy.dataTest('onboarding').should('not.exist');
		});
	});
});
