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
import {
	Button,
	Card,
	CloseIcon,
	CopyIcon,
	DeleteIcon,
	Divider,
	InlineMessage,
	LinkIcon,
	ProgressRing,
	TextField,
	Tooltip,
	TruncatedText
} from 'cfs-react-library';
import type {WestProject} from '@west-editor/types';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {localizeWithArgs} from '@common/utils/string';
import HighlightedText from './HighlightedText';
import ProjectGroups from './ProjectGroups';
import StatusBadge, {type BadgeStatus} from './StatusBadge';
import {projectCardId} from '../utils/project-card-id';
import styles from './ProjectCard.module.scss';

type ProjectCardProps = Readonly<{
	/** The manifest entry, for its identity and its raw values. */
	project: WestProject;
	/** Fetch URL west resolves for this project; the URL row is omitted without one. */
	resolvedUrl?: string;
	/** Checkout path west resolves for this project. */
	effectivePath: string;
	/** Revision inherited from `defaults`, shown as a placeholder only. */
	inheritedRevision?: string;
	/** Position in the manifest, used for the test hooks. */
	index: number;
	/** Active search text; every occurrence in the name is highlighted. */
	searchTerm?: string;
	/** Every group the manifest knows about, offered when adding one. */
	availableGroups: string[];
	/** How the project on disk compares with the manifest, or `loading`; no badge without one. */
	status?: BadgeStatus;
	/** Disables every control that changes the manifest, for a read-only one. */
	disabled?: boolean;
	/** An update of the manifest or the project is running: a spinner replaces its buttons. */
	resolving?: boolean;
	/** Why the last update failed, shown under the name until dismissed. */
	resolveError?: string;
	onUpdateManifest: () => void;
	onUpdateProject: () => void;
	onDismissResolveError: () => void;
	onRevisionChange: (revision: string) => void;
	onGroupsChange: (groups: string[]) => void;
	onDelete: () => void;
	onRevealPath?: () => void;
	onCopy: (text: string) => void;
}>;

/**
 * One project in the manifest: its name, the revision it tracks, and where
 * west puts it and fetches it from.
 *
 * Presentational - every derived value arrives as a prop, so the raw
 * `project.path` and `project.revision` are never the thing rendered.
 */
