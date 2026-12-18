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
import { VSBrowser } from "vscode-extension-tester";

import { UIUtils } from "../../../ui-test-utils/ui-utils";
import {
  continueButton,
  licenseContent,
  licenseName,
  listContinueButton,
  openCatalog,
  openCfsBasePluginsOnly,
  packageCardCheckbox,
  registerPackageManagerHooks,
  reviewCardFieldValue,
  selectPackageVersion,
  setSearchQuery,
  switchToLicensePreview,
  versionAlreadyInstalledError,
  viewLicenseButton,
} from "../../page-objects/homePageSection";

/*
 * Feature: CFS Package Manager - version selection on the install list page
 *     As a CodeFusion Studio user
 *     I want the list page to stop me from installing a version I already have
 *     So that I don't accidentally re-run a no-op install
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And a conan cache has been seeded with fixture packages
 *       (cfs_base_plugins and several of its versions, among others)
 */
describe("CFS Package Manager Install Tests", function () {
  // Allow retries for flaky UI tests
  this.retries(3);

  registerPackageManagerHooks("[packman-install-test]");

  /*
   * Scenario: Selecting a non-installed version lets the user continue to review
   *     Given the catalog is filtered to "cfs_base_plugins"
   *     When I select it and pick a version other than the installed one
   *       from its version dropdown
   *     Then no "already installed" error is shown and Continue is enabled
   *     When I click Continue
   *     Then the Review Summary page appears and its Continue button is enabled
   */
  it("allows review after selecting a version other than the installed one @smoke @regression", async function () {
    this.timeout(300000);
    const view = await openCfsBasePluginsOnly();
    console.log("[packman-install-test] catalog filtered to cfs_base_plugins");

    await UIUtils.clickElement(view, packageCardCheckbox("cfs_base_plugins"));
    console.log("[packman-install-test] checkbox clicked");

    await selectPackageVersion("cfs_base_plugins", "non-installed");
    console.log(
      "[packman-install-test] non-installed version selected from dropdown",
    );

    const errors = await view.findWebElements(
      versionAlreadyInstalledError("cfs_base_plugins"),
    );
    expect(
      errors,
      "'already installed' error shown for a version that isn't installed",
    ).to.be.empty;
    console.log(
      "[packman-install-test] confirmed no 'already installed' error",
    );

    const continueEl = await UIUtils.findWebElement(view, continueButton);
    expect(
      await continueEl.getAttribute("disabled"),
      "Continue button is disabled despite a non-installed version being selected",
    ).to.be.null;
    console.log("[packman-install-test] list page's Continue is enabled");

    await continueEl.click();
    console.log("[packman-install-test] clicked list page's Continue");

    await UIUtils.sleep(2000);

    // Confirms we've landed on the Review Summary page (its "View License"
    // link only exists there) before reading its package card's fields.
    await UIUtils.waitForElement(view, viewLicenseButton);
    console.log("[packman-install-test] Review Summary page loaded");

    // These values come from the SW package catalog fixture built by
    // buildSwPackageCatalogZip() in sw-package-catalog-fixture.ts - keep in
    // sync if that fixture's cfs_base_plugins entry changes.
    const description = await UIUtils.findWebElement(
      view,
      reviewCardFieldValue("Description"),
    );
    expect(
      await description.getText(),
      "Description field did not show the catalog-fetched description",
    ).to.equal("CFS plugins for MAX32XXX, MAX78XXX and SHARC-FX families");
    console.log("[packman-install-test] Description field verified");

    const type = await UIUtils.findWebElement(
      view,
      reviewCardFieldValue("Type"),
    );
    expect(await type.getText(), "Type field did not match").to.equal("plugin");
    console.log("[packman-install-test] Type field verified");

    const cfsCompatibility = await UIUtils.findWebElement(
      view,
      reviewCardFieldValue("CFS Compatibility"),
    );
    expect(
      await cfsCompatibility.getText(),
      "CFS Compatibility field did not match",
    ).to.equal(">=2.0.0");
    console.log("[packman-install-test] CFS Compatibility field verified");

    const license = await UIUtils.findWebElement(
      view,
      reviewCardFieldValue("License"),
    );
    expect(await license.getText(), "License field did not match").to.contain(
      "Apache-2.0",
    );
    console.log("[packman-install-test] License field verified");

    const supportedSocs = await UIUtils.findWebElement(
      view,
      reviewCardFieldValue("Supported SOCs"),
    );
    expect(
      await supportedSocs.getText(),
      "Supported SOCs field did not match",
    ).to.equal("MAX32655, MAX32690, MAX78002");
    console.log("[packman-install-test] Supported SOCs field verified");

    const reviewContinue = await VSBrowser.instance.driver.wait(
      async () => {
        // Multiple "Continue" buttons can exist in the DOM at once (list and
        // review page views stay mounted, just hidden, to preserve state) -
        // pick the one that's actually visible, not just enabled.
        const buttons = await view.findWebElements(continueButton);
        for (const button of buttons) {
          if (
            (await button.isDisplayed()) &&
            (await button.getAttribute("disabled")) === null
          ) {
            return button;
          }
        }
        return undefined;
      },
      60000,
      "Review Summary page's Continue button never became enabled",
    );
    expect(reviewContinue, "Review Summary page's Continue button not found").to
      .not.be.undefined;
    console.log(
      "[packman-install-test] Review Summary page's Continue is enabled",
    );
  });

  /*
   * Scenario: Viewing a package's license from the Review Summary page
   *     Given I've selected the local licensed fixture package
   *       and reached the Review Summary page
   *     When I click its "View License" link
   *     Then a new editor tab opens with that package's license preview
   *     And its text contains the exported Apache License terms
   */
  it("opens the license preview tab and shows the package's license text @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();
    await setSearchQuery(view, "test_pkg_with_license1");
    await UIUtils.clickElement(
      view,
      packageCardCheckbox("test_pkg_with_license1"),
    );

    const continueEl = await UIUtils.findWebElement(view, continueButton);
    await continueEl.click();
    console.log("[packman-install-test] clicked list page's Continue");

    // Confirms we've landed on the Review Summary page (its "View License"
    // link only exists there) before interacting with its package card.
    await UIUtils.waitForElement(view, viewLicenseButton);
    console.log("[packman-install-test] Review Summary page loaded");

    await UIUtils.clickElement(view, viewLicenseButton);
    console.log("[packman-install-test] clicked View License");

    const licenseView = await switchToLicensePreview(
      "test_pkg_with_license1",
      "Apache-2.0",
    );
    const name = await UIUtils.findWebElement(licenseView, licenseName);
    expect(await name.getText(), "License identifier did not match").to.equal(
      "Apache-2.0",
    );
    const content = await UIUtils.findWebElement(licenseView, licenseContent);
    const text = (await content.getText()).trim();
    expect(
      text,
      "License preview did not load the fixture's exported license terms",
    ).to.contain(
      "TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION",
    );
    console.log("[packman-install-test] license preview text verified");
  });

  /*
   * Scenario: Proceeding with the already-installed version is blocked
   *     Given the catalog is filtered to "cfs_base_plugins"
   *     When I choose its installed version and select the package
   *     Then a "This version is already installed..." error is shown
   *     And the Continue button is disabled
   */
  it("shows an 'already installed' error and disables Continue when the installed version stays selected @regression", async function () {
    this.timeout(300000);
    const view = await openCfsBasePluginsOnly();
    console.log("[packman-install-test] catalog filtered to cfs_base_plugins");

    // Explicitly pick the version labelled "Installed" (rather than relying
    // on the dropdown's default selection, which is the latest version and
    // may not be the installed one) so this deterministically exercises the
    // already-installed comparison regardless of fixture install order.
    await selectPackageVersion("cfs_base_plugins", "installed");
    console.log(
      "[packman-install-test] 'Installed' version selected from dropdown",
    );

    await UIUtils.clickElement(view, packageCardCheckbox("cfs_base_plugins"));
    console.log("[packman-install-test] checkbox clicked");

    const error = await UIUtils.waitForElement(
      view,
      versionAlreadyInstalledError("cfs_base_plugins"),
    );
    expect(
      await error.isDisplayed(),
      "'already installed' error not shown for the installed version",
    ).to.be.true;
    console.log(
      "[packman-install-test] 'already installed' error confirmed shown",
    );

    const continueEl = await UIUtils.findWebElement(view, listContinueButton);
    // Selenium's isEnabled() does not recognize disabled custom elements.
    expect(
      await continueEl.getAttribute("disabled"),
      "Continue button is enabled despite the installed version being selected",
    ).to.not.be.null;
    console.log("[packman-install-test] Continue button confirmed disabled");
  });
});
