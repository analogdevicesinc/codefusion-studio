/**
 *
 * Copyright (c) 2025-2026 Analog Devices, Inc.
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
import {navigationItems} from '../../../common/constants/navigation';
import {useLocaleContext} from '@common/contexts/LocaleContext';
import {
	availableIcons,
	settingsIcon
} from '../constants/navigation-icons';
import {getAICores} from '../utils/ai-tools';
import {getIsClockConfigAvailable} from '../utils/clock-nodes';
import {
	getSupportsFirewall,
	getSupportsMCUboot
} from '../utils/config';
import {getGasketDictionary} from '../utils/dfg';
import {getIsMemoryConfigAvailable} from '../utils/memory';
import {getIsRegistersAvailable} from '../utils/register-dictionary';
import {
	getIsPeripheralConfigAvailable,
	getSocPeripheralDictionary
} from '../utils/soc-peripherals';
import {getIsPinConfigAvailable} from '../utils/soc-pins';
import {getIsProfilingAvailable} from '../state/slices/profiling/profilingPeripherals';

const navL10nKeyMap: Record<string, string> = {
	[navigationItems.dashboard]: 'dashboard',
	[navigationItems.peripherals]: 'peripheral-allocation',
	[navigationItems.pinmux]: 'pin-config',
	[navigationItems.clockConfig]: 'clock-config',
	[navigationItems.dfg]: 'data-flow-gasket',
	[navigationItems.memory]: 'memory-allocation',
	[navigationItems.signalRoutingUnit]: 'signal-routing-unit',
	[navigationItems.firewallConfig]: 'firewall-config',
	[navigationItems.registers]: 'registers',
	[navigationItems.aiTools]: 'embedded-ai-tools',
	[navigationItems.mcubootConfig]: 'mcuboot-config',
	[navigationItems.profiling]: 'profiling',
	[navigationItems.generate]: 'generate-code',
	[navigationItems.settings]: 'settings'
};

/**
 * Determines which navigation icons should be displayed based on the current SoC and project data.
 *
 * The hook filters `availableIcons` by checking the presence or conditions of related system data:
 * - Peripherals icon: shown if any SoC peripheral lacks an `Ai` property.
 * - DFG icon: shown if any gaskets exist.
 * - Clock Config icon: shown if any clock nodes exist and, for ADSP parts, a project enables `PlatformConfig.ClockConfig`.
 * - Memory icon: shown if any core memory entries exist.
 * - Pinmux icon: shown if more than one SoC pin exists (to avoid dummy pin-only setups).
 * - AI Tools icon: shown if AI cores are present.
 * - FlexNoC Config icon: shown if the SoC is Firewall-supported.
 * - Signal Routing Unit icon: shown if any peripheral defines an SRU configuration.
 * - Registers icon: shown if the data model defines any registers.
 * - MCUboot Config icon: shown if the SoC is MCUboot-supported.
 * - Profiling icon: shown if profiling is supported and any project targets the Zephyr firmware platform.
 * - Settings icon (footer): shown if the SoC is MCUboot-supported or Firewall-supported.
 *
 * @returns Object containing filtered main icons and footer icons.
 */
export default function useFilteredNavigationIcons() {
	const aiCores = getAICores();
	const mcuBootSupported = getSupportsMCUboot();
	const isFirewallSupported = getSupportsFirewall();
	const l10n = useLocaleContext()?.navigation as
		| Record<string, string>
		| undefined;

	const resolveLabel = (icon: {id: string; tooltipLabel: string}) => {
		const key = navL10nKeyMap[icon.id];

		return (key && l10n?.[key]) ?? icon.tooltipLabel;
	};

	const filteredIcons = availableIcons.filter(icon => {
		if (icon.id === navigationItems.peripherals) {
			return getIsPeripheralConfigAvailable();
		}

		if (icon.id === navigationItems.dfg) {
			return Object.keys(getGasketDictionary()).length;
		}

		if (icon.id === navigationItems.clockConfig) {
			return getIsClockConfigAvailable();
		}

		if (icon.id === navigationItems.memory) {
			return getIsMemoryConfigAvailable();
		}

		if (icon.id === navigationItems.pinmux) {
			return getIsPinConfigAvailable();
		}

		if (icon.id === navigationItems.aiTools) {
			return aiCores.length;
		}

		if (icon.id === navigationItems.firewallConfig) {
			return isFirewallSupported;
		}

		if (icon.id === navigationItems.signalRoutingUnit) {
			const peripherals = getSocPeripheralDictionary();

			return Object.values(peripherals).some(
				peripheral => peripheral.sru
			);
		}

		if (icon.id === navigationItems.mcubootConfig) {
			return mcuBootSupported;
		}

		if (icon.id === navigationItems.registers) {
			return getIsRegistersAvailable();
		}

		if (icon.id === navigationItems.profiling) {
			return getIsProfilingAvailable();
		}

		return true;
	});

	const footerIcons =
		mcuBootSupported || isFirewallSupported ? [settingsIcon] : [];

	return {
		mainIcons: filteredIcons.map(icon => ({
			...icon,
			tooltipLabel: resolveLabel(icon)
		})),
		footerIcons: footerIcons.map(icon => ({
			...icon,
			tooltipLabel: resolveLabel(icon)
		}))
	};
}