export default function ProjectCard({
	project,
	resolvedUrl,
	effectivePath,
	inheritedRevision,
	index,
	searchTerm = '',
	availableGroups,
	status,
	disabled = false,
	resolving = false,
	resolveError,
	onUpdateManifest,
	onUpdateProject,
	onDismissResolveError,
	onRevisionChange,
	onGroupsChange,
	onDelete,
	onRevealPath,
	onCopy
}: ProjectCardProps) {
	const l10n = useLocaleContext();
	const pathText = (
		<TruncatedText
			title={effectivePath}
			dataTest={`west-editor:project-path-${index}`}
		>
			{effectivePath}
		</TruncatedText>
	);
	const urlText = resolvedUrl && (
		<TruncatedText
			title={resolvedUrl}
			dataTest={`west-editor:project-url-${index}`}
		>
			{resolvedUrl}
		</TruncatedText>
	);

	return (
		<Card
			disableHoverEffects
			id={projectCardId(index)}
			testId={`west-editor:project-card-${index}`}
		>
			<div className={styles.card}>
				<div className={styles.header}>
					<div className={styles.title}>
						<h2
							className={styles.name}
							title={project.name}
							data-test={`west-editor:project-name-${index}`}
						>
							<HighlightedText
								text={project.name}
								match={searchTerm}
							/>
						</h2>
						{status && (
							<StatusBadge
								status={status}
								dataTest={`west-editor:project-status-${index}`}
							/>
						)}
					</div>
					<div className={styles.actions}>
						{resolving && (
							<ProgressRing
								className={styles.spinner}
								aria-label={l10n?.projects.updating}
								dataTest={`west-editor:project-resolving-${index}`}
							/>
						)}
						{!resolving && status === 'different-revision' && (
							<>
								<Button
									appearance='secondary'
									disabled={disabled}
									dataTest={`west-editor:project-update-manifest-${index}`}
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
									dataTest={`west-editor:project-update-project-${index}`}
									onClick={onUpdateProject}
								>
									<span
										slot='start'
										className='codicon codicon-arrow-down'
										aria-hidden
									/>
									{l10n?.projects.updateProject}
								</Button>
							</>
						)}
						<Button
							appearance='icon'
							ariaLabel={l10n?.projects.remove}
							disabled={disabled}
							dataTest={`west-editor:project-remove-${index}`}
							onClick={onDelete}
						>
							<DeleteIcon />
						</Button>
					</div>
				</div>
				{resolveError && (
					<InlineMessage
						type='error'
						className={styles.resolveError}
						dataTest={`west-editor:project-resolve-error-${index}`}
					>
						<div className={styles.resolveErrorContent}>
							<span className={styles.resolveErrorText}>
								{localizeWithArgs(l10n, 'projects.updateFailed', {
									message: resolveError
								})}
							</span>
							<Button
								appearance='icon'
								ariaLabel={l10n?.projects.dismissError}
								dataTest={`west-editor:project-resolve-error-dismiss-${index}`}
								onClick={onDismissResolveError}
							>
								<CloseIcon />
							</Button>
						</div>
					</InlineMessage>
				)}
				<Divider className={styles.divider} />
				<div className={styles.row}>
					<div className={styles.revision}>
						<TextField
							fullWidth
							size='small'
							label={
								<span className={styles.label}>
									{l10n?.projects.revision}
								</span>
							}
							placeholder={inheritedRevision}
							inputVal={project.revision ?? ''}
							isDisabled={disabled}
							dataTest={`west-editor:project-revision-${index}`}
							onInputChange={onRevisionChange}
						/>
					</div>
					<div className={styles.groups}>
						<span className={styles.label}>
							{l10n?.projects.groups}
						</span>
						<ProjectGroups
							groups={project.groups ?? []}
							availableGroups={availableGroups}
							index={index}
							disabled={disabled}
							onChange={onGroupsChange}
						/>
					</div>
				</div>
				<Divider className={styles.divider} />
				<div className={styles.row}>
					<div className={styles.links}>
						<div className={styles.link}>
							<span
								className={`codicon codicon-folder ${styles.icon}`}
								aria-hidden
							/>
							{onRevealPath ? (
								<button
									type='button'
									className={`${styles.linkText} ${styles.clickable}`}
									onClick={onRevealPath}
								>
									{pathText}
								</button>
							) : (
								<span className={styles.linkText}>{pathText}</span>
							)}
							<Tooltip title={l10n?.projects.copyPath} type='short'>
								<Button
									appearance='icon'
									className={styles.copyButton}
									ariaLabel={l10n?.projects.copyPath}
									dataTest={`west-editor:project-copy-path-${index}`}
									onClick={() => {
										onCopy(effectivePath);
									}}
								>
									<CopyIcon />
								</Button>
							</Tooltip>
						</div>
						{resolvedUrl && (
							<div className={styles.link}>
								<LinkIcon className={styles.icon} aria-hidden />
								{/^https?:\/\//i.test(resolvedUrl) ? (
									<a
										href={resolvedUrl}
										className={`${styles.linkText} ${styles.clickable}`}
									>
										{urlText}
									</a>
								) : (
									<span className={styles.linkText}>{urlText}</span>
								)}
								<Tooltip title={l10n?.projects.copyUrl} type='short'>
									<Button
										appearance='icon'
										className={styles.copyButton}
										ariaLabel={l10n?.projects.copyUrl}
										dataTest={`west-editor:project-copy-url-${index}`}
										onClick={() => {
											onCopy(resolvedUrl);
										}}
									>
										<CopyIcon />
									</Button>
								</Tooltip>
							</div>
						)}
					</div>
				</div>
			</div>
		</Card>
	);
}
