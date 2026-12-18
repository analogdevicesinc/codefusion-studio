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

/**
 * Extracts a debug session ID from a session ID string, a debug session, or an
 * object wrapping a debug session (e.g. a command argument).
 * @param input - The value to extract the session ID from.
 * @returns The session ID, or undefined if none can be found.
 */
export function extractSessionId(input: any): string | undefined {
  if (!input) return undefined;
  if (typeof input === "string") return input;
  if (typeof input === "object") {
    // Direct id property
    if (typeof input.id === "string") return input.id;
    // Nested session object
    if (input.session && typeof input.session.id === "string")
      return input.session.id;
  }
  return undefined;
}
