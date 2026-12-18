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
import {
  getLaunchEntries,
  getLaunchPlatform,
  getVisibleAndSorted,
  type LaunchEntry,
} from "../../view-container/launch-entries";

function entry(
  name: string,
  presentation?: LaunchEntry["presentation"],
): LaunchEntry {
  return { name, presentation };
}

const names = (entries: LaunchEntry[]): string[] => entries.map((e) => e.name);

describe("launch entries", () => {
  describe("getVisibleAndSorted", () => {
    it("leaves out hidden entries", () => {
      const result = getVisibleAndSorted([
        entry("shown"),
        entry("hidden", { hidden: true }),
      ]);

      expect(names(result)).to.deep.equal(["shown"]);
    });

    it("keeps the file order when there is no presentation", () => {
      const result = getVisibleAndSorted([entry("b"), entry("a"), entry("c")]);

      expect(names(result)).to.deep.equal(["b", "a", "c"]);
    });

    it("puts entries with a presentation before those without", () => {
      const result = getVisibleAndSorted([
        entry("plain"),
        entry("ordered", { order: 1 }),
      ]);

      expect(names(result)).to.deep.equal(["ordered", "plain"]);
    });

    it("sorts by order and puts entries without an order last", () => {
      const result = getVisibleAndSorted([
        entry("none", {}),
        entry("second", { order: 2 }),
        entry("first", { order: 1 }),
      ]);

      expect(names(result)).to.deep.equal(["first", "second", "none"]);
    });

    it("puts grouped entries before ungrouped ones, groups alphabetically", () => {
      const result = getVisibleAndSorted([
        entry("ungrouped", { order: 1 }),
        entry("group b", { group: "b", order: 1 }),
        entry("group a", { group: "a", order: 2 }),
        entry("group a first", { group: "a", order: 1 }),
      ]);

      expect(names(result)).to.deep.equal([
        "group a first",
        "group a",
        "group b",
        "ungrouped",
      ]);
    });

    it("keeps the file order for entries that compare equal", () => {
      const result = getVisibleAndSorted([
        entry("x", { order: 1 }),
        entry("y", { order: 1 }),
        entry("z", { order: 1 }),
      ]);

      expect(names(result)).to.deep.equal(["x", "y", "z"]);
    });

    it("does not change the array it is given", () => {
      const input = [entry("b", { order: 2 }), entry("a", { order: 1 })];

      getVisibleAndSorted(input);

      expect(names(input)).to.deep.equal(["b", "a"]);
    });
  });

  describe("getLaunchEntries", () => {
    it("lists the configurations, then the compounds", () => {
      const result = getLaunchEntries(
        [entry("config")],
        [{ name: "compound", configurations: ["config"] }],
      );

      expect(names(result)).to.deep.equal(["config", "compound"]);
    });

    it("skips compounds that start nothing", () => {
      const result = getLaunchEntries(
        [],
        [
          { name: "empty", configurations: [] },
          { name: "missing" },
          { name: "valid", configurations: ["config"] },
        ],
      );

      expect(names(result)).to.deep.equal(["valid"]);
    });

    it("skips core dump analysis configurations", () => {
      const result = getLaunchEntries(
        [entry("debug"), { name: "core dump", coreDump: {} }],
        undefined,
      );

      expect(names(result)).to.deep.equal(["debug"]);
    });

    it("returns nothing when the launch file has no entries", () => {
      expect(getLaunchEntries(undefined, undefined)).to.deep.equal([]);
    });

    it("lets the platform override show an entry hidden at the top level", () => {
      const config = {
        name: "debug",
        presentation: { hidden: true },
        linux: { presentation: { hidden: false } },
      };

      expect(
        names(getVisibleAndSorted(getLaunchEntries([config], [], "linux"))),
      ).to.deep.equal(["debug"]);
      expect(
        names(getVisibleAndSorted(getLaunchEntries([config], [], "windows"))),
      ).to.deep.equal([]);
    });

    it("merges the platform presentation over the top-level one", () => {
      const [result] = getLaunchEntries(
        [
          {
            name: "debug",
            presentation: { group: "cores", order: 2 },
            osx: { presentation: { order: 1 } },
          },
        ],
        [],
        "osx",
      );

      expect(result.presentation).to.deep.equal({ group: "cores", order: 1 });
    });

    it("does not apply platform overrides to compounds", () => {
      const result = getLaunchEntries(
        [],
        [
          {
            name: "all",
            configurations: ["a"],
            presentation: { hidden: true },
            linux: { presentation: { hidden: false } },
          },
        ],
        "linux",
      );

      expect(names(getVisibleAndSorted(result))).to.deep.equal([]);
    });
  });

  describe("getLaunchPlatform", () => {
    it("maps Node.js platforms to launch.json keys", () => {
      expect(getLaunchPlatform("win32")).to.equal("windows");
      expect(getLaunchPlatform("darwin")).to.equal("osx");
      expect(getLaunchPlatform("linux")).to.equal("linux");
    });
  });
});
