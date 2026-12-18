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

/*
 * A fake J-Link RTT telnet server for testing RTT profiling without a J-Link
 * probe.
 *
 * The AI hardware profiling editor reads the traces of workspaces with the
 * `RTT` output interface from the RTT telnet server a J-Link GDB server opens
 * on 127.0.0.1:19021. This server listens there instead and streams text
 * lines (or the contents of a file) to every client that connects.
 *
 * Tests can start it through `startFakeRttServer`. It can also be run by
 * hand from the monorepo root:
 *
 *   npx tsx packages/ide/src/tests/ui-test-utils/fake-rtt-server.ts [options]
 *
 * Options:
 *   --port <n>         Port to listen on (default 19021, the J-Link RTT port)
 *   --delay <ms>       Wait before listening, to simulate J-Link only being
 *                      started by the flash task (default 0)
 *   --file <path>      File to stream to each client. Without it, a text
 *                      line is sent every --interval ms.
 *   --ctf              Send the CTF start tag before the file contents.
 *                      Recorded .ctf files have it stripped.
 *   --chunk <bytes>    Bytes sent per tick when streaming a file (default 256)
 *   --interval <ms>    Time between ticks (default 50 for files, 500 for text)
 *   --banner           Send a J-Link-like text banner on connect
 *   --drop-after <ms>  Close each client connection after this time, to test
 *                      disconnect handling
 *
 * To test the profiling editor manually:
 *   1. In the workspace's `.cfs/*.cfsaiprof`, set `Output.Interface` to
 *      `"RTT"`, `Output.Format` to `"TEXT"`, and `RunOrder` to `["capture"]`
 *      to skip flashing when no probe is connected. Reopen the editor.
 *   2. Start this server, e.g. with `--delay 5000` to exercise the retries.
 *   3. Run and stop the deployment in the editor. The capture is written to
 *      `$TMPDIR/cfs-ai-traces`.
 */

import * as fs from "fs";
import * as net from "net";
import { parseArgs } from "util";

/** Port of the RTT telnet server a J-Link GDB server opens by default. */
export const JLINK_RTT_PORT = 19021;

/** Start tag the firmware emits before a CTF trace. */
const CTF_TRACE_START_TAG = Buffer.from("_zpl_ctf_start__");

const BANNER = Buffer.from(
  "SEGGER J-Link V7.94 - Real time terminal output\r\n" +
    "J-Link (fake), SN=000000000\r\n" +
    "Process: fake-rtt-server\r\n",
);

export type FakeRttServerOptions = {
  /** Port to listen on. Defaults to {@link JLINK_RTT_PORT}; 0 picks a free one. */
  port?: number;
  /** File to stream to each client. Without it, text lines are sent. */
  file?: string;
  /** Send the CTF start tag before the file contents. */
  ctf?: boolean;
  /** Bytes sent per tick when streaming a file. Defaults to 256. */
  chunkSize?: number;
  /** Time between ticks. Defaults to 50 ms for files and 500 ms for text. */
  intervalMs?: number;
  /** Send a J-Link-like text banner on connect. */
  banner?: boolean;
  /** Close each client connection after this time. */
  dropAfterMs?: number;
  /** Receives log messages, e.g. connects and down channel data. */
  log?: (message: string) => void;
};

export type FakeRttServer = {
  readonly port: number;
  close(): Promise<void>;
};

/**
 * Starts a fake J-Link RTT telnet server on 127.0.0.1.
 * @param options - What the server sends to its clients.
 * @returns The running server.
 */
export async function startFakeRttServer(
  options: FakeRttServerOptions = {},
): Promise<FakeRttServer> {
  const log = options.log ?? (() => undefined);
  const chunkSize = options.chunkSize ?? 256;
  const intervalMs = options.intervalMs ?? (options.file ? 50 : 500);
  const fileData = options.file
    ? Buffer.concat([
        options.ctf ? CTF_TRACE_START_TAG : Buffer.alloc(0),
        fs.readFileSync(options.file),
      ])
    : undefined;

  const clients = new Set<net.Socket>();

  const server = net.createServer((socket) => {
    const peer = `${socket.remoteAddress}:${socket.remotePort}`;
    clients.add(socket);
    log(`client connected: ${peer}`);

    if (options.banner) {
      socket.write(BANNER);
    }

    let offset = 0;
    let line = 0;
    const timer = setInterval(() => {
      if (!fileData) {
        socket.write(`[fake rtt] line ${line++}\r\n`);
        return;
      }

      if (offset >= fileData.length) {
        log(`finished sending ${fileData.length} bytes to ${peer}`);
        clearInterval(timer);
        return;
      }

      socket.write(fileData.subarray(offset, offset + chunkSize));
      offset += chunkSize;
    }, intervalMs);

    const dropTimer =
      options.dropAfterMs === undefined
        ? undefined
        : setTimeout(() => {
            log(`dropping ${peer}`);
            socket.destroy();
          }, options.dropAfterMs);

    socket.on("data", (data: Buffer) => {
      log(`down channel from ${peer}: ${data.toString("hex")}`);
    });
    socket.on("error", (error) => {
      log(`socket error: ${error.message}`);
    });
    socket.on("close", () => {
      clearInterval(timer);
      clearTimeout(dropTimer);
      clients.delete(socket);
      log(`client disconnected: ${peer}`);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? JLINK_RTT_PORT, "127.0.0.1", resolve);
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  log(`listening on 127.0.0.1:${port}`);

  return {
    port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        for (const client of clients) {
          client.destroy();
        }
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

/**
 * Runs the server from the command line, see the options at the top of
 * this file.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      port: { type: "string" },
      delay: { type: "string", default: "0" },
      file: { type: "string" },
      ctf: { type: "boolean", default: false },
      chunk: { type: "string" },
      interval: { type: "string" },
      banner: { type: "boolean", default: false },
      "drop-after": { type: "string" },
    },
  });

  const toNumber = (value: string | undefined) =>
    value === undefined ? undefined : Number(value);

  const log = (message: string) => {
    console.log(new Date().toISOString().slice(11, 23), message);
  };

  const delay = Number(values.delay);
  if (delay > 0) {
    log(`waiting ${delay} ms before listening`);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  const server = await startFakeRttServer({
    port: toNumber(values.port),
    file: values.file,
    ctf: values.ctf,
    chunkSize: toNumber(values.chunk),
    intervalMs: toNumber(values.interval),
    banner: values.banner,
    dropAfterMs: toNumber(values["drop-after"]),
    log,
  });

  process.once("SIGINT", () => {
    void server.close().then(() => process.exit(0));
  });
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
