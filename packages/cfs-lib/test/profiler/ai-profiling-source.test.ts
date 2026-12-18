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
import { expect } from "chai";
import type { CfsConfig } from "cfs-types";
import {
	JLINK_RTT_HOST,
	JLINK_RTT_PORT,
	aiProfilingRequiresSerialPort,
	createAiProfilingSourceConfig
} from "../../src/profiler/ai-profiling-source.js";
import {
	SerialSourceConfig,
	TcpSourceConfig
} from "../../src/profiler/data-source-factory.js";

/**
 * Builds a project with a UART running at the given baud rate.
 */
function project(
	coreId: string,
	baud: string,
	zephelinEnabled = false
): unknown {
	return {
		CoreId: coreId,
		Peripherals: [
			{
				Name: "UART0",
				Config: {
					BAUD: baud,
					CHAR_SIZE: "8",
					PARITY: "NONE",
					STOP_BITS: "1"
				}
			}
		],
		Profiling: { Zephelin: { Enabled: zephelinEnabled } }
	};
}

const cfsConfig = {
	Projects: [project("CM4", "9600"), project("RV", "57600", true)]
} as unknown as CfsConfig;

describe("ai-profiling-source", function () {
	describe("aiProfilingRequiresSerialPort", function () {
		it("requires a serial port for everything but RTT", function () {
			expect(aiProfilingRequiresSerialPort("UART")).to.equal(true);
			expect(aiProfilingRequiresSerialPort("JTAG")).to.equal(true);
			expect(aiProfilingRequiresSerialPort(undefined)).to.equal(true);
			expect(aiProfilingRequiresSerialPort("RTT")).to.equal(false);
		});
	});

	describe("createAiProfilingSourceConfig", function () {
		it("reads RTT traces from the J-Link RTT telnet server", function () {
			const config = createAiProfilingSourceConfig({
				outputInterface: "RTT"
			});

			expect(config).to.be.instanceOf(TcpSourceConfig);
			expect(config).to.include({
				host: JLINK_RTT_HOST,
				port: JLINK_RTT_PORT
			});
		});

		it("reads RTT traces from a custom RTT port", function () {
			const config = createAiProfilingSourceConfig({
				outputInterface: "RTT",
				rttPort: 19030
			});

			expect(config).to.include({
				host: JLINK_RTT_HOST,
				port: 19030
			});
		});

		it("uses the serial settings of the profiled core", function () {
			const config = createAiProfilingSourceConfig({
				outputInterface: "UART",
				serialPort: "/dev/ttyUSB0",
				cfsConfig,
				coreId: "CM4"
			});

			expect(config).to.be.instanceOf(SerialSourceConfig);
			expect(config).to.include({
				portPath: "/dev/ttyUSB0",
				baudRate: 9600
			});
		});

		it("falls back to the project with Zephelin enabled without a core", function () {
			const config = createAiProfilingSourceConfig({
				outputInterface: "UART",
				serialPort: "COM3",
				cfsConfig
			});

			expect(config).to.include({ baudRate: 57600 });
		});

		it("uses the default serial settings without a matching project", function () {
			const config = createAiProfilingSourceConfig({
				outputInterface: "UART",
				serialPort: "COM3",
				cfsConfig,
				coreId: "unknown"
			});

			expect(config).to.include({ baudRate: 115200 });
		});

		it("throws when a serial port is required but missing", function () {
			expect(() =>
				createAiProfilingSourceConfig({
					outputInterface: "UART",
					cfsConfig
				})
			).to.throw("No serial port selected.");
		});
	});
});
