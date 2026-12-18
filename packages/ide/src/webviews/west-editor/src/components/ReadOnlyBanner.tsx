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
import {Button, InfoIcon} from 'cfs-react-library';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {useWestEditor} from '../contexts/WestEditorContext';
import styles from './ReadOnlyBanner.module.scss';

/**
 * The ribbon above the tabs of a read-only manifest: why it is read-only and,
 * outside the workspace, the Edit button that unlocks it. Renders nothing for
 * an editable manifest.
 */
export default function ReadOnlyBanner() {
	const l10n = useLocaleContext();
	const {access, unlock} = useWestEditor();

	if (access !== 'outside-workspace' && access !== 'package') {
		return null;
	}

	return (
		<div className={styles.banner} data-test='west-editor:read-only'>
			<InfoIcon className={styles.icon} width={16} height={16} />
			<span
				className={styles.message}
				data-test='west-editor:read-only-message'
			>
				{l10n?.readOnly.message[access]}
			</span>
			{access === 'outside-workspace' && (
				<Button
					appearance='secondary'
					dataTest='west-editor:read-only-edit'
					onClick={unlock}
				>
					{l10n?.readOnly.edit}
				</Button>
			)}
		</div>
	);
}
