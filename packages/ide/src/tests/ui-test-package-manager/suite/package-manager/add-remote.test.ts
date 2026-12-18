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
import { VSBrowser, Workbench } from "vscode-extension-tester";
import { UIUtils } from "../../../ui-test-utils/ui-utils";
import {
  registerPackageManagerHooks,
  resetToWorkbench,
} from "../../page-objects/homePageSection";
import {
  addRemoteButton,
  addRemote,
  clickRemoteAction,
  closeRemoteSidebarButton,
  configureRemoteButton,
  deleteRemoteButton,
  getRemoteFieldInput,
  openRemotes,
  remoteAuthDropdown,
  remoteCard,
  remoteCardAuth,
  remoteCardToggle,
  remoteCardUrl,
  remoteNameInput,
  remoteNameError,
  remoteUrlInput,
  remoteUrlError,
  removeRemote,
  reopenRemotes,
  setRemoteEnabled,
  submitRemoteButton,
  typeRemoteField,
  waitForRemoteSidebarClosed,
  waitForRemoteState,
} from "../../page-objects/remotes-section/remotes-screen";

const REMOTE_NAME = "ui-add-remote";
const CONFIGURE_REMOTE_NAME = "ui-configure-remote";
const DISABLE_REMOTE_NAME = "ui-disable-remote";
const REENABLE_REMOTE_NAME = "ui-reenable-remote";
const CANCELLED_REMOTE_NAME = "ui-cancelled-remote";
const SUITE_REMOTE_NAMES = [
  REMOTE_NAME,
  CONFIGURE_REMOTE_NAME,
  DISABLE_REMOTE_NAME,
  REENABLE_REMOTE_NAME,
  CANCELLED_REMOTE_NAME,
];
// Use a loopback alias so the URL differs from the seeded localhost remote.
const REMOTE_HOST =
  process.env.CONAN_SERVER_HOST === "127.0.0.1" ? "localhost" : "127.0.0.1";
const REMOTE_URL = new URL(
  `http://${REMOTE_HOST}:${process.env.CONAN_SERVER_PORT ?? "9300"}`,
).href;

async function recoverSuiteRemotes(): Promise<void> {
  const view = await reopenRemotes();
  for (const name of SUITE_REMOTE_NAMES) {
    if ((await view.findWebElements(remoteCard(name))).length > 0) {
      await removeRemote(view, name);
    }
  }
  await resetToWorkbench();
  await new Workbench().executeCommand("workbench.action.closeAllEditors");
}

/*
 * Feature: CFS Package Manager - add and manage a custom remote
 *     As a CodeFusion Studio user
 *     I want to add, configure, enable and disable custom package sources
 *     So that I can control which sources the Package Manager uses
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And the suite uses an isolated package cache and a local Conan server
 */
