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
import * as path from "path";
import {
  NotificationType,
  VSBrowser,
  WebView,
  Workbench,
} from "vscode-extension-tester";

import { UIUtils } from "../../../ui-test-utils/ui-utils";
import {
  appDataEnvVarName,
  computePkgMgrAppDataPath,
} from "../../../ui-test-utils/conan-fixture";
import {
  acceptLicenseButton,
  clearPackageInstallNotifications,
  continueThroughPackageReview,
  finishButton,
  installingPackagesHeading,
  installRow,
  installStatus,
  listContinueButton,
  licenseContent,
  openCfsBasePluginsOnly,
  packageCardCheckbox,
  packageCardInstalledBadge,
  resetToWorkbench,
  reviewBackButton,
  packageCardDropdownSelector,
  searchInput,
  selectPackageVersion,
  setSearchQuery,
  viewLicenseButton,
} from "../../page-objects/homePageSection";

const PACKAGE = "cfs_base_plugins";

/**
 * Checks an info notification outside the webview, then restores its frame.
 */
async function waitForInfoNotification(
  view: WebView,
  matches: (message: string) => boolean,
  description: string,
  timeout = 60000,
): Promise<void> {
  await view.switchBack();
  try {
    const center = await new Workbench().openNotificationsCenter();
    try {
      await VSBrowser.instance.driver.wait(
        async () => {
          const notifications = await center.getNotifications(
            NotificationType.Info,
          );
          for (const notification of notifications) {
            if (matches(await notification.getMessage())) {
              return true;
            }
          }
          return false;
        },
        timeout,
        `Notification not shown: ${description}`,
      );
    } finally {
      await center.close();
    }
  } finally {
    await view.switchToFrame();
  }
}

/*
 * Feature: CFS Package Manager - install progress and completion
 *     As a CodeFusion Studio user
 *     I want clear feedback while a package installs
 *     So that I know when the install has finished successfully
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And a conan cache has been seeded with fixture packages
 *       (cfs_base_plugins and several of its versions, among others)
 */
