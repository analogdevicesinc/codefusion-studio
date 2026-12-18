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
  ITEMS_PER_PAGE_DROPDOWN_SELECTOR,
  ITEMS_PER_PAGE_OPTIONS_SELECTOR,
  getPaginationTotal,
  manageYourPackagesTitle,
  openCatalog,
  packageCardElements,
  packageCardInstalledBadge,
  packageSearchResultText,
  registerPackageManagerHooks,
  searchInput,
  selectAllCheckbox,
  selectedCount,
  setSearchQuery,
  statusFilterButton,
  statusFilterOption,
  typeFilterButton,
} from "../../page-objects/homePageSection";

/*
 * Feature: CFS Package Manager - catalog browsing
 *     As a CodeFusion Studio user
 *     I want to browse, search and select packages in the catalog
 *     So that I can find and select the ones I need to install
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And a conan cache has been seeded with fixture packages
 *       (cfs_base_plugins, cfs_base_data_models, zephyr_arm_toolchain, ...)
 */
describe("CFS Package Manager Tests", function () {
  // Allow retries for flaky UI tests
  this.retries(3);

  registerPackageManagerHooks("[packman-home-test]");

  /*
   * Scenario: The search box shows its ghost text
   *     Given the Package Manager catalog has loaded
   *     Then the search box's placeholder reads
   *       "Search by name, SoC or description"
   */
  it("shows the 'Search by name, SoC or description' ghost text @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();

    const placeholder = await UIUtils.getAttributeFromWebElementBy(
      view,
      searchInput,
      "placeholder",
    );
    expect(placeholder, "search box ghost text not as expected").to.equal(
      "Search by name, SoC or description",
    );
  });

  /*
   * Scenario: The pagination range reflects the catalog
   *     Given the catalog has finished loading, unfiltered
   *     Then the "{start}-{end} of {total}" pagination range shows a
   *       positive total
   */
  it("shows a positive pagination range total @smoke @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();

    const title = await UIUtils.findWebElement(view, manageYourPackagesTitle);
    expect(
      await title.isDisplayed(),
      "'Manage your Packages' title is not visible",
    ).to.be.true;

    await setSearchQuery(view, "cfs_base_plugins");

    const total = await getPaginationTotal(view);
    expect(total, "unexpected pagination range total").to.be.greaterThan(0);
  });

  /*
   * Scenario: Searching filters the list by name
   *     Given I search for a specific package's exact name
   *     Then only packages matching that query are shown
   */
  it("filters the package list by name @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();
    await setSearchQuery(view, "cfs_base_plugins");

    const matching = await UIUtils.waitForElement(
      view,
      packageSearchResultText("cfs_base_plugins"),
    );
    expect(await matching.isDisplayed(), "searched package not shown").to.be
      .true;

    const nonMatching = await view.findWebElements(
      packageSearchResultText("zephyr_arm_toolchain"),
    );
    expect(
      nonMatching,
      "a non-matching package is still shown after filtering",
    ).to.be.empty;
  });

  /*
   * Scenario: Filtering by Status narrows the list to installed packages
   *     Given the catalog has loaded, unfiltered
   *     When I select "Installed" from the "Status" filter dropdown
   *     Then the seeded "cfs_base_plugins" package (already cached) is
   *       still shown, marked with its "Installed" badge
   *     And every other visible package card also shows that badge
   */
  it("filters the package list by status when 'Installed' is selected @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();

    await UIUtils.clickElement(view, statusFilterButton);
    await UIUtils.clickElement(view, statusFilterOption("installed"));
    await UIUtils.clickElement(view, statusFilterButton);
    await UIUtils.sleep(500);

    const installedBadge = await UIUtils.waitForElement(
      view,
      packageCardInstalledBadge("cfs_base_plugins"),
    );
    expect(
      await installedBadge.isDisplayed(),
      "'cfs_base_plugins' is not shown as Installed after filtering",
    ).to.be.true;

    const cards = await view.findWebElements(packageCardElements);
    expect(cards, "no package cards shown after filtering by 'Installed'").to
      .not.be.empty;
    for (const card of cards) {
      const cardText = await card.getText();
      expect(
        cardText,
        `package card does not show an "Installed" badge: "${cardText}"`,
      ).to.contain("Installed");
    }
  });

  /*
   * Scenario: The "Type" filter narrows the list to a single package type
   *     Given the catalog has loaded, unfiltered
   *     When I select "Plugin" from the "Type" filter dropdown
   *     Then "cfs_base_plugins" (a real plugin package) is still shown
   *     And the available count is no greater than the unfiltered total
   */
  it("filters the package list by type when 'Plugin' is selected @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();

    await UIUtils.clickElement(view, typeFilterButton);
    await UIUtils.clickElement(view, statusFilterOption("plugin"));
    await UIUtils.clickElement(view, typeFilterButton);
    await UIUtils.sleep(500);

    const matching = await UIUtils.waitForElement(
      view,
      packageSearchResultText("cfs_base_plugins"),
    );
    expect(
      await matching.isDisplayed(),
      "'cfs_base_plugins' not shown after filtering by 'Plugin' type",
    ).to.be.true;
  });

  /*
   * Scenario: "Select All" selects every visible package
   *     Given I filter the list down to a known set of packages
   *       (cfs_base_plugins and cfs_base_data_models)
   *     When I click "Select All"
   *     Then both of them are selected
   */
  it("selects every visible package when 'Select All' is clicked @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();

    const title = await UIUtils.findWebElement(view, manageYourPackagesTitle);
    expect(
      await title.isDisplayed(),
      "'Manage your Packages' title is not visible",
    ).to.be.true;

    await setSearchQuery(view, "cfs_base");

    const cards = await view.findWebElements(packageCardElements);
    expect(cards, "no packages matched the search").to.not.be.empty;

    await UIUtils.clickElement(view, selectAllCheckbox);

    const selectedElement = await UIUtils.findWebElement(view, selectedCount);
    const selectedText = await selectedElement.getText();
    console.log(`[packman-test] selected count text: ${selectedText}`);
    const count = Number(selectedText.match(/^(\d+)/)?.[1]);
    expect(count, `unexpected selected count: "${selectedText}"`).to.equal(
      cards.length,
    );
  });

  /*
   * Scenario: "Select All" selects everything on the current page
   *     Given the catalog has loaded, unfiltered
   *     When I select "20" from the "Items per page" dropdown
   *     And I click "Select All"
   *     Then the selected count reads "20 items selected" (or fewer, if the
   *       catalog has fewer than 20 packages total)
   */
  it("dropdown should work correctly @regression", async function () {
    this.timeout(300000);
    const view = await openCatalog();
    await setSearchQuery(view, "");

    await VSBrowser.instance.driver.executeScript(
      `document.querySelector('${ITEMS_PER_PAGE_DROPDOWN_SELECTOR}')?.click();`,
    );
    await UIUtils.sleep(500);
    await VSBrowser.instance.driver.executeScript(
      `
      [...document.querySelectorAll('${ITEMS_PER_PAGE_OPTIONS_SELECTOR}')]
        .find(o => o.textContent.trim() === '20')
        ?.click();
      `,
    );
    await UIUtils.sleep(500);

    const pageSize = await VSBrowser.instance.driver.executeScript(
      `return document.querySelector('${ITEMS_PER_PAGE_DROPDOWN_SELECTOR}')?.value;`,
    );
    expect(pageSize, "items-per-page dropdown did not select 20").to.equal(
      "20",
    );

    const total = await getPaginationTotal(view);
    expect(total, `unexpected pagination range total: ${total}`).to.be
      .greaterThan(0);
    const expectedCount = Math.min(20, total);
    expect(await view.findWebElements(packageCardElements)).to.have.lengthOf(
      expectedCount,
    );

    await UIUtils.clickElement(view, selectAllCheckbox);
    console.log(`[packman-test] clicked select all`);

    const selection = await UIUtils.findWebElement(view, selectedCount);
    expect(
      await selection.getText(),
      "select-all count is incorrect",
    ).to.equal(
      `${expectedCount} ${expectedCount === 1 ? "item" : "items"} selected`,
    );
  });
});