describe("CFS Package Manager Add Remote Tests", function () {
  registerPackageManagerHooks("[packman-add-remote-test]");

  beforeEach(async function () {
    this.timeout(300000);
    // Recover on the next attempt so failure screenshots retain the broken state.
    await recoverSuiteRemotes();
  });

  /*
   * Scenario: Add a custom remote without authentication
   *     Given the Package Manager Remotes tab has loaded
   *     When I click Add remote
   *     And I enter a unique name and the local server URL
   *     And I submit the form with No Auth
   *     Then the sidebar closes and the enabled custom remote is listed
   *     And its name, URL and authentication are correct
   *     And the remote remains after closing and reopening Package Manager
   *     And I remove the test-created remote
   */
  it("adds and persists a custom remote with No Auth @smoke @regression", async function () {
    this.timeout(300000);
    let view = await openRemotes();

    expect(
      await view.findWebElements(remoteCard(REMOTE_NAME)),
      "The test remote must not exist before it is added",
    ).to.be.empty;

    await clickRemoteAction(view, addRemoteButton);
    await typeRemoteField(view, remoteNameInput, REMOTE_NAME);
    await typeRemoteField(view, remoteUrlInput, REMOTE_URL);
    expect(
      await UIUtils.getAttributeFromWebElementBy(
        view,
        remoteAuthDropdown,
        "value",
      ),
      "New remotes should default to No Auth",
    ).to.equal("none");

    await clickRemoteAction(view, submitRemoteButton);
    await waitForRemoteSidebarClosed(view);

    const card = await UIUtils.waitForElement(
      view,
      remoteCard(REMOTE_NAME),
      120000,
    );
    expect(
      await card.getText(),
      "Added remote did not show its name",
    ).to.contain(REMOTE_NAME);
    expect(
      await card.getText(),
      "Added remote was not marked Custom",
    ).to.contain("Custom");
    const toggle = await UIUtils.findWebElement(
      view,
      remoteCardToggle(REMOTE_NAME),
    );
    expect(await toggle.isSelected(), "Added remote should be enabled").to.be
      .true;

    // Reopen the webview to verify the backend retained the remote.
    view = await reopenRemotes();

    const url = await UIUtils.waitForElement(
      view,
      remoteCardUrl(REMOTE_NAME),
      120000,
    );
    expect(await url.getText(), "Persisted remote URL was incorrect").to.equal(
      REMOTE_URL,
    );
    const auth = await UIUtils.waitForElement(
      view,
      remoteCardAuth(REMOTE_NAME),
      120000,
    );
    expect(
      await auth.getText(),
      "Persisted remote authentication was incorrect",
    ).to.equal("No Auth");

    await removeRemote(view, REMOTE_NAME);
  });

  /*
   * Scenario: Configure an enabled custom remote without changing it
   *     Given I have added an enabled custom remote with No Auth
   *     When I open Configure
   *     Then its existing name and URL are read-only
   *     And its authentication is No Auth
   *     And the workbench notification center is open over the sidebar
   *     When I save without changing authentication
   *     Then notifications no longer obstruct Submit
   *     And the sidebar closes and the remote remains enabled
   */
  it("allows configuring an enabled remote and keeps its identity read-only @regression", async function () {
    this.timeout(300000);
    const name = CONFIGURE_REMOTE_NAME;
    const view = await openRemotes();
    await addRemote(view, name, REMOTE_URL);

    await clickRemoteAction(view, configureRemoteButton(name));
    const nameInput = await getRemoteFieldInput(view, remoteNameInput);
    const urlInput = await getRemoteFieldInput(view, remoteUrlInput);
    expect(
      await nameInput.getAttribute("value"),
      "Configure showed the wrong name",
    ).to.equal(name);
    expect(
      await urlInput.getAttribute("value"),
      "Configure showed the wrong URL",
    ).to.equal(REMOTE_URL);
    expect(
      await nameInput.getAttribute("readonly"),
      "Remote name must be read-only",
    ).to.not.be.null;
    expect(
      await urlInput.getAttribute("readonly"),
      "Remote URL must be read-only",
    ).to.not.be.null;
    expect(
      await UIUtils.getAttributeFromWebElementBy(
        view,
        remoteAuthDropdown,
        "value",
      ),
      "Configure should retain No Auth",
    ).to.equal("none");

    await view.switchBack();
    try {
      const center = await new Workbench().openNotificationsCenter();
      expect(
        await center.isDisplayed(),
        "Notification center must be visible to exercise overlay cleanup",
      ).to.be.true;
    } finally {
      await view.switchToFrame();
    }

    await clickRemoteAction(view, submitRemoteButton);
    await waitForRemoteSidebarClosed(view);
    await waitForRemoteState(view, name, true);
    expect(
      await (
        await UIUtils.findWebElement(view, remoteCardAuth(name))
      ).getText(),
      "Saving unchanged configuration should preserve authentication",
    ).to.equal("No Auth");
    await removeRemote(view, name);
  });

  /*
   * Scenario: Disable a remote while its Configure sidebar is open
   *     Given I have opened Configure for an enabled custom remote
   *     When I disable that remote
   *     Then Configure closes and its action is disabled
   *     And its authentication label is hidden while its URL remains visible
   *     And Delete is still available
   *     When I reopen Package Manager
   *     Then the remote remains disabled and cannot be configured
   */
  it("disables a configured remote and persists the disabled behavior @regression", async function () {
    this.timeout(300000);
    const name = DISABLE_REMOTE_NAME;
    let view = await openRemotes();
    await addRemote(view, name, REMOTE_URL);
    await clickRemoteAction(view, configureRemoteButton(name));
    await getRemoteFieldInput(view, remoteNameInput);

    await setRemoteEnabled(view, name, false);
    await waitForRemoteSidebarClosed(view);
    expect(
      await view.findWebElements(remoteCardAuth(name)),
      "Disabled custom remotes should not display authentication",
    ).to.be.empty;
    expect(
      await (await UIUtils.findWebElement(view, remoteCardUrl(name))).getText(),
      "Disabling must not change the remote URL",
    ).to.equal(REMOTE_URL);

    view = await reopenRemotes();
    await waitForRemoteState(view, name, false);
    expect(
      await (
        await UIUtils.findWebElement(view, configureRemoteButton(name))
      ).getAttribute("disabled"),
      "A disabled remote must not be configurable after reopening",
    ).to.not.be.null;
    expect(
      await view.findWebElements(remoteCardAuth(name)),
      "A persisted disabled remote should still hide authentication",
    ).to.be.empty;
    expect(
      await (
        await UIUtils.findWebElement(view, deleteRemoteButton(name))
      ).getAttribute("disabled"),
      "A disabled remote should remain removable",
    ).to.be.null;
    await removeRemote(view, name);
  });

  /*
   * Scenario: Re-enable a disabled custom remote
   *     Given I have added and disabled a custom remote
   *     When I enable the remote again
   *     Then No Auth is restored and Configure becomes available
   *     And the existing name and URL are retained in Configure
   *     When I reopen Package Manager
   *     Then the remote remains enabled with the same authentication
   */
  it("re-enables a disabled remote and restores configuration and authentication @regression", async function () {
    this.timeout(300000);
    const name = REENABLE_REMOTE_NAME;
    let view = await openRemotes();
    await addRemote(view, name, REMOTE_URL);
    await setRemoteEnabled(view, name, false);
    await setRemoteEnabled(view, name, true);

    expect(
      await (
        await UIUtils.findWebElement(view, remoteCardAuth(name))
      ).getText(),
      "Re-enabling should restore No Auth",
    ).to.equal("No Auth");
    await clickRemoteAction(view, configureRemoteButton(name));
    expect(
      await (
        await getRemoteFieldInput(view, remoteNameInput)
      ).getAttribute("value"),
      "Re-enabling should preserve the configured name",
    ).to.equal(name);
    expect(
      await (
        await getRemoteFieldInput(view, remoteUrlInput)
      ).getAttribute("value"),
      "Re-enabling should preserve the configured URL",
    ).to.equal(REMOTE_URL);
    await clickRemoteAction(view, closeRemoteSidebarButton);
    await waitForRemoteSidebarClosed(view);

    view = await reopenRemotes();
    await waitForRemoteState(view, name, true);
    expect(
      await (
        await UIUtils.findWebElement(view, remoteCardAuth(name))
      ).getText(),
      "Re-enabled remote authentication should persist after reopening",
    ).to.equal("No Auth");
    await removeRemote(view, name);
  });

  /*
   * Scenario: Validate the Add remote form and cancel without saving
   *     Given I have opened Add remote
   *     When I submit empty fields, invalid values or an existing remote name
   *     Then field errors explain the problem and submission is disabled
   *     When I correct the fields
   *     Then the errors clear and submission becomes available
   *     When I close and reopen Add remote without submitting
   *     Then no remote was created and the fields are empty
   */
  it("validates remote details and discards a cancelled add form @regression", async function () {
    this.timeout(300000);
    const name = CANCELLED_REMOTE_NAME;
    const view = await openRemotes();
    await clickRemoteAction(view, addRemoteButton);
    await clickRemoteAction(view, submitRemoteButton);

    for (const [selector, message] of [
      [remoteNameError, "Enter a remote name."],
      [remoteUrlError, "Enter a remote URL."],
    ] as const) {
      const error = await UIUtils.waitForElement(view, selector, 30000);
      expect(await error.getText(), "Missing required-field error").to.equal(
        message,
      );
    }
    expect(
      await UIUtils.getAttributeFromWebElementBy(
        view,
        submitRemoteButton,
        "disabled",
      ),
      "Empty remote details must not be submittable",
    ).to.not.be.null;

    await typeRemoteField(view, remoteNameInput, "invalid.remote");
    await typeRemoteField(view, remoteUrlInput, "ftp://localhost/packages");
    expect(
      await (await UIUtils.findWebElement(view, remoteNameError)).getText(),
      "Invalid name should explain the allowed characters",
    ).to.equal("Use only letters, numbers, hyphens, and underscores.");
    expect(
      await (await UIUtils.findWebElement(view, remoteUrlError)).getText(),
      "Unsupported URL scheme should be rejected",
    ).to.equal("Enter a valid http or https URL.");
    expect(
      await UIUtils.getAttributeFromWebElementBy(
        view,
        submitRemoteButton,
        "disabled",
      ),
      "Invalid remote details must not be submittable",
    ).to.not.be.null;

    await typeRemoteField(view, remoteNameInput, "LOCAL-TEST-SERVER");
    expect(
      await (await UIUtils.findWebElement(view, remoteNameError)).getText(),
      "Existing remote names must be rejected case-insensitively",
    ).to.equal("A remote with this name already exists.");
    await typeRemoteField(view, remoteNameInput, name);
    await typeRemoteField(view, remoteUrlInput, REMOTE_URL);
    await VSBrowser.instance.driver.wait(
      async () =>
        (await view.findWebElements(remoteNameError)).length === 0 &&
        (await view.findWebElements(remoteUrlError)).length === 0 &&
        (await UIUtils.getAttributeFromWebElementBy(
          view,
          submitRemoteButton,
          "disabled",
        )) === null,
      30000,
      "Correcting the remote details did not clear validation",
    );

    await clickRemoteAction(view, closeRemoteSidebarButton);
    await waitForRemoteSidebarClosed(view);
    expect(
      await view.findWebElements(remoteCard(name)),
      "Cancelling Add remote must not create a remote",
    ).to.be.empty;
    await clickRemoteAction(view, addRemoteButton);
    for (const selector of [remoteNameInput, remoteUrlInput]) {
      expect(
        await (await getRemoteFieldInput(view, selector)).getAttribute("value"),
        "Reopening Add remote should reset unsaved values",
      ).to.equal("");
    }
    await clickRemoteAction(view, closeRemoteSidebarButton);
    await waitForRemoteSidebarClosed(view);
  });

  /*
   * Scenario: Recover remotes left behind by a failed attempt
   *     Given a disabled suite remote and an enabled suite remote remain
   *     And Configure is open inside the webview
   *     When the next-attempt recovery runs twice
   *     Then only the suite remotes are removed
   *     And the seeded remote remains enabled
   *     And a test can reuse the same remote name and URL
   */
  it("recovers leftover remotes without changing other configured sources @regression", async function () {
    this.timeout(300000);
    let view = await openRemotes();
    await addRemote(view, REMOTE_NAME, REMOTE_URL);
    await setRemoteEnabled(view, REMOTE_NAME, false);
    await addRemote(view, CONFIGURE_REMOTE_NAME, REMOTE_URL);
    await clickRemoteAction(view, configureRemoteButton(CONFIGURE_REMOTE_NAME));
    await getRemoteFieldInput(view, remoteNameInput);

    await recoverSuiteRemotes();
    await recoverSuiteRemotes();
    view = await openRemotes();
    for (const name of SUITE_REMOTE_NAMES) {
      expect(
        await view.findWebElements(remoteCard(name)),
        `Recovery left the suite remote ${name} behind`,
      ).to.be.empty;
    }
    await waitForRemoteState(view, "local-test-server", true);
    await addRemote(view, REMOTE_NAME, REMOTE_URL);
    await removeRemote(view, REMOTE_NAME);
  });
});
