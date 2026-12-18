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
import {useEffect, useMemo, useState} from 'react';
import {Card, EmptyState} from 'cfs-react-library';
import type {
	WestProject,
	WestProjectStatus
} from '@west-editor/types';
import {westEditorRevealProjectRequest} from '@west-editor/messages';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {useMessenger} from '@common/contexts/MessengerContext';
import {localizeWithArgs} from '@common/utils/string';
import {useWestEditor} from '../contexts/WestEditorContext';
import {
	resolveProjectPath,
	resolveProjectUrl
} from '../utils/project-resolution';
import {
	EMPTY_PROJECT_FILTERS,
	type ProjectFilters,
	hasActiveFilters,
	matchesFilters,
	visibleStatusFilters
} from '../utils/project-filters';
import {matchesSearch} from '../utils/project-search';
import {projectCardId} from '../utils/project-card-id';
import type {ProjectResolution} from '../hooks/useProjectResolution';
import OutOfSyncSummary from './OutOfSyncSummary';
import ProjectCard from './ProjectCard';
import ProjectsToolbar from './ProjectsToolbar';
import styles from './Section.module.scss';

/** Badges for a checkout that differs from the manifest. */
const OUT_OF_SYNC: ReadonlySet<WestProjectStatus | undefined> =
	new Set([
		'different-revision',
		'modified-files',
		'untracked-files'
	]);

function isRevealable(status: WestProjectStatus | undefined) {
	return (
		status !== undefined &&
		status !== 'not-cloned' &&
		status !== 'disabled'
	);
}

type ProjectsSectionProps = Readonly<{
	search: string;
	onSearchChange: (search: string) => void;
	filters: ProjectFilters;
	onFiltersChange: (filters: ProjectFilters) => void;
	/** Updates running or failed, owned by the caller so they outlive a tab switch. */
	resolution: ProjectResolution;
}>;

/**
 * The repositories the manifest pulls in, one card each. Search and filters
 * are owned by the caller so they outlive a switch to another tab.
 */
