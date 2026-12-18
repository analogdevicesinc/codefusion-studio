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
	ConfiguredFirewallInitiator,
	ConfiguredFirewallResponder,
	ConfiguredFirewallResponderOverride,
	ConfiguredFirewallZone,
	FirewallConfig
} from 'cfs-types';
import type {
	FirewallState,
	FirewallStatusOption,
	FirewallZone,
	FirewallZoneAccessModeId,
	ResponderConfig,
	UnresolvedFirewallEntry
} from '../types/firewall';
import {getFirewallZoneAccessMode} from '../screens/firewall-config/firewall-zones/constants';
import {
	findInitiatorChild,
	findInitiatorGroupName,
	findResponderChild,
	findResponderGroupName,
	getEntryKey,
	parseEntryKey
} from '../screens/firewall-config/firewall-data';
import {formatSocAddress} from './firewall';

const VALID_FIREWALL_STATUS_VALUES = new Set<string>([
	'enabled',
	'overrideAllBlocked',
	'overrideAllOpen'
]);

/**
 * Normalizes a file path by replacing backslashes with forward slashes.
 */
function normalizePath(filePath: string): string {
	return filePath.replace(/\\/g, '/');
}

/**
 * Persists a zone initiator with the group that defines it, since an initiator
 * name is only unique within its group.
 */
function formatInitiatorForPersistence(
	group: string,
	name: string
): ConfiguredFirewallInitiator {
	return {Name: name, Group: group};
}

/**
 * Persists a zone responder with the group that defines it, since a responder
 * name is only unique within its group.
 */
function formatResponderForPersistence(
	group: string,
	name: string,
	startAddress?: string
): ConfiguredFirewallResponder {
	return {
		Name: name,
		Group: group,
		...(startAddress ? {BaseAddress: startAddress} : {})
	};
}

/**
 * Resolves the group a persisted initiator belongs to. A stored group is
 * authoritative, since a name lookup could select a same-named initiator in
 * another group; only an initiator written without a group is found by name.
 * @returns The group name, or `undefined` when the initiator does not resolve.
 */
function resolvePersistedInitiatorGroup(
	name: string,
	group?: string
): string | undefined {
	if (!group) return findInitiatorGroupName(name);

	return findInitiatorChild(group, name) ? group : undefined;
}

/**
 * Resolves the group a persisted responder belongs to. A stored group is
 * authoritative, since a name lookup could select a same-named responder in
 * another group; only a responder written without a group is found by name.
 * @returns The group name, or `undefined` when the responder does not resolve.
 */
function resolvePersistedResponderGroup(
	name: string,
	group?: string
): string | undefined {
	if (!group) return findResponderGroupName(name);

	return findResponderChild(group, name) ? group : undefined;
}

/**
 * Keeps the overrides that belong to a responder some zone still holds as
 * unresolved. An override with a group must name the same group and responder;
 * a name-only override is kept when its name resolves nowhere in the data
 * model but matches an unresolved responder.
 */
function pickUnresolvedResponderOverrides(
	overrides: ConfiguredFirewallResponderOverride[],
	zones: FirewallZone[]
): ConfiguredFirewallResponderOverride[] {
	const unresolvedResponders = zones.flatMap(
		zone => zone.unresolvedResponders ?? []
	);
	const unresolvedKeys = new Set(
		unresolvedResponders.map(entry =>
			getEntryKey('responders', entry.group, entry.name)
		)
	);
	const unresolvedNames = new Set(
		unresolvedResponders.map(entry => entry.name)
	);

	return overrides.filter(override =>
		override.Group
			? unresolvedKeys.has(
					getEntryKey('responders', override.Group, override.Name)
				)
			: unresolvedNames.has(override.Name) &&
				!findResponderGroupName(override.Name)
	);
}

/**
 * Formats a zone for persistence, stripping the frontend-only `id` and the
 * access mode derived from `AccessModes`.
 */
function formatZoneForPersistence(
	zone: FirewallZone,
	responderConfigs: Record<string, ResponderConfig>
): ConfiguredFirewallZone {
	const entries = (zone.selectedFirewalls ?? []).flatMap(key => {
		const parsed = parseEntryKey(key);

		return parsed ? [{key, ...parsed}] : [];
	});

	return {
		Name: zone.name,
		...(zone.description ? {Description: zone.description} : {}),
		Initiators: [
			...entries
				.filter(entry => entry.column === 'initiators')
				.map(entry =>
					formatInitiatorForPersistence(entry.parent, entry.child)
				),
			...(zone.unresolvedInitiators ?? []).map(entry =>
				formatInitiatorForPersistence(entry.group, entry.name)
			)
		],
		Responders: [
			...entries
				.filter(entry => entry.column === 'responders')
				.map(entry =>
					formatResponderForPersistence(
						entry.parent,
						entry.child,
						responderConfigs[entry.key]?.startAddress
					)
				),
			...(zone.unresolvedResponders ?? []).map(entry =>
				formatResponderForPersistence(
					entry.group,
					entry.name,
					entry.baseAddress
				)
			)
		],
		AccessModes: {
			NonSecureNonPrivileged: zone.accessModes.nonSecureNonPrivileged,
			NonSecurePrivileged: zone.accessModes.nonSecurePrivileged,
			SecureNonPrivileged: zone.accessModes.secureNonPrivileged,
			SecurePrivileged: zone.accessModes.securePrivileged
		}
	};
}

