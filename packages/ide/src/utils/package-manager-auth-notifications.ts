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

/** A refresh announced to the webviews. */
export type RefreshingParams = { authSignature: string; generation: number };
/** A login status sent to the webviews. */
export type StatusParams = {
  loggedIn: boolean;
  authSignature: string;
  generation?: number;
};

/**
 * The latest refresh and login status sent to the Package Manager webviews.
 * vscode-messenger drops notifications to a hidden panel, so a panel shown
 * again replays these if any were sent meanwhile.
 */
export class PackageManagerAuthNotifications {
  /** Goes up with every refresh or status sent. */
  version = 0;
  private refreshing: RefreshingParams | undefined;
  private status: StatusParams | undefined;
  // The latest refresh a status has ended
  private endedGeneration = 0;

  /** Forgets what was sent; generations restart with each registration. */
  reset(): void {
    this.refreshing = undefined;
    this.status = undefined;
    this.endedGeneration = 0;
    this.version++;
  }

  /**
   * Records a refresh announced to every webview.
   * @param params - what was sent
   */
  recordRefreshing(params: RefreshingParams): void {
    this.refreshing = params;
    this.version++;
  }

  /**
   * Records a login status sent to every webview.
   * @param params - what was sent
   */
  recordStatus(params: StatusParams): void {
    this.status = params;
    this.endedGeneration = Math.max(
      this.endedGeneration,
      params.generation ?? 0,
    );
    this.version++;
  }

  /**
   * The refresh no status has ended yet, for a webview opened during it.
   * @returns the refresh, or undefined when none is in progress
   */
  pendingRefresh(): RefreshingParams | undefined {
    return this.refreshing && this.refreshing.generation > this.endedGeneration
      ? this.refreshing
      : undefined;
  }

  /**
   * Brings one webview up to date: the latest refresh, if any, then the
   * latest status. A refresh that ended meanwhile is shown until the new
   * list loads, as if the webview had seen it happen.
   * @param send - sends each notification to that webview
   */
  replay(send: {
    refreshing: (params: RefreshingParams) => void;
    status: (params: StatusParams) => void;
  }): void {
    if (this.refreshing) {
      send.refreshing(this.refreshing);
    }
    if (this.status) {
      send.status({
        ...this.status,
        generation: this.endedGeneration || undefined,
      });
    }
  }
}

/** What the auth sync last told the Package Manager webviews. */
export const packageManagerAuthNotifications =
  new PackageManagerAuthNotifications();
