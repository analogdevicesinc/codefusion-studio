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
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  type StatusEngine,
  WestStatusService,
  WestStatusServices,
} from "../../zephyr/west-editor/status-service";
import type { WestProjectStatus } from "../../zephyr/west-editor/types";
import type { WestProjectInfo } from "../../zephyr/west-editor/west/clients";
import { WestEngineError } from "../../zephyr/west-editor/west/errors";
import { FakeClock, createTempDir, settle } from "./west-editor-test-utils";

const TOPDIR = "/ws";
const PANEL = {};

const project = (name: string): WestProjectInfo => ({
  name,
  path: name,
  abspath: `${TOPDIR}/${name}`,
  revision: "main",
  cloned: true,
  active: true,
});

/** An engine listing `names`, answering each project's status from `statuses`. */
function fakeEngine(names: string[]) {
  const statuses: Record<string, WestProjectStatus> = {};
  const lists: number[] = [];
  const checked: string[] = [];
  let westFails = false;
  const engine: StatusEngine = {
    listProjects: async () => {
      lists.push(lists.length);

      if (westFails) {
        throw new WestEngineError("not-installed", "west was not found");
      }

      return names.map(project);
    },
    projectStatus: async ({ name }) => {
      checked.push(name);

      return statuses[name] ?? "in-sync";
    },
  };

  return {
    engine,
    statuses,
    lists,
    checked,
    failWest: (fails: boolean) => (westFails = fails),
  };
}

/** A service on `fake`, its scheduler on a fake clock, with one visible panel. */
function start(fake: ReturnType<typeof fakeEngine>) {
  const clock = new FakeClock();
  const changes: number[] = [];
  const unavailable: string[] = [];
  const service = new WestStatusService(TOPDIR, fake.engine, {
    scheduler: { clock },
    onUnavailable: ({ reason }) => unavailable.push(reason),
  });

  service.onDidChange(() => changes.push(changes.length));

  return { clock, changes, unavailable, service };
}

