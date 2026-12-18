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
import {useState} from 'react';
import {
	Button,
	CloseIcon,
	InlineMessage,
	ProgressRing
} from 'cfs-react-library';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {localizeWithArgs} from '@common/utils/string';
import styles from './OutOfSyncSummary.module.scss';

type OutOfSyncSummaryProps = Readonly<{
	/** Projects whose checkout differs from the manifest in any way. */
	outOfSync: number;
	/** Of those, the ones the buttons can settle; none disables them. */
	targets: number;
	/** An update of several projects is running. */
	pending: boolean;
	/** Projects the last update of several failed for, in order. */
	failed: readonly string[];
	/** The manifest is read-only, so it cannot take the checkouts. */
	readOnly: boolean;
	onUpdateManifest: () => void;
	onUpdateProjects: () => void;
	/** Closes the failure summary. */
	onDismiss: () => void;
	/** Brings failed project `name`'s card, and its error, into view. */
	onReveal: (name: string) => void;
}>;

/**
 * The Projects tab summary: how many projects are out of sync, with buttons
 * to update them all, and which ones the last such update failed for.
 * Renders nothing when there is neither.
 */
export default function OutOfSyncSummary({
	outOfSync,
	targets,
	pending,
	failed,
	readOnly,
	onUpdateManifest,
	onUpdateProjects,
	onDismiss,
	onReveal
}: OutOfSyncSummaryProps) {
	const l10n = useLocaleContext();
	const [expanded, setExpanded] = useState(false);

	if (outOfSync === 0 && failed.length === 0) return null;

	return (
		<div className={styles.summary}>
			{outOfSync > 0 && (
				<InlineMessage
					type='warning'
					className={styles.message}
					dataTest='west-editor:out-of-sync'
				>
					<div className={styles.content}>
						<span className={styles.text}>
							{outOfSync === 1
								? l10n?.projects.outOfSyncOne
								: localizeWithArgs(l10n, 'projects.outOfSync', {
										count: outOfSync
									})}
						</span>
						{pending ? (
							<ProgressRing
								className={styles.spinner}
								aria-label={l10n?.projects.updating}
								dataTest='west-editor:out-of-sync-resolving'
							/>
						) : (
							<>
								<Button
									appearance='secondary'
									disabled={readOnly || targets === 0}
									dataTest='west-editor:out-of-sync-update-manifest'
									onClick={onUpdateManifest}
								>
									<span
										slot='start'
										className='codicon codicon-arrow-up'
										aria-hidden
									/>
									{l10n?.projects.updateManifest}
								</Button>
								<Button
									appearance='secondary'
									disabled={targets === 0}
									dataTest='west-editor:out-of-sync-update-projects'
									onClick={onUpdateProjects}
								>
									<span
										slot='start'
										className='codicon codicon-arrow-down'
										aria-hidden
									/>
									{l10n?.projects.updateProjects}
								</Button>
							</>
						)}
					</div>
				</InlineMessage>
			)}
			{failed.length > 0 && (
				<InlineMessage
					type='error'
					className={styles.message}
					dataTest='west-editor:bulk-error'
				>
					<div className={styles.content}>
						<span className={styles.text}>
							{failed.length === 1
								? l10n?.projects.bulkFailedOne
								: localizeWithArgs(l10n, 'projects.bulkFailed', {
										count: failed.length
									})}
						</span>
						<Button
							appearance='icon'
							ariaLabel={
								expanded
									? l10n?.projects.hideFailures
									: l10n?.projects.showFailures
							}
							dataTest='west-editor:bulk-error-toggle'
							onClick={() => {
								setExpanded(!expanded);
							}}
						>
							<span
								className={`codicon codicon-chevron-${expanded ? 'up' : 'down'}`}
								aria-hidden
							/>
						</Button>
						<Button
							appearance='icon'
							ariaLabel={l10n?.projects.dismissError}
							dataTest='west-editor:bulk-error-dismiss'
							onClick={onDismiss}
						>
							<CloseIcon />
						</Button>
					</div>
					{expanded && (
						<ul className={styles.failures}>
							{failed.map((name, index) => (
								<li key={name}>
									<button
										type='button'
										className={styles.project}
										aria-label={localizeWithArgs(
											l10n,
											'projects.revealProject',
											{name}
										)}
										data-test={`west-editor:bulk-error-project-${index}`}
										onClick={() => {
											onReveal(name);
										}}
									>
										{name}
									</button>
								</li>
							))}
						</ul>
					)}
				</InlineMessage>
			)}
		</div>
	);
}
