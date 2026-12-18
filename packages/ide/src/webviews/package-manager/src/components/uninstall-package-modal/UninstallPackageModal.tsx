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

import {Accordion, Button} from 'cfs-react-library';
import {useState} from 'react';
import type {ReactNode} from 'react';
import {Modal} from '@common/components/modal/Modal';
import {LocalizedMessage} from '@common/components/l10n/LocalizedMessage';
import type {CfsPackageReference} from 'cfs-package-manager';
import HmcBadge from '../ui-fragments/HmcBadge';
import styles from './uninstall-package-modal.module.scss';
import IndentArrow from '../../../../common/icons/IndentArrow';

type UninstallPackageModalProps = {
	readonly isOpen: boolean;
	/** The package that will be uninstalled */
	readonly reference: CfsPackageReference | undefined;
	/** Other packages that depend on the one being uninstalled */
	readonly dependents?: CfsPackageReference[];
	/** Disables confirming, e.g. while custom remotes are indexed. */
	readonly isLocked?: boolean;
	readonly onClose: () => void;
	readonly onConfirm: () => void;
};

type RemovalAccordionProps = {
	/** The package the user selected for removal. */
	readonly selected: CfsPackageReference;
	/** Parent packages that depend on it and will also be uninstalled. */
	readonly parents: CfsPackageReference[];
	readonly label: ReactNode;
	readonly parentLabel: ReactNode;
};

/**
 * Renders the selected package as an accordion whose body lists the parent
 * packages that will also be uninstalled (each tagged as a parent package).
 */
function RemovalAccordion({
	selected,
	parents,
	label,
	parentLabel
}: RemovalAccordionProps) {
	const [open, setOpen] = useState(true);

	return (
		<div className={styles.removalSection}>
			<span className={styles.removalLabel}>{label}</span>
			<Accordion
				className={styles.removalAccordion}
				open={open}
				title={
					<div className={styles.accordionTitle}>
						<span className={styles.accordionName}>
							{selected.name}
						</span>
						<span className={styles.accordionVersion}>
							v{selected.version}
						</span>
					</div>
				}
				onToggle={() => {
					setOpen(isOpen => !isOpen);
				}}
			>
				<ul
					data-test='uninstall-dependents'
					className={styles.parentList}
				>
					{parents.map(parent => (
						<li
							key={`${parent.name}/${parent.version}`}
							data-test={`uninstall-dependent-${parent.name}`}
							className={styles.parentItem}
						>
							<span className={styles.parentArrow} aria-hidden='true'>
								<IndentArrow />
							</span>
							<span className={styles.parentName}>{parent.name}</span>
							<span className={styles.parentVersion}>
								v{parent.version}
							</span>
							<HmcBadge className={styles.parentBadge}>
								{parentLabel}
							</HmcBadge>
						</li>
					))}
				</ul>
			</Accordion>
		</div>
	);
}

export default function UninstallPackageModal({
	isOpen,
	reference,
	dependents,
	isLocked = false,
	onClose,
	onConfirm
}: UninstallPackageModalProps) {
	if (!reference) return null;

	const parentPackages = dependents ?? [];
	const showDependents = parentPackages.length > 0;

	// Total packages removed = the selected one plus any parents that depend on it.
	const totalCount = 1 + parentPackages.length;

	return (
		<div className={styles.container}>
			<Modal
				isOpen={isOpen}
				handleModalClose={onClose}
				titleId={`uninstall-package-modal-title-${reference.name.replace(
					/[^A-Za-z0-9_-]/g,
					'-'
				)}`}
				title={
					<LocalizedMessage id='packageCard.uninstallModal.title' />
				}
				footer={
					<>
						<Button
							appearance='secondary'
							dataTest='uninstall-cancel'
							onClick={onClose}
						>
							<LocalizedMessage id='packageCard.uninstallModal.cancel' />
						</Button>
						<Button
							appearance='primary'
							dataTest='uninstall-confirm'
							disabled={isLocked}
							onClick={onConfirm}
						>
							{showDependents ? (
								<LocalizedMessage id='packageCard.uninstallModal.confirmAll' />
							) : (
								<LocalizedMessage id='packageCard.uninstallModal.confirm' />
							)}
						</Button>
					</>
				}
			>
				<div className={styles.uninstallModalContent}>
					{totalCount > 1 && (
						<p className={styles.uninstallModalDescription}>
							<LocalizedMessage
								id='packageCard.uninstallModal.countMessage'
								params={{count: String(totalCount)}}
							/>
						</p>
					)}

					<p className={styles.uninstallModalDescription}>
						{showDependents ? (
							<LocalizedMessage
								id='packageCard.uninstallModal.dependentsMessage'
								params={{name: reference.name}}
							/>
						) : (
							<LocalizedMessage id='packageCard.uninstallModal.message' />
						)}
					</p>

					{showDependents && (
						<RemovalAccordion
							selected={reference}
							parents={parentPackages}
							label={
								<LocalizedMessage id='packageCard.uninstallModal.packageForRemoval' />
							}
							parentLabel={
								<LocalizedMessage id='packageCard.uninstallModal.parentPackage' />
							}
						/>
					)}

					<span className={styles.uninstallModalDescription}>
						<LocalizedMessage id='packageCard.uninstallModal.continue' />
					</span>
				</div>
			</Modal>
		</div>
	);
}