export default function ProjectsSection({
	search,
	onSearchChange,
	filters,
	onFiltersChange,
	resolution
}: ProjectsSectionProps) {
	const l10n = useLocaleContext();
	const messenger = useMessenger();
	const {manifest, groups, statuses, readOnly, updateManifest} =
		useWestEditor();
	const remoteNames = useMemo(
		() => manifest?.remotes?.map(remote => remote.name) ?? [],
		[manifest?.remotes]
	);
	// A failed project to scroll to once the cleared filters show its card
	const [revealing, setRevealing] = useState<string>();

	useEffect(() => {
		if (revealing === undefined) return;

		setRevealing(undefined);

		const index =
			manifest?.projects?.findIndex(
				project => project.name === revealing
			) ?? -1;
		const card =
			index < 0
				? null
				: document.getElementById(projectCardId(index));

		if (!card) return;

		card.scrollIntoView({block: 'center'});
		// Cards take no focus of their own; this one does, for keyboard users
		card.tabIndex = -1;
		card.focus({preventScroll: true});
	}, [revealing, manifest?.projects]);

	if (!manifest) return null;

	const projects = manifest.projects ?? [];

	const commit = (next: WestProject[]) => {
		updateManifest({
			...manifest,
			projects: next.length > 0 ? next : undefined
		});
	};

	// Spreads the whole project on purpose: `applyManifestEdits` replaces an
	// entry rather than merging it, so an omitted key is deleted and a
	// leftover key grafts onto the entry that follows. Do not narrow this to
	// a partial payload.
	const patch = (index: number, changes: Partial<WestProject>) => {
		commit(
			projects.map((project, i) =>
				i === index ? {...project, ...changes} : project
			)
		);
	};

	// Pairs the entry with its position before filtering: `patch` and `commit`
	// address the manifest by index, so a filtered list must carry the
	// original index rather than its own.
	const matches = projects
		.map((project, index) => ({project, index}))
		.filter(
			({project}) =>
				matchesSearch(project.name, search) &&
				matchesFilters(
					project,
					manifest,
					filters,
					statuses?.[project.name]
				)
		);

	// Statuses also cover workspace projects this manifest does not list
	const outOfSync = projects.filter(project =>
		OUT_OF_SYNC.has(statuses?.[project.name])
	);
	// Only a different revision can be settled from here, and never twice
	const targets = outOfSync
		.filter(
			project =>
				statuses?.[project.name] === 'different-revision' &&
				!resolution.states[project.name]?.pending
		)
		.map(project => project.name);

	return (
		<>
			<OutOfSyncSummary
				outOfSync={outOfSync.length}
				targets={targets.length}
				pending={resolution.bulk.pending}
				failed={resolution.bulk.failed}
				readOnly={readOnly}
				onUpdateManifest={() => {
					resolution.resolveAll(targets, 'update-manifest');
				}}
				onUpdateProjects={() => {
					resolution.resolveAll(targets, 'update-project');
				}}
				onDismiss={resolution.dismissBulk}
				onReveal={name => {
					onSearchChange('');
					onFiltersChange(EMPTY_PROJECT_FILTERS);
					setRevealing(name);
				}}
			/>
			<ProjectsToolbar
				search={search}
				filters={filters}
				// Statuses also cover workspace projects this manifest does not
				// list, so only the manifest's own projects decide the chips.
				statusFilters={visibleStatusFilters(
					projects.map(project => statuses?.[project.name]),
					filters.statuses
				)}
				groups={groups}
				remotes={remoteNames}
				onSearchChange={onSearchChange}
				onFiltersChange={onFiltersChange}
			/>
			<section className={styles.section}>
				{projects.length === 0 && (
					<p className={styles.empty}>{l10n?.projects.empty}</p>
				)}
				{projects.length > 0 && matches.length === 0 && (
					<Card disableHoverEffects>
						<div className={styles.noResults}>
							<EmptyState
								type='info'
								title={l10n?.projects.noResultsTitle}
								description={
									search.trim() === '' && hasActiveFilters(filters)
										? l10n?.projects.noResultsFiltersDescription
										: localizeWithArgs(
												l10n,
												'projects.noResultsDescription',
												{search}
											)
								}
								dataTest='west-editor:projects-no-results'
							/>
						</div>
					</Card>
				)}
				{matches.map(({project, index}) => (
					<ProjectCard
						// eslint-disable-next-line react/no-array-index-key
						key={`project-${index}`}
						project={project}
						resolvedUrl={resolveProjectUrl(project, manifest)}
						effectivePath={resolveProjectPath(project)}
						inheritedRevision={manifest.defaults?.revision}
						index={index}
						searchTerm={search}
						availableGroups={groups}
						status={statuses ? statuses[project.name] : 'loading'}
						disabled={readOnly}
						resolving={resolution.states[project.name]?.pending}
						resolveError={resolution.states[project.name]?.error}
						onUpdateManifest={() => {
							resolution.resolve(project.name, 'update-manifest');
						}}
						onUpdateProject={() => {
							resolution.resolve(project.name, 'update-project');
						}}
						onDismissResolveError={() => {
							resolution.dismiss(project.name);
						}}
						onRevisionChange={value => {
							patch(index, {revision: value || undefined});
						}}
						onGroupsChange={next => {
							patch(index, {
								groups: next.length > 0 ? next : undefined
							});
						}}
						onDelete={() => {
							commit(projects.filter((_, i) => i !== index));
						}}
						onRevealPath={
							isRevealable(statuses?.[project.name])
								? () => {
										void messenger.sendRequest(
											westEditorRevealProjectRequest,
											{type: 'extension'},
											{
												name: project.name,
												path: resolveProjectPath(project)
											}
										);
									}
								: undefined
						}
						onCopy={text => {
							void navigator.clipboard.writeText(text);
						}}
					/>
				))}
			</section>
		</>
	);
}