function formatResponderOverridesForPersistence(
	responderConfigs: Record<string, ResponderConfig>
): ConfiguredFirewallResponderOverride[] {
	return Object.entries(responderConfigs).flatMap(([key, config]) => {
		const parsed = parseEntryKey(key);

		if (!parsed || parsed.column !== 'responders') return [];

		const {name, description, startAddress} = config;

		// An empty description is a deliberate edit - the sidebar lets a user
		// clear it - so it has to outlive a save, or the data-model
		// description reappears on reload.
		const hasDescription = description !== undefined;

		if (!name && !hasDescription && !startAddress) return [];

		return [
			{
				Name: parsed.child,
				Group: parsed.parent,
				...(name ? {DisplayName: name} : {}),
				...(hasDescription ? {Description: description} : {}),
				...(startAddress ? {AddressStart: startAddress} : {})
			}
		];
	});
}

/**
 * Formats the Firewall slice into the persistence-ready FirewallConfig shape,
 * dropping the transient UI state that is not written to disk.
 */
export function formatFirewallPersistencePayload(
	state: FirewallState
): FirewallConfig {
	return {
		FirewallStatus: state.firewallStatus,
		...(state.firewallBinaryFilePath
			? {BinaryFilePath: normalizePath(state.firewallBinaryFilePath)}
			: {}),
		FirewallZones: state.firewallZones.map(zone =>
			formatZoneForPersistence(zone, state.responderConfigs)
		),
		ResponderOverrides: [
			...formatResponderOverridesForPersistence(
				state.responderConfigs
			),
			...pickUnresolvedResponderOverrides(
				state.unresolvedResponderOverrides,
				state.firewallZones
			)
		]
	};
}

/**
 * Rebuilds the entries of a zone. Initiators and responders are persisted by
 * name and group (or by name alone in older documents) and resolved against
 * the SoC data model. An entry with a stored group the data model does not
 * define is kept as unresolved so a save does not drop it; an unknown entry
 * without a group cannot be identified and is dropped.
 */
function applyPersistedEntries(zone: ConfiguredFirewallZone): {
	selectedFirewalls: string[];
	unresolvedInitiators: UnresolvedFirewallEntry[];
	unresolvedResponders: UnresolvedFirewallEntry[];
} {
	const selectedFirewalls: string[] = [];
	const unresolvedInitiators: UnresolvedFirewallEntry[] = [];
	const unresolvedResponders: UnresolvedFirewallEntry[] = [];

	for (const initiator of zone.Initiators ?? []) {
		const name =
			typeof initiator === 'string' ? initiator : initiator.Name;
		const storedGroup =
			typeof initiator === 'string' ? undefined : initiator.Group;
		const group = resolvePersistedInitiatorGroup(name, storedGroup);

		if (group) {
			selectedFirewalls.push(getEntryKey('initiators', group, name));
		} else if (storedGroup) {
			unresolvedInitiators.push({group: storedGroup, name});
		}
	}

	for (const responder of zone.Responders ?? []) {
		if (typeof responder === 'string') {
			const group = resolvePersistedResponderGroup(responder);

			if (group) {
				selectedFirewalls.push(
					getEntryKey('responders', group, responder)
				);
			}

			continue;
		}

		const {
			Name: name,
			Group: storedGroup,
			BaseAddress: baseAddress
		} = responder;
		const group = resolvePersistedResponderGroup(name, storedGroup);

		if (group) {
			selectedFirewalls.push(getEntryKey('responders', group, name));
		} else if (storedGroup) {
			unresolvedResponders.push({
				group: storedGroup,
				name,
				...(baseAddress ? {baseAddress} : {})
			});
		}
	}

	return {
		selectedFirewalls,
		unresolvedInitiators,
		unresolvedResponders
	};
}

/**
 * Collects the addresses stored inline on persisted zone responders, so a
 * config that carries a programmable-region address without a matching
 * `ResponderOverrides` entry does not lose it on the next save.
 * @param zones The persisted zones to read.
 * @returns Responder configs keyed by entry key, holding only addresses.
 */