describe("CFS Package Manager Install Package Verify Tests", function () {
  beforeEach(async function () {
    this.timeout(60000);
    await resetToWorkbench();
    await new Workbench().executeCommand("workbench.action.closeAllEditors");
  });

  afterEach(async function () {
    // Preserve the failure state for ExTester's screenshot.
    if (this.currentTest?.state === "failed") {
      return;
    }
    await resetToWorkbench();
    await new Workbench().executeCommand("workbench.action.closeAllEditors");
  });

  async function verifySuccessfulInstall(view: WebView): Promise<string> {
    const driver = VSBrowser.instance.driver;

    // Start from a clean notification center so only this install's
    // notifications can satisfy the assertions below.
    await clearPackageInstallNotifications(view);

    // When I select the package
    await UIUtils.clickElement(view, packageCardCheckbox(PACKAGE));

    // And I select a non-installed version
    await selectPackageVersion(PACKAGE, "non-installed");
    const selectedVersion = await driver.executeScript<string>(
      `return document.querySelector('${packageCardDropdownSelector(PACKAGE)}')?.value ?? '';`,
    );
    expect(
      selectedVersion,
      "No version is selected in the dropdown after choosing one",
    ).to.not.be.empty;

    // And I continue through Review Summary
    await continueThroughPackageReview(view);

    // And I accept any required license
    // Cached packages may skip the license page.
    await driver.wait(
      async () => {
        const rows = await view.findWebElements(installRow(PACKAGE));
        if (rows.length && (await rows[0].isDisplayed())) {
          return true;
        }
        const accept = await view.findWebElements(acceptLicenseButton);
        if (
          accept.length &&
          (await accept[0].isDisplayed()) &&
          (await accept[0].getAttribute("disabled")) === null
        ) {
          await accept[0].click();
        }
        return false;
      },
      300000,
      "'Installing Packages' page never appeared",
    );
    // Then the Installing Packages page is shown
    expect(
      await view.findWebElements(installingPackagesHeading),
      "'Installing Packages' heading not shown",
    ).to.not.be.empty;

    // And Finish is disabled while the row is In Progress
    // A fast install may already be complete; snapshot both values atomically.
    const status = await UIUtils.findWebElement(view, installStatus(PACKAGE));
    const finish = await UIUtils.findWebElement(view, finishButton);
    const { initialStatus, finishDisabled } = await driver.executeScript<{
      initialStatus: string;
      finishDisabled: boolean;
    }>(
      `return {
        initialStatus: arguments[0].textContent.trim(),
        finishDisabled: arguments[1].hasAttribute('disabled')
      };`,
      status,
      finish,
    );
    expect(
      ["In Progress", "OK"],
      "Install row showed an unexpected initial status",
    ).to.include(initialStatus);
    if (initialStatus === "In Progress") {
      expect(
        finishDisabled,
        "Finish must be disabled while the install is in progress",
      ).to.be.true;
    }

    // Then the install row identifies the selected package and version
    const row = await UIUtils.findWebElement(view, installRow(PACKAGE));
    const rowText = await row.getText();
    expect(rowText, "Install row did not show the package name").to.contain(
      PACKAGE,
    );
    expect(rowText, "Install row did not show the selected version").to.contain(
      `v${selectedVersion}`,
    );

    // And the installing notification is shown
    await waitForInfoNotification(
      view,
      (m) => m.startsWith(`CFS: Installing package ${PACKAGE}/`),
      `CFS: Installing package ${PACKAGE}/<version>...`,
    );

    // Then completion, success notification and the Installed version are verified
    await verifyInstallCompletion(view, PACKAGE, selectedVersion);
    return selectedVersion;
  }

  async function verifyInstallCompletion(
    view: WebView,
    name: string,
    version: string,
  ): Promise<void> {
    const driver = VSBrowser.instance.driver;
    const status = await UIUtils.waitForElement(
      view,
      installStatus(name),
      60000,
    );
    // When installation completes, Then the row is OK
    await driver.wait(
      async () => {
        const text = await status.getText();
        expect(text, `Installation failed for ${name}/${version}`).to.not.equal(
          "Failed",
        );
        return text === "OK";
      },
      300000,
      `${name}/${version} never reached OK`,
    );
    // And Finish is enabled
    const finish = await UIUtils.findWebElement(view, finishButton);
    await driver.wait(
      async () => (await finish.getAttribute("disabled")) === null,
      30000,
      "Finish did not enable after installation",
    );
    // And the success notification is shown
    await waitForInfoNotification(
      view,
      (message) => message === `CFS: Successfully installed ${name}.`,
      `CFS: Successfully installed ${name}.`,
    );
    await view.switchBack();
    await UIUtils.dismissAllNotifications(new Workbench(), VSBrowser.instance);
    await view.switchToFrame();

    // When I click Finish, Then the progress page closes and the catalog is visible
    await finish.click();
    await driver.wait(
      async () => (await view.findWebElements(installRow(name))).length === 0,
      30000,
      "Installation progress remained open after Finish",
    );
    const search = await UIUtils.waitForElement(view, searchInput, 30000);
    await driver.wait(
      () => search.isDisplayed(),
      30000,
      "Catalog is not visible after Finish",
    );
    // And the catalog shows the selected version as Installed
    await setSearchQuery(view, name);
    const badge = await UIUtils.waitForElement(
      view,
      packageCardInstalledBadge(name),
      30000,
    );
    expect(await badge.isDisplayed(), "Installed badge is hidden").to.be.true;
    expect(
      await badge.getText(),
      "Installed badge shows the wrong version",
    ).to.contain(`v${version}`);
  }

  /*
   * Scenario: Installing a plugin shows progress, notifications and completion
   *     Given the catalog is filtered to "cfs_base_plugins"
   *     When I select the package and a non-installed version
   *     And I continue through Review Summary and accept any required license
   *     Then the install row identifies the selected package and version
   *     And Finish is disabled while the row is In Progress
   *     And the installing notification is shown
   *     When installation completes
   *     Then the row is OK and Finish is enabled
   *     And the success notification is shown
   *     When I click Finish
   *     Then the catalog shows the selected version as Installed
   */
  it("shows install progress, notifications and enables Finish once installed @smoke @regression", async function () {
    this.timeout(600000);
    // Given the catalog is filtered to "cfs_base_plugins"
    const view = await openCfsBasePluginsOnly();
    // When I install a non-installed version
    // Then progress, notifications, Finish and the Installed version are verified
    await verifySuccessfulInstall(view);
  });

  /*
   * Scenario: Returning from review preserves the pending selection
   *     Given I selected a non-installed plugin version
   *     When I open Review Summary and go Back without installing
   *     Then the catalog retains the selected version and enabled Continue
   *     And its Installed badge has not changed
   *     And no installation progress row is present
   */
  it("preserves the selected version and installed state when returning from review @regression", async function () {
    this.timeout(300000);
    // Given I selected a non-installed plugin version
    const view = await openCfsBasePluginsOnly();
    const installedBadge = await UIUtils.findWebElement(
      view,
      packageCardInstalledBadge(PACKAGE),
    );
    const installedBefore = await installedBadge.getText();
    await UIUtils.clickElement(view, packageCardCheckbox(PACKAGE));
    await selectPackageVersion(PACKAGE, "non-installed");
    const driver = VSBrowser.instance.driver;
    const selectedBefore = await driver.executeScript<string>(
      `return document.querySelector('${packageCardDropdownSelector(PACKAGE)}').value;`,
    );
    expect(selectedBefore, "No pending version was selected").to.not.be.empty;
    // When I open Review Summary and go Back without installing
    await UIUtils.clickElement(view, listContinueButton);
    await UIUtils.waitForElement(view, viewLicenseButton, 60000);
    await UIUtils.clickElement(view, reviewBackButton);

    // Then the catalog retains the selected version and enabled Continue
    await driver.wait(
      async () =>
        (await UIUtils.findWebElement(view, searchInput)).isDisplayed(),
      30000,
      "Catalog did not become visible after Back",
    );
    expect(
      await driver.executeScript<string>(
        `return document.querySelector('${packageCardDropdownSelector(PACKAGE)}').value;`,
      ),
      "Back discarded the selected version",
    ).to.equal(selectedBefore);
    const continueEl = await UIUtils.findWebElement(view, listContinueButton);
    expect(
      await continueEl.getAttribute("disabled"),
      "Continue should remain enabled for the pending selection",
    ).to.be.null;
    // And its Installed badge has not changed
    expect(
      await installedBadge.getText(),
      "Returning from review changed the installed version",
    ).to.equal(installedBefore);
    // And no installation progress row is present
    expect(
      await view.findWebElements(installRow(PACKAGE)),
      "Returning from review unexpectedly started an install",
    ).to.be.empty;

    // And the preserved selection can be reviewed again
    await continueEl.click();
    await UIUtils.waitForElement(view, viewLicenseButton, 60000);
  });

  /*
   * Scenario: Another version can be installed after finishing an install
   *     Given I installed a plugin version and clicked Finish
   *     When I select and install a different version from the returned catalog
   *     Then the second install shows its own version and notifications
   *     And Finish follows the new install's progress state
   *     And the final Installed badge reflects the second version
   */
  it("supports consecutive version installs without stale progress or catalog state @regression", async function () {
    this.timeout(1200000);
    // Given I installed a plugin version and clicked Finish
    const view = await openCfsBasePluginsOnly();
    const firstVersion = await verifySuccessfulInstall(view);
    // When I select and install a different version from the returned catalog
    // Then its version, notifications, Finish state and Installed badge are verified
    const secondVersion = await verifySuccessfulInstall(view);
    // And the second install uses a different version
    expect(
      secondVersion,
      "The second install did not choose a different version",
    ).to.not.equal(firstVersion);
  });

  /*
   * Scenario: Explicitly accepting a previously unaccepted package license
   *     Given the local licensed fixture is not installed or cached
   *     When I select it and continue through Review Summary
   *     Then its Apache license text is displayed before installation
   *     And Accept License(s) and Install is enabled for the reviewed license
   *     And no installation progress row exists before acceptance
   *     When I accept the license
   *     Then installation completes with an OK row and enabled Finish
   *     And the catalog shows the fixture version as Installed
   */
  it("requires explicit license acceptance before installing an uncached licensed package @regression", async function () {
    this.timeout(600000);
    const name = "test_pkg_with_license1";
    const version = "1.0.0";
    const envVar = appDataEnvVarName();
    const root = envVar ? process.env[envVar] : undefined;
    if (!root || !path.basename(root).startsWith("cfs-packman-fixture-")) {
      throw new Error(
        "License test requires an isolated Package Manager fixture cache",
      );
    }

    // Given the local licensed fixture is not installed or cached
    // Cached packages bypass license acceptance, including on a Mocha retry.
    const { ConanPkgManager } = await import("cfs-package-manager");
    const indexDir = computePkgMgrAppDataPath(root);
    const api = new ConanPkgManager({
      indexDir,
      conanHome: path.join(indexDir, "conan"),
    });
    await api.init();
    if ((await api.list(name)).some((pkg) => pkg.name === name)) {
      await api.uninstall(name);
    }
    if ((await api.listCache(`${name}/${version}`)).length > 0) {
      await api.delete(`${name}/${version}`);
    }

    // When I select it and continue through Review Summary
    const view = await openCfsBasePluginsOnly();
    await setSearchQuery(view, name);
    await clearPackageInstallNotifications(view);
    await UIUtils.clickElement(view, packageCardCheckbox(name));
    const driver = VSBrowser.instance.driver;
    await continueThroughPackageReview(view);

    // Then its Apache license text is displayed before installation
    const content = await UIUtils.waitForElement(view, licenseContent, 120000);
    expect(
      await content.getText(),
      "Exported license text was not displayed",
    ).to.contain(
      "TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION",
    );
    // And Accept License(s) and Install is enabled for the reviewed license
    const accept = await UIUtils.waitForElement(
      view,
      acceptLicenseButton,
      30000,
    );
    await driver.wait(
      async () => (await accept.getAttribute("disabled")) === null,
      30000,
      "Accept License(s) and Install did not enable for the reviewed license",
    );
    expect(await accept.isDisplayed(), "License acceptance button is hidden").to
      .be.true;
    // And no installation progress row exists before acceptance
    expect(
      await view.findWebElements(installRow(name)),
      "Installation started before explicit license acceptance",
    ).to.be.empty;
    // When I accept the license
    await accept.click();

    // Then the row is OK, Finish enables, and the fixture version is Installed
    await verifyInstallCompletion(view, name, version);
  });
});
