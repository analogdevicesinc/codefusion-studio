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
import { PackageManagerAuthNotifications } from "../../utils/package-manager-auth-notifications";

describe("Package Manager auth notifications", () => {
  let sent: { method: "refreshing" | "status"; params: unknown }[];
  let notifications: PackageManagerAuthNotifications;

  const replayed = () => {
    notifications.replay({
      refreshing: (params) => sent.push({ method: "refreshing", params }),
      status: (params) => sent.push({ method: "status", params }),
    });
    return sent;
  };

  beforeEach(() => {
    sent = [];
    notifications = new PackageManagerAuthNotifications();
  });

  it("sends nothing before anything was sent", () => {
    expect(replayed()).to.deep.equal([]);
  });

  it("sends the latest status", () => {
    notifications.recordStatus({
      loggedIn: false,
      authSignature: "logged-out",
    });

    expect(replayed()).to.deep.equal([
      {
        method: "status",
        params: {
          loggedIn: false,
          authSignature: "logged-out",
          generation: undefined,
        },
      },
    ]);
  });

  it("sends a refresh still in progress, then the status", () => {
    notifications.recordStatus({
      loggedIn: false,
      authSignature: "logged-out",
    });
    notifications.recordRefreshing({ authSignature: "user-a", generation: 1 });

    expect(replayed().map(({ method }) => method)).to.deep.equal([
      "refreshing",
      "status",
    ]);
    expect(sent[0].params).to.deep.equal({
      authSignature: "user-a",
      generation: 1,
    });
  });

  it("sends a refresh a status has ended, then that status", () => {
    notifications.recordRefreshing({ authSignature: "user-a", generation: 1 });
    notifications.recordStatus({
      loggedIn: true,
      authSignature: "user-a",
      generation: 1,
    });

    // The webview shows the refresh until the new list loads
    expect(replayed()).to.deep.equal([
      {
        method: "refreshing",
        params: { authSignature: "user-a", generation: 1 },
      },
      {
        method: "status",
        params: { loggedIn: true, authSignature: "user-a", generation: 1 },
      },
    ]);
  });

  it("keeps the ended refresh on a later status without one", () => {
    notifications.recordRefreshing({ authSignature: "user-a", generation: 1 });
    notifications.recordStatus({
      loggedIn: true,
      authSignature: "user-a",
      generation: 1,
    });
    notifications.recordStatus({ loggedIn: true, authSignature: "user-b" });

    expect(replayed()).to.deep.equal([
      {
        method: "refreshing",
        params: { authSignature: "user-a", generation: 1 },
      },
      {
        method: "status",
        params: { loggedIn: true, authSignature: "user-b", generation: 1 },
      },
    ]);
  });

  it("reports a refresh until a status ends it", () => {
    expect(notifications.pendingRefresh()).to.equal(undefined);

    notifications.recordRefreshing({ authSignature: "user-a", generation: 1 });
    expect(notifications.pendingRefresh()).to.deep.equal({
      authSignature: "user-a",
      generation: 1,
    });

    notifications.recordStatus({
      loggedIn: true,
      authSignature: "user-a",
      generation: 1,
    });
    expect(notifications.pendingRefresh()).to.equal(undefined);
  });

  it("counts what is sent, and forgets it on reset", () => {
    notifications.recordRefreshing({ authSignature: "user-a", generation: 1 });
    notifications.recordStatus({
      loggedIn: true,
      authSignature: "user-a",
      generation: 1,
    });
    const version = notifications.version;

    notifications.reset();

    expect(notifications.version).to.be.greaterThan(version);
    expect(replayed()).to.deep.equal([]);
  });
});