function applyPersistedInlineAddresses(
	zones: ConfiguredFirewallZone[]
): Record<string, ResponderConfig> {
	const configs: Record<string, ResponderConfig> = {};

	for (const zone of zones) {
		for (const responder of zone.Responders ?? []) {
			if (typeof responder === 'string') continue;

			const startAddress = formatSocAddress(responder.BaseAddress);

			if (!startAddress) continue;

			const group = resolvePersistedResponderGroup(
				responder.Name,
				responder.Group
			);

			if (!group) continue;

			// A responder shared by several zones resolves to the address of
			// the last zone that declares one, in document order.
			configs[getEntryKey('responders', group, responder.Name)] = {
				startAddress
			};
		}
	}

	return configs;
}

/**
 * Merges inline responder addresses with the explicit `ResponderOverrides`,
 * where an override always wins for the fields it declares.
 */
function mergeResponderConfigs(
	inlineAddresses: Record<string, ResponderConfig>,
	overrides: Record<string, ResponderConfig>
): Record<string, ResponderConfig> {
	const merged: Record<string, ResponderConfig> = {
		...inlineAddresses
	};

	for (const [key, override] of Object.entries(overrides)) {
		merged[key] = {...merged[key], ...override};
	}

	return merged;
}

/**
 * Drops configs whose responder no zone selects, keeping the invariant that an
 * override lives only as long as a zone references it. Without this a stale
 * entry would be written back on every save and resurface if the responder
 * were selected again later.
 */
function pickReferencedResponderConfigs(
	configs: Record<string, ResponderConfig>,
	referencedKeys: Set<string>
): Record<string, ResponderConfig> {
	return Object.fromEntries(
		Object.entries(configs).filter(([key]) => referencedKeys.has(key))
	);
}

function applyPersistedZone(
	zone: ConfiguredFirewallZone
): FirewallZone {
	const accessModes: Record<FirewallZoneAccessModeId, boolean> = {
		nonSecureNonPrivileged:
			zone.AccessModes?.NonSecureNonPrivileged ?? false,
		nonSecurePrivileged:
			zone.AccessModes?.NonSecurePrivileged ?? false,
		secureNonPrivileged:
			zone.AccessModes?.SecureNonPrivileged ?? false,
		securePrivileged: zone.AccessModes?.SecurePrivileged ?? false
	};
	const {
		selectedFirewalls,
		unresolvedInitiators,
		unresolvedResponders
	} = applyPersistedEntries(zone);

	return {
		id: crypto.randomUUID(),
		name: zone.Name,
		description: zone.Description ?? '',
		accessMode: getFirewallZoneAccessMode(accessModes),
		accessModes,
		selectedFirewalls,
		...(unresolvedInitiators.length ? {unresolvedInitiators} : {}),
		...(unresolvedResponders.length ? {unresolvedResponders} : {})
	};
}

function applyPersistedResponderOverrides(
	overrides?: ConfiguredFirewallResponderOverride[]
): Record<string, ResponderConfig> {
	return (overrides ?? []).reduce<Record<string, ResponderConfig>>(
		(acc, override) => {
			const group = resolvePersistedResponderGroup(
				override.Name,
				override.Group
			);

			if (!group) return acc;

			const startAddress = formatSocAddress(override.AddressStart);

			acc[getEntryKey('responders', group, override.Name)] = {
				...(override.DisplayName ? {name: override.DisplayName} : {}),
				...(override.Description !== undefined
					? {description: override.Description}
					: {}),
				...(startAddress ? {startAddress} : {})
			};

			return acc;
		},
		{}
	);
}

/**
 * Converts persisted FirewallConfig back into the Redux-compatible Firewall
 * slice state, regenerating the frontend-only zone ids.
 */
export function applyPersistedFirewall(
	firewall?: FirewallConfig
): Partial<FirewallState> {
	if (!firewall) return {};

	const persistedZones = firewall.FirewallZones ?? [];
	const firewallZones = persistedZones.map(applyPersistedZone);
	const rawStatus: string = firewall.FirewallStatus;
	const referencedKeys = new Set(
		firewallZones.flatMap(zone => zone.selectedFirewalls ?? [])
	);

	return {
		firewallStatus: VALID_FIREWALL_STATUS_VALUES.has(rawStatus)
			? (rawStatus as FirewallStatusOption)
			: 'enabled',
		firewallBinaryFilePath: firewall.BinaryFilePath ?? '',
		firewallZones,
		activeZoneId: firewallZones[0]?.id,
		responderConfigs: pickReferencedResponderConfigs(
			mergeResponderConfigs(
				applyPersistedInlineAddresses(persistedZones),
				applyPersistedResponderOverrides(firewall.ResponderOverrides)
			),
			referencedKeys
		),
		unresolvedResponderOverrides: pickUnresolvedResponderOverrides(
			firewall.ResponderOverrides ?? [],
			firewallZones
		)
	};
}
