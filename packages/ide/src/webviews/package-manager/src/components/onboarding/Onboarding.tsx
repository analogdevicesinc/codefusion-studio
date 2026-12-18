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

import {useEffect, useState} from 'react';
import styles from './onboarding.module.scss';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {useMessenger} from '../../../../common/contexts/MessengerContext';
import {signInRequest} from '../../../../../constants/messages/package-manager-messages';
import {
	useIsLoggedIn,
	useIsRefreshingSession
} from '../../state/slices/packages/packages.selector';
import {Button, CloseIcon, InlineMessage} from 'cfs-react-library';

export default function Onboarding() {
	const l10n = useLocaleContext()?.onboarding;
	const messenger = useMessenger();
	const [isDismissed, setIsDismissed] = useState(false);
	const isLoggedIn = useIsLoggedIn();
	// Shown after a login or logout until the new session's packages are
	// listed, even if the sign-in prompt was dismissed
	const isRefreshing = useIsRefreshingSession();

	const isVisible = isRefreshing || (!isLoggedIn && !isDismissed);

	// A dismissal lasts until the next login or logout, even one missed while hidden
	useEffect(() => {
		if (isLoggedIn || isRefreshing) {
			setIsDismissed(false);
		}
	}, [isLoggedIn, isRefreshing]);

	// Announces the refresh to screen readers; it must exist before its text changes
	const status = (
		<div role='status' className={styles.visuallyHidden}>
			{isRefreshing ? l10n?.refreshing : ''}
		</div>
	);

	const onDismiss = () => {
		setIsDismissed(true);
	};

	const handleSignIn = async () => {
		await messenger.sendRequest(signInRequest, {type: 'extension'});
	};

	const banner = (
		<div data-test='onboarding' className={styles.container}>
			<div className={styles.frame}>
				<div className={styles.textFrame}>
					<span className={styles.signInHeader}>{l10n?.title}</span>
					<span className={styles.signInDesc}>
						{l10n?.description}
					</span>
				</div>
				{isRefreshing ? (
					<InlineMessage
						type='loading'
						dataTest='onboarding-refreshing'
						className={styles.refreshing}
					>
						{l10n?.refreshing}
					</InlineMessage>
				) : (
					<Button
						appearance='primary'
						dataTest='onboarding-sign-in'
						onClick={handleSignIn}
					>
						{l10n?.signIn}
					</Button>
				)}
			</div>

			{/* The refresh ends by itself; only the sign-in prompt is dismissed */}
			{!isRefreshing && (
				<Button
					appearance='icon'
					ariaLabel={l10n?.dismiss ?? 'Dismiss'}
					className={styles.dismissButton}
					dataTest='onboarding-dismiss'
					onClick={onDismiss}
				>
					<CloseIcon />
				</Button>
			)}
		</div>
	);

	return (
		<>
			{status}
			{isVisible && banner}
		</>
	);
}
