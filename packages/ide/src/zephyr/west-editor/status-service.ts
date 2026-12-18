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

import * as fs from "node:fs/promises";
import type { WestProjectStatus, WestProjectStatuses } from "./types";
import type { WestProjectInfo } from "./west/clients";
import {
  PROJECTS_IN_PARALLEL,
  type WestEngine,
  forEachLimited,
  toUnavailable,
} from "./west/engine";
import {
  RefreshScheduler,
  type RefreshSchedulerOptions,
} from "./west/refresh-scheduler";

/** What a service reads the workspace through: the West engine in practice. */
export type StatusEngine = Pick<WestEngine, "listProjects" | "projectStatus">;

/** Re-read west's project list, then check every project. */
const RELOAD = Symbol("reload");
/** Check every project. */
const ALL = Symbol("all");

/** A project directory as west lists it, or one of the marks above. */
type Mark = string | typeof RELOAD | typeof ALL;

/** The workspace as last read. */
export type StatusSnapshot = {
  /** West's project list; undefined before the first read or when west failed. */
  projects?: WestProjectInfo[];
  /** By project name; a project without a status is absent. */
  statuses: Record<string, WestProjectStatus>;
  unavailable?: WestProjectStatuses["unavailable"];
};

export type WestStatusServiceOptions = {
  /** Told about a refresh that failed; later ones still happen. */
  onError?: (error: unknown) => void;
  /** Told why west could not list the workspace, after each failed read. */
  onUnavailable?: (
    unavailable: NonNullable<WestProjectStatuses["unavailable"]>,
  ) => void;
  /** Scheduler delays and clock, replaceable in tests. */
  scheduler?: Omit<RefreshSchedulerOptions<Mark>, "run" | "onError">;
};

/**
 * The project statuses of one west workspace, shared by every panel open on
 * it. Refreshes only the projects marked as changed, one refresh at a time,
 * and only while one of those panels is visible.
 */
export class WestStatusService {
  /** Settles once the workspace has been read, or the service disposed. */
  readonly ready: Promise<void>;
  private settleReady: () => void = () => undefined;
  private snapshot: StatusSnapshot = { statuses: {} };
  private readonly listeners = new Set<() => void>();
  private readonly visiblePanels = new Set<unknown>();
  private readonly scheduler: RefreshScheduler<Mark>;
  /** Kills the git and west processes still running on dispose. */
  private readonly stop = new AbortController();

  constructor(
    readonly topdir: string,
    private readonly engine: StatusEngine,
    private readonly options: WestStatusServiceOptions = {},
  ) {
    this.ready = new Promise((resolve) => (this.settleReady = resolve));
    this.scheduler = new RefreshScheduler<Mark>({
      ...options.scheduler,
      run: (marks) => this.refresh(marks),
      onError: options.onError,
    });

    // Runs as soon as a panel is visible.
    this.scheduler.pause();
    this.scheduler.mark([RELOAD], { immediate: true });
  }

  /** The workspace as last read. */
  get current(): StatusSnapshot {
    return this.snapshot;
  }

  /** Calls `listener` after each refresh; returns the unsubscribe function. */
  onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  /** Refreshes the projects at `projectDirs`, as west lists their paths. */
  mark(projectDirs: Iterable<string>): void {
    this.scheduler.mark(projectDirs);
  }

  /** Refreshes every project. */
  markAll(): void {
    this.scheduler.mark([ALL]);
  }

  /**
   * Re-reads west's project list, then refreshes every project.
   *
   * @param immediate Start without the usual quiet time.
   * @returns Settles once that refresh ended and its listeners ran; waits
   *   while no panel of the workspace is visible.
   */
  reloadProjects({ immediate = false } = {}): Promise<void> {
    return this.scheduler.mark([RELOAD], { immediate });
  }

  /** Refreshes run only while at least one panel of the workspace is visible. */
  setPanelVisible(panel: unknown, visible: boolean): void {
    if (visible) {
      this.visiblePanels.add(panel);
    } else {
      this.visiblePanels.delete(panel);
    }

    if (this.visiblePanels.size > 0) {
      this.scheduler.resume();
    } else {
      this.scheduler.pause();
    }
  }

  dispose(): void {
    this.scheduler.dispose();
    this.stop.abort();
    this.listeners.clear();
    this.settleReady();
  }

  private async refresh(marks: Set<Mark>): Promise<void> {
    const signal = this.stop.signal;

    try {
      let { projects, unavailable } = this.snapshot;
      // A failed read is retried by any refresh: west may work by now.
      const reload = marks.has(RELOAD) || !projects;

      if (reload) {
        try {
          projects = await this.engine.listProjects(this.topdir, signal);
          unavailable = undefined;
        } catch (error) {
          if (signal.aborted) return;

          projects = undefined;
          unavailable = toUnavailable(error);

          if (unavailable) this.options.onUnavailable?.(unavailable);
        }
      }

      const listed = projects ?? [];
      const targets =
        reload || marks.has(ALL)
          ? listed
          : listed.filter((project) => marks.has(project.abspath));
      const statuses = reload ? {} : { ...this.snapshot.statuses };

      await forEachLimited(targets, PROJECTS_IN_PARALLEL, async (project) => {
        const status = await this.engine.projectStatus(project, listed, signal);

        if (status) {
          statuses[project.name] = status;
        } else {
          delete statuses[project.name];
        }
      });

      this.snapshot = { projects, statuses, unavailable };
    } catch (error) {
      // Disposed mid-refresh: nobody is listening any more.
      if (signal.aborted) return;

      throw error;
    } finally {
      this.settleReady();
    }

    for (const listener of this.listeners) listener();
  }
}

/** Anything to dispose of, without depending on the VS Code API. */
type Disposable = { dispose(): void };

/** A panel's hold on the service of its workspace. */
export type StatusLease = {
  service: WestStatusService;
  /** Lets go of the service, disposing it after its last panel. */
  release: () => void;
};

/** One {@link WestStatusService} per workspace, alive while panels use it. */
export class WestStatusServices {
  private readonly entries = new Map<
    string,
    { service: WestStatusService; attached?: Disposable; users: number }
  >();

  /**
   * @param create Starts the service of a workspace.
   * @param attach Starts what lives and dies with it, such as its watchers.
   */
  constructor(
    private readonly create: (topdir: string) => WestStatusService,
    private readonly attach?: (service: WestStatusService) => Disposable,
  ) {}

  /** The service of the workspace at `topdir`, started on first use. */
  async acquire(topdir: string): Promise<StatusLease> {
    // One service however the topdir is reached, through symlinks or not.
    const key = await fs.realpath(topdir).catch(() => topdir);
    let entry = this.entries.get(key);

    if (!entry) {
      const service = this.create(key);

      entry = { service, attached: this.attach?.(service), users: 0 };
      this.entries.set(key, entry);
    }

    const held = entry;
    let released = false;

    held.users++;

    return {
      service: held.service,
      release: () => {
        if (released) return;

        released = true;
        held.users--;

        if (held.users === 0) {
          this.entries.delete(key);
          held.attached?.dispose();
          held.service.dispose();
        }
      },
    };
  }

  dispose(): void {
    for (const { service, attached } of this.entries.values()) {
      attached?.dispose();
      service.dispose();
    }

    this.entries.clear();
  }
}
