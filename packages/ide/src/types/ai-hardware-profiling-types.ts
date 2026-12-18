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

export type BuildStatus = "idle" | "building" | "built" | "error";
export type DeployStatus =
  | "undeployed"
  | "deploying"
  | "running"
  | "stopped"
  | "error";

export type ApplicationStatus = {
  buildStatus: BuildStatus;
  deployStatus: DeployStatus;
};

export type HardwareResources = {
  usbPorts: string[];
  debuggers: string[];
  port?: string;
  /**
   * Where the traces are captured from: a serial port the user has to
   * select, or the RTT telnet server the debug server opens on the host.
   */
  captureSource: ProfilingCaptureSource;
  /**
   * The RTT port used when the user did not configure one.
   */
  defaultRttPort: number;
};

export type ProfilingCaptureSource = "serial" | "rtt";

export type ProfilingConfiguration = {
  selectedUsbPort?: string;
  selectedDebugger?: string;
  /**
   * The local port of the debug server's RTT telnet server. Only used when
   * traces are captured through RTT.
   */
  rttPort?: number;
};
