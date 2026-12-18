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
import * as chai from "chai";
import { expect } from "chai";
import chaiAsPromised from "chai-as-promised";
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import {
	TcpSourceConfig,
	createDataSource
} from "../../src/profiler/data-source-factory.js";
import { TcpDataSource } from "../../src/profiler/tcp-data-source.js";

chai.use(chaiAsPromised);

const HOST = "127.0.0.1";

/**
 * Starts a TCP server on the given port (0 picks a free one).
 * @param port - The port to listen on.
 * @returns The listening server and the sockets it accepted.
 */
async function startServer(
	port = 0
): Promise<{ server: Server; port: number; clients: Socket[] }> {
	const clients: Socket[] = [];
	const server = createServer((socket) => clients.push(socket));

	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, HOST, () => resolve());
	});

	return {
		server,
		port: (server.address() as AddressInfo).port,
		clients
	};
}

/**
 * Stops a server and destroys the connections it accepted.
 */
async function stopServer(server: Server, clients: Socket[]) {
	for (const client of clients) {
		client.destroy();
	}

	await new Promise<void>((resolve) => server.close(() => resolve()));
}

/**
 * Returns a port nothing is listening on.
 */
async function getUnusedPort(): Promise<number> {
	const { server, port, clients } = await startServer();
	await stopServer(server, clients);

	return port;
}

/**
 * Polls until the condition holds.
 */
async function waitFor(condition: () => boolean, timeoutMs = 2000) {
	const start = Date.now();
	while (!condition()) {
		if (Date.now() - start > timeoutMs) {
			throw new Error("Timed out waiting for condition");
		}

		await new Promise((resolve) => setTimeout(resolve, 10));
	}
}

describe("TcpDataSource", function () {
	let source: TcpDataSource | undefined;
	let server: Server | undefined;
	let clients: Socket[] = [];

	afterEach(async function () {
		await source?.dispose();
		source = undefined;

		if (server) {
			await stopServer(server, clients);
			server = undefined;
		}

		clients = [];
	});

	it("emits data received from the server", async function () {
		let port: number;
		({ server, port, clients } = await startServer());

		source = new TcpDataSource(HOST, port);
		const received: Buffer[] = [];
		source.onData((data) => received.push(data));

		await source.open();
		await waitFor(() => clients.length === 1);
		clients[0].write("hello");

		await waitFor(() => Buffer.concat(received).length === 5);
		expect(Buffer.concat(received).toString()).to.equal("hello");
	});

	it("retries until the server starts listening", async function () {
		const port = await getUnusedPort();

		source = new TcpDataSource(HOST, port, {
			maxAttempts: 50,
			retryDelayMs: 20
		});
		const errors: Error[] = [];
		source.onError((error) => errors.push(error));

		await source.open();
		expect(source.isOpen).to.equal(true);

		await new Promise((resolve) => setTimeout(resolve, 100));
		({ server, clients } = await startServer(port));

		await waitFor(() => clients.length === 1);
		expect(errors).to.deep.equal([]);
	});

	it("emits an error once all attempts have failed", async function () {
		const port = await getUnusedPort();

		source = new TcpDataSource(HOST, port, {
			maxAttempts: 3,
			retryDelayMs: 10
		});
		const errors: Error[] = [];
		source.onError((error) => errors.push(error));

		await source.open();
		await waitFor(() => errors.length > 0);

		expect(errors).to.have.length(1);
		expect(errors[0].message).to.contain(
			`Could not connect to ${HOST}:${port} after 3 attempts`
		);
		expect(source.isOpen).to.equal(false);
	});

	it("writes data to the server", async function () {
		let port: number;
		({ server, port, clients } = await startServer());

		source = new TcpDataSource(HOST, port);
		await source.open();
		await waitFor(() => clients.length === 1);

		const received: Buffer[] = [];
		clients[0].on("data", (data: Buffer) => received.push(data));

		expect(await source.write("cmd")).to.equal(3);
		await waitFor(() => Buffer.concat(received).length === 3);
		expect(Buffer.concat(received).toString()).to.equal("cmd");
	});

	it("rejects writes before the connection is established", async function () {
		source = new TcpDataSource(HOST, await getUnusedPort(), {
			retryDelayMs: 1000
		});
		await source.open();

		await expect(source.write("cmd")).to.be.rejectedWith(
			"is not established"
		);
	});

	it("emits a disconnect when the server closes the connection", async function () {
		let port: number;
		({ server, port, clients } = await startServer());

		source = new TcpDataSource(HOST, port);
		let disconnected = false;
		source.onDisconnect(() => {
			disconnected = true;
		});

		await source.open();
		await waitFor(() => clients.length === 1);
		clients[0].end();

		await waitFor(() => disconnected);
		expect(source.isOpen).to.equal(false);
	});

	it("does not emit a disconnect when closed by the caller", async function () {
		let port: number;
		({ server, port, clients } = await startServer());

		source = new TcpDataSource(HOST, port);
		let disconnected = false;
		source.onDisconnect(() => {
			disconnected = true;
		});

		await source.open();
		await waitFor(() => clients.length === 1);
		await source.close();

		expect(source.isOpen).to.equal(false);
		expect(disconnected).to.equal(false);
	});

	it("stops retrying once closed", async function () {
		const port = await getUnusedPort();

		source = new TcpDataSource(HOST, port, {
			maxAttempts: 50,
			retryDelayMs: 20
		});
		await source.open();
		await source.close();

		({ server, clients } = await startServer(port));
		await new Promise((resolve) => setTimeout(resolve, 100));

		expect(clients).to.have.length(0);
	});

	it("rejects opening twice", async function () {
		source = new TcpDataSource(HOST, await getUnusedPort());
		await source.open();

		await expect(source.open()).to.be.rejectedWith("already open");
	});

	it("is created by the data source factory", function () {
		expect(
			createDataSource(new TcpSourceConfig(HOST, 19021))
		).to.be.instanceOf(TcpDataSource);
	});
});
