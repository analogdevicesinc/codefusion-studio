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
 * The `presentation` property of a `launch.json` configuration or compound.
 */
export interface LaunchPresentation {
  hidden?: boolean;
  group?: string;
  order?: number;
}

/**
 * The parts of a `launch.json` configuration or compound that decide whether
 * and where it is listed.
 */
export interface LaunchEntry {
  name: string;
  presentation?: LaunchPresentation;
  /** Set by CFS on core dump analysis configurations. */
  coreDump?: unknown;
  /** Set on compounds, which start several configurations together. */
  configurations?: unknown[];
  /** Platform-specific overrides, which can also set `presentation`. */
  windows?: { presentation?: LaunchPresentation };
  osx?: { presentation?: LaunchPresentation };
  linux?: { presentation?: LaunchPresentation };
}

/** The `launch.json` keys that hold platform-specific overrides. */
export type LaunchPlatform = "windows" | "osx" | "linux";

/**
 * Returns the `launch.json` platform key for a Node.js platform.
 *
 * @param nodePlatform - A `process.platform` value.
 */
export function getLaunchPlatform(nodePlatform: string): LaunchPlatform {
  switch (nodePlatform) {
    case "win32":
      return "windows";
    case "darwin":
      return "osx";
    default:
      return "linux";
  }
}

/**
 * Filters out the hidden entries and sorts the rest by their `presentation`
 * group and order, the way the VS Code Run and Debug dropdown does.
 *
 * VS Code does not expose its list of entries to extensions, so this mirrors
 * `getVisibleAndSorted` in
 * https://github.com/microsoft/vscode/blob/e7fb5e96c0730b9deb70b33781f98e2f35975036/src/vs/workbench/contrib/debug/common/debugUtils.ts#L334-L375
 * (VS Code 1.114). Keep it in step with that function.
 *
 * Entries without a `presentation` come last. Entries with a group come before
 * ungrouped ones and groups sort alphabetically. Within a group, entries sort
 * by numeric `order`, and entries without an order come last. Entries that
 * compare equal keep their original order.
 *
 * @param array - The entries to filter and sort.
 * @returns A new array with the visible entries in display order.
 */
export function getVisibleAndSorted<
  T extends { presentation?: LaunchPresentation },
>(array: T[]): T[] {
  return array
    .filter((entry) => !entry.presentation?.hidden)
    .sort((first, second) => {
      if (!first.presentation) {
        return second.presentation ? 1 : 0;
      }
      if (!second.presentation) {
        return -1;
      }
      if (!first.presentation.group) {
        if (!second.presentation.group) {
          return compareOrders(
            first.presentation.order,
            second.presentation.order,
          );
        }
        return 1;
      }
      if (!second.presentation.group) {
        return -1;
      }
      if (first.presentation.group !== second.presentation.group) {
        return first.presentation.group.localeCompare(
          second.presentation.group,
        );
      }

      return compareOrders(first.presentation.order, second.presentation.order);
    });
}

function compareOrders(
  first: number | undefined,
  second: number | undefined,
): number {
  if (typeof first !== "number") {
    return typeof second !== "number" ? 0 : 1;
  }
  if (typeof second !== "number") {
    return -1;
  }

  return first - second;
}

/**
 * Combines the configurations and compounds of one `launch.json` into the
 * entries that can be started from a list.
 *
 * Like VS Code, it skips compounds that start nothing and unnamed entries, and
 * lets the `presentation` of the current platform's override (`windows`,
 * `osx` or `linux`) replace the top-level `presentation` of a configuration.
 * Compounds have no platform overrides. CFS core dump analysis configurations
 * are skipped because they are started from the Core Dump Analysis tool, not
 * from the list.
 *
 * @param configurations - The `configurations` of the launch file.
 * @param compounds - The `compounds` of the launch file.
 * @param platform - The platform whose overrides apply.
 * @returns The configurations followed by the compounds.
 */
export function getLaunchEntries<T extends LaunchEntry>(
  configurations: T[] | undefined,
  compounds: T[] | undefined,
  platform: LaunchPlatform = getLaunchPlatform(process.platform),
): T[] {
  return [
    ...(configurations ?? [])
      .filter((config) => typeof config?.name === "string" && !config.coreDump)
      .map((config) => {
        const override = config[platform]?.presentation;

        return override
          ? { ...config, presentation: { ...config.presentation, ...override } }
          : config;
      }),
    ...(compounds ?? []).filter(
      (compound) =>
        typeof compound?.name === "string" && compound.configurations?.length,
    ),
  ];
}
