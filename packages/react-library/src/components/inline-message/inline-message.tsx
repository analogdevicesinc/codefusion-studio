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

import type {ReactNode} from 'react';

import CircledCheckmarkIcon from '../icons/circled-checkmark-icon';
import ConflictIcon from '../icons/conflict-icon';
import InfoIcon from '../icons/info-icon';
import WarningIcon from '../icons/warning-icon';
import ProgressRing from '../progress-ring/progress-ring';

import styles from './inline-message.module.scss';

type InlineMessageProps = Readonly<{
	className?: string;
	children?: ReactNode;
	type?: 'info' | 'warning' | 'error' | 'success' | 'loading';
	dataTest?: string;
	// Wraps long messages onto multiple lines instead of truncating them
	multiline?: boolean;
}>;

const iconMap = {
	info: <InfoIcon width={16} height={16} />,
	warning: <WarningIcon width={16} height={16} />,
	error: <ConflictIcon width={16} height={16} />,
	success: (
		<div className={styles.success}>
			<CircledCheckmarkIcon width={16} height={16} />
		</div>
	),
	loading: <ProgressRing size={16} className={styles.loading} />
};

export default function InlineMessage({
	className,
	children,
	type = 'info',
	dataTest,
	multiline = false
}: InlineMessageProps) {
	return (
		<div
			className={
				styles.inlineMessage +
				(multiline ? ` ${styles.multiline}` : '') +
				(className ? ` ${className}` : '')
			}
			data-test={dataTest}
		>
			<div className={styles.icon}>{iconMap[type]}</div>
			<div className={styles.message}>{children}</div>
		</div>
	);
}