describe("WestStatusService", () => {
  it("reads the workspace only once a panel is visible", async () => {
    const fake = fakeEngine(["a", "b"]);
    const { clock, changes, service } = start(fake);

    await clock.advance(10_000);

    expect(fake.lists).to.have.length(0);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);
    await service.ready;

    expect(fake.lists).to.have.length(1);
    expect(service.current.statuses).to.deep.equal({
      a: "in-sync",
      b: "in-sync",
    });
    expect(changes).to.have.length(1);
  });

  it("checks only the marked projects, without listing again", async () => {
    const fake = fakeEngine(["a", "b", "c"]);
    const { clock, service } = start(fake);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);
    fake.checked.length = 0;
    fake.statuses.b = "modified-files";

    service.mark([`${TOPDIR}/b`, "/elsewhere/x"]);
    await clock.advance(1_000);

    expect(fake.checked).to.deep.equal(["b"]);
    expect(fake.lists).to.have.length(1);
    expect(service.current.statuses.b).to.equal("modified-files");
    expect(service.current.statuses.a).to.equal("in-sync");
  });

  it("lists once for a burst of reloads, then checks every project", async () => {
    const fake = fakeEngine(["a", "b"]);
    const { clock, service } = start(fake);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);
    fake.checked.length = 0;

    for (let i = 0; i < 80; i++) service.reloadProjects();
    await clock.advance(1_000);

    expect(fake.lists).to.have.length(2);
    expect(fake.checked).to.have.members(["a", "b"]);
  });

  it("settles an immediate reload after its refresh, listeners told", async () => {
    const fake = fakeEngine(["a", "b"]);
    const { clock, changes, service } = start(fake);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);
    fake.statuses.a = "different-revision";

    const reload = service.reloadProjects({ immediate: true });
    await clock.advance(0);
    await reload;

    expect(fake.lists).to.have.length(2);
    expect(service.current.statuses.a).to.equal("different-revision");
    expect(changes).to.have.length(2);
  });

  it("checks every project on markAll, without listing again", async () => {
    const fake = fakeEngine(["a", "b"]);
    const { clock, service } = start(fake);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);
    fake.checked.length = 0;

    service.markAll();
    await clock.advance(1_000);

    expect(fake.checked).to.have.members(["a", "b"]);
    expect(fake.lists).to.have.length(1);
  });

  it("waits while no panel is visible, then catches up", async () => {
    const fake = fakeEngine(["a"]);
    const { clock, service } = start(fake);
    const other = {};

    service.setPanelVisible(PANEL, true);
    service.setPanelVisible(other, true);
    await clock.advance(0);
    fake.checked.length = 0;

    service.setPanelVisible(PANEL, false);
    service.mark([`${TOPDIR}/a`]);
    await clock.advance(1_000);

    // Another panel is still visible.
    expect(fake.checked).to.deep.equal(["a"]);

    service.setPanelVisible(other, false);
    service.mark([`${TOPDIR}/a`]);
    await clock.advance(60_000);

    expect(fake.checked).to.deep.equal(["a"]);

    service.setPanelVisible(other, true);
    await clock.advance(0);

    expect(fake.checked).to.deep.equal(["a", "a"]);
  });

  it("reports west failing, and tries west again on the next refresh", async () => {
    const fake = fakeEngine(["a"]);
    const { clock, service, unavailable } = start(fake);

    fake.failWest(true);
    service.setPanelVisible(PANEL, true);
    await clock.advance(0);

    expect(service.current).to.deep.equal({
      projects: undefined,
      statuses: {},
      unavailable: { reason: "not-installed", message: "west was not found" },
    });
    expect(unavailable).to.deep.equal(["not-installed"]);

    fake.failWest(false);
    service.mark([`${TOPDIR}/a`]);
    await clock.advance(1_000);

    expect(service.current.statuses).to.deep.equal({ a: "in-sync" });
    expect(service.current.unavailable).to.equal(undefined);
  });

  it("drops the status of a project the engine can no longer read", async () => {
    const fake = fakeEngine(["a"]);
    const { clock, service } = start(fake);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);

    fake.engine.projectStatus = async () => undefined;
    service.mark([`${TOPDIR}/a`]);
    await clock.advance(1_000);

    expect(service.current.statuses).to.deep.equal({});
  });

  it("stops refreshing and tells nobody once disposed", async () => {
    const fake = fakeEngine(["a"]);
    const { clock, changes, service } = start(fake);

    service.setPanelVisible(PANEL, true);
    await clock.advance(0);
    service.dispose();
    service.mark([`${TOPDIR}/a`]);
    await clock.advance(10_000);
    await settle();

    expect(changes).to.have.length(1);
  });
});

describe("WestStatusServices", () => {
  it("shares one service per workspace, however its path is reached", async () => {
    const root = await createTempDir("west-status-services-");
    const topdir = path.join(root, "ws");
    const link = path.join(root, "link");

    await fs.mkdir(topdir);
    // A junction needs no privilege on Windows, and is a plain symlink elsewhere.
    await fs.symlink(topdir, link, "junction");

    try {
      const created: string[] = [];
      const services = new WestStatusServices((dir) => {
        created.push(dir);

        return new WestStatusService(dir, fakeEngine([]).engine);
      });

      const first = await services.acquire(topdir);
      const second = await services.acquire(link);

      expect(second.service).to.equal(first.service);
      expect(created).to.have.length(1);

      services.dispose();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("disposes a service when its last panel lets go", async () => {
    let disposed = 0;
    const services = new WestStatusServices((dir) => {
      const service = new WestStatusService(dir, fakeEngine([]).engine);
      const dispose = service.dispose.bind(service);

      service.dispose = () => {
        disposed++;
        dispose();
      };

      return service;
    });

    const first = await services.acquire(TOPDIR);
    const second = await services.acquire(TOPDIR);

    first.release();
    first.release();

    expect(disposed).to.equal(0);

    second.release();

    expect(disposed).to.equal(1);

    const third = await services.acquire(TOPDIR);

    expect(third.service).to.not.equal(first.service);

    services.dispose();
  });
});
