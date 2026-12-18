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

import type { CfsConfig, ProfilingOutputInterface } from "cfs-types";
import {
	SerialSourceConfig,
	TcpSourceConfig,
	type DataSourceConfig
} from "./data-source-factory.js";
import {
	DEFAULT_SERIAL_PORT_SETTINGS,
	getProjectSerialSettings,
	type SerialPortSettings
} from "./serial-port-settings.js";

/**
 * Address of the RTT telnet server a J-Link GDB server opens by default. An
 * IPv4 literal is used because `localhost` may resolve to `::1`, which the
 * J-Link server may not listen on.
 */
export const JLINK_RTT_HOST = "127.0.0.1";

/**
 * Port of the RTT telnet server a J-Link GDB server opens by default.
 */
export const JLINK_RTT_PORT = 19021;

/**
 * Options for {@link createAiProfilingSourceConfig}.
 */
export interface AiProfilingSourceOptions {
	/**
	 * The interface the firmware outputs its traces on, i.e. the
	 * `Output.Interface` of the `.cfsaiprof` file.
	 */
	outputInterface: ProfilingOutputInterface | undefined;
	/**
	 * The serial port to capture from. Required unless
	 * {@link aiProfilingRequiresSerialPort} is `false`.
	 */
	serialPort?: string;
	/**
	 * The local port of the debug server's RTT telnet server to capture RTT
	 * traces from. Defaults to {@link JLINK_RTT_PORT}.
	 */
	rttPort?: number;
	/**
	 * The workspace's system configuration, used to resolve the serial port
	 * settings of the profiled project.
	 */
	cfsConfig?: CfsConfig;
	/**
	 * The id of the profiled core. Without it, the first project with
	 * Zephelin profiling enabled is used to resolve the serial port settings.
	 */
	coreId?: string;
}

/**
 * Whether the traces of an AI profiling setup are captured from a serial
 * port the user has to select. This is not the case when they are read
 * through the debugger (RTT).
 * @param outputInterface - The interface the firmware outputs its traces
 * on.
 * @returns `true` unless the traces are read through RTT.
 */
export function aiProfilingRequiresSerialPort(
	outputInterface: ProfilingOutputInterface | undefined
): boolean {
	return outputInterface !== "RTT";
}

/**
 * Creates the configuration of the source the traces of an AI profiling
 * setup are captured from, based on the interface the firmware outputs them
 * on.
 *
 * RTT traces are read from the RTT telnet server of a J-Link GDB server,
 * on the given RTT port or the J-Link default. Since that server is usually only started by the flash task, the
 * source keeps retrying to connect for a while. Every other interface is
 * captured from the given serial port, using the serial settings of the
 * profiled project (115200 8N1 when it has none).
 * @param options - The profiling setup.
 * @returns The data source configuration.
 * @throws When the traces are captured from a serial port but none is
 * given, or the project's serial settings are invalid.
 */
export function createAiProfilingSourceConfig(
	options: AiProfilingSourceOptions
): DataSourceConfig {
	if (!aiProfilingRequiresSerialPort(options.outputInterface)) {
		return new TcpSourceConfig(
			JLINK_RTT_HOST,
			options.rttPort ?? JLINK_RTT_PORT
		);
	}

	if (!options.serialPort) {
		throw new Error("No serial port selected.");
	}

	const { baudRate, ...lineOptions } =
		getProfiledProjectSerialSettings(
			options.cfsConfig,
			options.coreId
		);

	return new SerialSourceConfig(
		options.serialPort,
		baudRate,
		lineOptions
	);
}

/**
 * Resolves the serial port settings of the profiled project.
 * @param cfsConfig - The workspace's system configuration.
 * @param coreId - The id of the profiled core, if any. Without it, the
 * first project with Zephelin profiling enabled is used.
 * @returns The project's serial settings, or the defaults (115200 8N1)
 * when the project has none.
 */
function getProfiledProjectSerialSettings(
	cfsConfig: CfsConfig | undefined,
	coreId: string | undefined
): Readonly<SerialPortSettings> {
	const project = cfsConfig?.Projects.find((configuredProject) =>
		coreId
			? configuredProject.CoreId === coreId
			: configuredProject.Profiling?.Zephelin?.Enabled
	);

	return (
		(project && getProjectSerialSettings(project)) ??
		DEFAULT_SERIAL_PORT_SETTINGS
	);
}
