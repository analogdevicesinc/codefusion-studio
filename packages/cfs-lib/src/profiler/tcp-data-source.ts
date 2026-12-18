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

import { createConnection, type Socket } from "node:net";
import { ProfilerDataSourceBase } from "./data-source-base.js";

/**
 * Controls how a {@link TcpDataSource} retries while the server is not yet
 * reachable.
 */
export interface TcpConnectOptions {
	/**
	 * Maximum number of connection attempts before giving up.
	 * Defaults to 60.
	 */
	maxAttempts?: number;
	/**
	 * Delay in milliseconds between two connection attempts.
	 * Defaults to 500.
	 */
	retryDelayMs?: number;
	/**
	 * Time in milliseconds a single attempt may take to establish the
	 * connection before it is abandoned and retried. Defaults to 2000.
	 */
	attemptTimeoutMs?: number;
}

const DEFAULT_MAX_ATTEMPTS = 60;
const DEFAULT_RETRY_DELAY_MS = 500;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 2000;

/**
 * Data source that reads from a TCP server, e.g. the RTT telnet port of a
 * J-Link GDB server.
 *
 * The server is often started by a task that runs after the recording has
 * started (such as flash & run), so {@link open} does not wait for the
 * connection. It starts connecting in the background and keeps retrying
 * until the server accepts the connection or
 * {@link TcpConnectOptions.maxAttempts} is exhausted, in which case an error
 * is emitted.
 */
export class TcpDataSource extends ProfilerDataSourceBase {
	private opened = false;
	private socket: Socket | undefined;
	private retryTimer: NodeJS.Timeout | undefined;

	private readonly maxAttempts: number;
	private readonly retryDelayMs: number;
	private readonly attemptTimeoutMs: number;

	/**
	 * @param host - Host name or address of the TCP server.
	 * @param port - Port of the TCP server.
	 * @param options - Retry behaviour while the server is not reachable.
	 */
	constructor(
		private readonly host: string,
		private readonly port: number,
		options: TcpConnectOptions = {}
	) {
		super();

		this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
		this.retryDelayMs =
			options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
		this.attemptTimeoutMs =
			options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
	}

	/**
	 * Whether the source is open. This is `true` while connecting as well,
	 * and becomes `false` once the source is closed, the server closes the
	 * connection, or all connection attempts have failed.
	 */
	get isOpen(): boolean {
		return this.opened;
	}

	/**
	 * Starts connecting to the server. Resolves without waiting for the
	 * connection; failures to connect are reported through `onError`.
	 */
	open(): Promise<void> {
		if (this.opened) {
			return Promise.reject(
				new Error(`TCP connection to ${this.address} is already open`)
			);
		}

		this.opened = true;
		this.connect(1);

		return Promise.resolve();
	}

	async close(): Promise<void> {
		if (!this.opened) {
			return;
		}

		this.opened = false;

		clearTimeout(this.retryTimer);
		this.retryTimer = undefined;

		// Clearing the field first tells the socket's `close` handler that
		// the close was requested, so it neither retries nor reports a
		// disconnect.
		const socket = this.socket;
		this.socket = undefined;

		if (socket && !socket.closed) {
			await new Promise<void>((resolve) => {
				socket.once("close", () => resolve());
				socket.destroy();
			});
		}
	}

	write(data: Buffer | string): Promise<number> {
		const socket = this.socket;
		if (!socket || socket.connecting || socket.destroyed) {
			return Promise.reject(
				new Error(
					`TCP connection to ${this.address} is not established`
				)
			);
		}

		const buffer =
			typeof data === "string" ? Buffer.from(data) : data;

		return new Promise((resolve, reject) => {
			socket.write(buffer, (error) => {
				if (error) {
					reject(error);
				} else {
					resolve(buffer.length);
				}
			});
		});
	}

	private get address(): string {
		return `${this.host}:${this.port}`;
	}

	/**
	 * Makes a single connection attempt and schedules the next one if it
	 * fails.
	 * @param attempt - The 1-based number of this attempt.
	 */
	private connect(attempt: number): void {
		const socket = createConnection({
			host: this.host,
			port: this.port
		});
		this.socket = socket;

		let connected = false;
		let lastError: Error | undefined;

		socket.setTimeout(this.attemptTimeoutMs, () => {
			socket.destroy(
				new Error(
					`Connection attempt timed out after ${this.attemptTimeoutMs} ms`
				)
			);
		});

		socket.once("connect", () => {
			connected = true;
			// The timeout only guards the connection attempt; an idle
			// connection is expected while the device produces no data.
			socket.setTimeout(0);
		});

		socket.on("data", (data: Buffer) => {
			this.emitData(data);
		});

		socket.on("error", (error: Error) => {
			if (connected) {
				this.emitError(error);
			} else {
				// Expected while the server is not up yet; only reported if
				// every attempt fails.
				lastError = error;
			}
		});

		socket.on("close", () => {
			if (this.socket !== socket) {
				// Closed through `close()`.
				return;
			}

			this.socket = undefined;

			if (connected) {
				this.opened = false;
				this.emitDisconnect();
				return;
			}

			if (attempt >= this.maxAttempts) {
				this.opened = false;
				this.emitError(
					new Error(
						`Could not connect to ${this.address} after ${attempt} attempts` +
							(lastError ? `: ${lastError.message}` : "")
					)
				);
				return;
			}

			this.retryTimer = setTimeout(() => {
				this.retryTimer = undefined;
				this.connect(attempt + 1);
			}, this.retryDelayMs);
		});
	}
}
