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
import {useCallback, useState} from 'react';
import {useMessenger} from '@common/contexts/MessengerContext';
import type {WestProjectResolution} from '@west-editor/types';
import {
	westEditorResolveProjectRequest,
	westEditorResolveProjectsRequest
} from '@west-editor/messages';
import {getErrorMessage} from '../utils/error-message';

/** Where settling one project stands: running, or failed with why. */
export type ProjectResolutionState = Readonly<{
	pending: boolean;
	error?: string;
}>;

/** Where the last update of several projects at once stands. */
export type BulkResolutionState = Readonly<{
	pending: boolean;
	/** The projects it could not update, in the order asked; empty once dismissed. */
	failed: readonly string[];
}>;

export type ProjectResolution = Readonly<{
	/** By project name; a project with nothing running or failed is absent. */
	states: Readonly<Record<string, ProjectResolutionState>>;
	/** Asks the host to settle project `name`; its state follows the request. */
	resolve: (name: string, action: WestProjectResolution) => void;
	/** Clears project `name`'s error. */
	dismiss: (name: string) => void;
	/** The last update of several projects at once. */
	bulk: BulkResolutionState;
	/** Asks the host to settle projects `names` together; each state follows. */
	resolveAll: (
		names: readonly string[],
		action: WestProjectResolution
	) => void;
	/** Forgets which projects the last bulk update failed; their errors stay. */
	dismissBulk: () => void;
}>;

const IDLE: BulkResolutionState = {pending: false, failed: []};

/**
 * Settles projects whose checkout and manifest differ through the host, one
 * project or several at once. Keyed by name, so filtering or reloading
 * the manifest never moves a state to another card.
 * @returns Every project's state, and how to start or clear one.
 */
export function useProjectResolution(): ProjectResolution {
	const messenger = useMessenger();
	const [states, setStates] = useState<
		Record<string, ProjectResolutionState>
	>({});

	const [bulk, setBulk] = useState<BulkResolutionState>(IDLE);

	const set = useCallback(
		(name: string, state: ProjectResolutionState | undefined) => {
			setStates(previous => {
				const {[name]: _, ...rest} = previous;

				return state ? {...rest, [name]: state} : rest;
			});
		},
		[]
	);

	const resolve = useCallback(
		(name: string, action: WestProjectResolution) => {
			set(name, {pending: true});

			messenger
				.sendRequest(
					westEditorResolveProjectRequest,
					{type: 'extension'},
					{name, action}
				)
				.then(() => {
					set(name, undefined);
				})
				.catch((error: unknown) => {
					set(name, {pending: false, error: getErrorMessage(error)});
				});
		},
		[messenger, set]
	);

	const dismiss = useCallback(
		(name: string) => {
			set(name, undefined);
		},
		[set]
	);

	const resolveAll = useCallback(
		(names: readonly string[], action: WestProjectResolution) => {
			const settle = (failures: Record<string, string>) => {
				setStates(previous => {
					const next = {...previous};

					for (const name of names) {
						if (name in failures) {
							next[name] = {pending: false, error: failures[name]};
						} else {
							delete next[name];
						}
					}

					return next;
				});
				setBulk({
					pending: false,
					failed: names.filter(name => name in failures)
				});
			};

			setStates(previous => ({
				...previous,
				...Object.fromEntries(
					names.map(name => [name, {pending: true}])
				)
			}));
			setBulk({pending: true, failed: []});

			messenger
				.sendRequest(
					westEditorResolveProjectsRequest,
					{type: 'extension'},
					{names: [...names], action}
				)
				.then(settle)
				.catch((error: unknown) => {
					const message = getErrorMessage(error);

					settle(
						Object.fromEntries(names.map(name => [name, message]))
					);
				});
		},
		[messenger]
	);

	const dismissBulk = useCallback(() => {
		setBulk(previous => ({...previous, failed: []}));
	}, []);

	return {states, resolve, dismiss, bulk, resolveAll, dismissBulk};
}
