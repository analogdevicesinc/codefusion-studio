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

import {
  ActivityBar,
  By,
  EditorGroup,
  EditorView,
  NotificationType,
  until,
  VSBrowser,
  WebElement,
  WebView,
  Workbench,
} from "vscode-extension-tester";
import { UIUtils } from "../../ui-test-utils/ui-utils";

/** Name of the CFS view container in the activity bar */
export const CFS_VIEW_CONTAINER = "CodeFusion Studio";

/** Sidebar section (in the CFS view container) containing "Manage Packages" */
export const HOME_SECTION_NAME = "Home";

/** Text of the Home section item that opens the Package Manager */
export const MANAGE_PACKAGES_ITEM_TEXT = "Manage Packages";

/**
 * The "Manage Packages" tree row in the workbench sidebar. Matches the exact
 * `monaco-list-row` class token, since a plain `contains(@class, ...)` would
 * also match the `monaco-list-rows` wrapper that holds every row.
 */
export const managePackagesItem: By = By.xpath(
  `//*[@id='workbench.parts.sidebar']//div[contains(concat(' ', normalize-space(@class), ' '), ' monaco-list-row ')][contains(., '${MANAGE_PACKAGES_ITEM_TEXT}')]`,
);

/** Heading shown on the Package Manager page once it has loaded */
export const manageYourPackagesTitle: By = By.xpath(
  "//span[contains(text(),'Manage your Packages')]",
);

/** Any webview iframe on the page, used only for diagnostic logging */
export const webviewIframe: By = By.css("iframe.webview");

/** Catalog search result text for a given package name */
export const packageSearchResultText = (name: string): By =>
  By.xpath(`//*[contains(text(),'${name}')]`);

/** Search box filtering the package list by name, SoC, or description */
export const searchInput: By = By.xpath(
  "//input[@placeholder='Search by name, SoC or description']",
);

/** First package checkbox on the (search-filtered) list page */
export const packageCheckbox: By = By.xpath("//vscode-checkbox");

/** A given package card's own checkbox, by name (avoids matching "Select All"). */
export const packageCardCheckbox = (name: string): By =>
  By.css(`[data-test="package-checkbox-${name}"]`);

/**
 * A given package card's "This version is already installed..." inline
 * error, shown when its dropdown's selected version matches the one
 * already installed. The Continue button disables while this is shown.
 */
export const versionAlreadyInstalledError = (name: string): By =>
  By.css(`[data-test="version-already-installed-${name}"]`);

/**
 * "Continue" button, matched generically (data-test isn't forwarded onto
 * the rendered vscode-button custom element, same as vscode-checkbox).
 */
export const continueButton: By = By.xpath(
  "//vscode-button[contains(text(),'Continue')]",
);

/** The catalog list's Continue button, excluding other install-flow steps. */
export const listContinueButton: By = By.css(
  'vscode-button[data-test="list-action-bar-primary"]',
);

/** Continue button belonging only to Review Summary. */
export const reviewContinueButton: By = By.css(
  'vscode-button[data-test="review-action-bar-primary"]',
);

/** Continues from the catalog through Review Summary once it is ready. */
export async function continueThroughPackageReview(
  view: WebView,
): Promise<void> {
  await UIUtils.clickElement(view, listContinueButton);
  const next = await UIUtils.waitForElement(view, reviewContinueButton, 60000);
  await VSBrowser.instance.driver.wait(
    async () =>
      (await next.isDisplayed()) &&
      (await next.getAttribute("disabled")) === null,
    60000,
    "Review Summary Continue button never became ready",
  );
  await next.click();
}

/** Clears notification history before an install and restores the webview. */
export async function clearPackageInstallNotifications(
  view: WebView,
): Promise<void> {
  await view.switchBack();
  try {
    const center = await new Workbench().openNotificationsCenter();
    if ((await center.getNotifications(NotificationType.Any)).length > 0) {
      await center.clearAllNotifications();
    } else {
      await center.close();
    }
  } finally {
    await view.switchToFrame();
  }
}

/** Returns from Review Summary to the package catalog without installing. */
export const reviewBackButton: By = By.css(
  'vscode-button[data-test="review-action-bar-secondary"]',
);

/** Heading shown once an install has started */
export const installingPackagesHeading: By = By.xpath(
  "//span[normalize-space(.)='Installing Packages']",
);

/** License page's install-confirmation button */
export const acceptLicenseButton: By = By.xpath(
  "//vscode-button[contains(text(),'Accept License(s) and Install')]",
);

/** Per-package row (label, name, version, status) on the install progress page */
export const installRow = (name: string): By =>
  By.css(`[data-test="install-row-${name}"]`);

/** Per-package install status cell on the install progress page */
export const installStatus = (name: string): By =>
  By.css(`[data-test="install-status-${name}"]`);

/**
 * Install page's "Finish" button. Enables once the bulk install reaches a
 * terminal state (done or error) - it does NOT by itself mean the install
 * succeeded, since it enables on failure too; check the row status as well.
 */
export const finishButton: By = By.css(
  'vscode-button[data-test="install-action-bar-primary"]',
);

/**
 * CSS selector (for `executeScript`, not a Selenium `By`) for a package
 * card's version dropdown. data-test isn't forwarded onto vscode-dropdown
 * /vscode-option, so this scopes to the package card - a plain div, where
 * data-test IS forwarded.
 */
export const packageCardDropdownSelector = (name: string): string =>
  `[data-test="package-card-${name}"] vscode-dropdown`;

/** CSS selector (for `executeScript`) for a package card's version options */
export const packageCardOptionsSelector = (name: string): string =>
  `[data-test="package-card-${name}"] vscode-option`;

/**
 * CSS selector (for `executeScript`) for a package card's expand/collapse
 * chevron button. Like the dropdown, this scopes to the package card (a
 * plain div, where data-test IS forwarded) since data-test isn't forwarded
 * onto the rendered vscode-button itself.
 */
export const packageCardExpandSelector = (name: string): string =>
  `[data-test="package-card-${name}"] vscode-button`;

/** Expanded package card's description detail value */
export const detailDescription: By = By.css('[data-test="detail-description"]');

/** Expanded package card's Supported SoCs detail value */
export const detailSocs: By = By.css('[data-test="detail-socs"]');

/** "N available" count shown next to the search box */
export const availableCount: By = By.css('[data-test="available-count"]');

/**
 * The catalog's "Required" filter chip. Matched by its text (rather than
 * data-test, which isn't forwarded onto the rendered vscode-button) since
 * it's the only vscode-button on the page whose label is "Required".
 */
export const requiredOnlyChip: By = By.xpath(
  "//vscode-button[contains(., 'Required')]",
);

/** "{start}-{end} of {total}" pagination range text below the package list */
export const paginationRange: By = By.css('[data-test="pagination-range"]');

/** Every rendered package card on the current page */
export const packageCardElements: By = By.css('[data-test^="package-card-"]');

/**
 * CSS selector (for `executeScript`) for the "Items per page" dropdown.
 * Unlike the per-package version dropdown, this one has a stable `id`
 * (`itemsPerPage-controlDropdown`) rather than a per-name data-test - `id`
 * IS forwarded onto the rendered vscode-dropdown, unlike data-test.
 */
export const ITEMS_PER_PAGE_DROPDOWN_SELECTOR = "#itemsPerPage-controlDropdown";

/** CSS selector (for `executeScript`) for the "Items per page" dropdown's options */
export const ITEMS_PER_PAGE_OPTIONS_SELECTOR =
  "#itemsPerPage-controlDropdown vscode-option";

/** "N item(s) selected" text, only rendered once at least one package is selected */
export const selectedCount: By = By.css('[data-test="selected-count"]');

/**
 * The list page's "Select All" checkbox. Scoped by its label's text (rather
 * than data-test, which isn't forwarded onto vscode-checkbox) so it's found
 * regardless of where it sits in DOM order relative to package cards.
 */
export const selectAllCheckbox: By = By.css("[data-test='select-all']");

/**
 * The catalog's "Status" filter dropdown's toggle button. This is a plain
 * SearchableMultiSelect (real `<button>`, not a vscode-dropdown web
 * component), so data-test forwards normally here.
 */
export const statusFilterButton: By = By.css(
  '[data-test="status-filter"] button',
);

/** The catalog's "Type" filter dropdown's toggle button (same component as {@link statusFilterButton}). */
export const typeFilterButton: By = By.css('[data-test="type-filter"] button');

/**
 * A single checkbox option within whichever SearchableMultiSelect dropdown
 * is currently open (e.g. Status's "installed", Type's "plugin").
 */
export const statusFilterOption = (value: string): By =>
  By.css(`[data-test="multiselect-option-${value}"]`);

/** A given package card's "{version} Installed" status badge, if shown. */
export const packageCardInstalledBadge = (name: string): By =>
  By.xpath(
    `//*[@data-test="package-card-${name}"]//*[contains(text(),'Installed')]`,
  );

/**
 * A field's value on the Review Summary page's package card (Description,
 * Type, CFS Compatibility, License, Cached Versions, Supported SOCs).
 * PackageReviewCard.tsx renders no data-test for these rows, so this is
 * located by the row's exact label text instead.
 */
export const reviewCardFieldValue = (label: string): By =>
  By.xpath(
    `//div[normalize-space(text())='${label}']/following-sibling::div[1]`,
  );

/** Opens a package's license preview from its Review Summary card. */
export const viewLicenseButton: By = By.xpath(
  "//button[contains(., 'View License')]",
);

/** License identifier shown in the preview header. */
export const licenseName: By = By.css('[data-test="license-name"]');

/** Loaded license text, rendered after the loading indicator disappears. */
export const licenseContent: By = By.css('[data-test="license-content"]');

/**
 * Selects a license preview across all editor groups and enters its webview.
 *
 * Uses the matching EditorGroup's own `openEditor()` (rather than a bare
 * `new WebView()`) since that scopes the resulting WebView to the group
 * actually containing the tab - the license preview opens beside the
 * Package Manager's own tab, and a bare `new WebView()`'s rect-based
 * iframe matching can otherwise latch onto the wrong (still-open) one.
 */
export async function switchToLicensePreview(
  packageName: string,
  licenseId: string,
): Promise<WebView> {
  await resetToWorkbench();
  const editorView = new EditorView();

  let matchedGroup: EditorGroup | undefined;
  let matchedTitle: string | undefined;
  await VSBrowser.instance.driver.wait(
    async () => {
      for (const candidate of await editorView.getEditorGroups()) {
        for (const title of await candidate.getOpenEditorTitles()) {
          if (title.startsWith(`License: ${licenseId} - ${packageName} `)) {
            matchedGroup = candidate;
            matchedTitle = title;
            return true;
          }
        }
      }
      return false;
    },
    30000,
    `License preview tab for ${packageName} (${licenseId}) never opened`,
  );
  if (!matchedGroup || !matchedTitle) {
    throw new Error(`License preview tab for ${packageName} was not found`);
  }

  const view = (await matchedGroup.openEditor(matchedTitle)) as WebView;
  await view.switchToFrame(15000);
  await UIUtils.waitForElement(view, licenseContent, 15000);
  return view;
}

/**
 * Resets the driver to the top-level workbench content, recovering from a
 * stuck iframe context left over by a prior webview interaction or failure.
 */
export async function resetToWorkbench(): Promise<void> {
  const browser = VSBrowser.instance;
  await browser.driver.switchTo().defaultContent();
  await browser.waitForWorkbench();
  // The command palette input isn't immediately interactable right after
  // switching out of this webview; give the workbench a moment to settle.
  await UIUtils.sleep(1000);
}

/**
 * Opens the Package Manager by clicking "Manage Packages" in the CFS
 * sidebar's Home section (not the command palette), and switches into its
 * webview frame.
 */
export async function openPackageManagerFromSidebar(): Promise<WebView> {
  // A prior suite's teardown (closing this same webview/sidebar) may still
  // be mid-transition when the next suite's `before` hook calls this right
  // away - give it a moment to settle before interacting with the sidebar.
  await UIUtils.sleep(1500);

  console.log("[packman-test] clicking CFS activity bar icon");
  const activityBar = new ActivityBar();
  const cfsViewControl = await activityBar.getViewControl(CFS_VIEW_CONTAINER);
  if (!cfsViewControl) {
    throw new Error("CFS icon not found in activity bar");
  }

  await cfsViewControl.openView();
  await UIUtils.sleep(2000);

  const section = await new Workbench()
    .getSideBar()
    .getContent()
    .getSection(HOME_SECTION_NAME);
  await section.expand();

  // Wait for the row itself instead of using section.getVisibleItems(): that
  // first sends a Home key to the tree, which fails if the tree can't take
  // keyboard input yet (it is still rendering right after VS Code starts).
  console.log("[packman-test] looking for 'Manage Packages' in Home section");
  const driver = VSBrowser.instance.driver;
  const managePackagesRow = await driver.wait(
    until.elementLocated(managePackagesItem),
    30000,
    "'Manage Packages' item not found in Home section",
  );
  await driver.wait(until.elementIsVisible(managePackagesRow), 30000);
  await managePackagesRow.click();
  console.log("[packman-test] clicked 'Manage Packages', waiting for webview");

  await UIUtils.sleep(2000);

  const iframeCount = await VSBrowser.instance.driver
    .findElements(webviewIframe)
    .then((els) => els.length);
  console.log(`[packman-test] webview iframe count on page: ${iframeCount}`);

  const view = new WebView();
  await view.wait();
  console.log("[packman-test] WebView().wait() resolved, switching to frame");
  await view.switchToFrame(5000);
  console.log("[packman-test] switched into webview frame");

  return view;
}

/**
 * Opens the Package Manager and waits for `selector` to appear. A single
 * open attempt with a generous timeout - the suite-level `this.retries(3)`
 * already re-runs the whole test (including a fresh open) if this fails, so
 * retrying open attempts here on top of that just reopens the panel
 * repeatedly without adding value.
 */
export async function openPackageManagerAndWaitFor(
  selector: By,
  timeout = 120000,
): Promise<WebElement> {
  const view = await openPackageManagerFromSidebar();
  console.log(
    `[packman-test] waiting up to ${timeout}ms for selector: ${selector.toString()}`,
  );
  try {
    const element = await UIUtils.waitForElement(view, selector, timeout);
    console.log("[packman-test] selector found");
    return element;
  } catch (error) {
    const html = (await VSBrowser.instance.driver.executeScript(
      "return document.documentElement.outerHTML",
    )) as string;
    console.log(
      `[packman-test] selector NOT found, current webview DOM (first 3000 chars):\n${html.slice(0, 3000)}`,
    );
    throw error;
  }
}

/**
 * Opens the Package Manager and waits for the seeded catalog to finish
 * loading, confirmed via "cfs_base_plugins" appearing in the list. Each
 * test calls this itself (rather than sharing one `view` across a suite)
 * so it stays fully self-contained.
 */
export async function openCatalog(timeout = 240000): Promise<WebView> {
  // Reuse the WebView created at workbench level: a `new WebView()` built
  // while already inside the iframe can't resolve `.monaco-workbench`, which
  // breaks any later switchBack()/switchToFrame() round trip on it.
  const view = await openPackageManagerFromSidebar();
  await UIUtils.waitForElement(view, manageYourPackagesTitle, 120000);
  await UIUtils.waitForElement(
    view,
    packageSearchResultText("cfs_base_plugins"),
    timeout,
  );
  return view;
}

/** Sets the catalog search box to `query` (empty string clears it). */
export async function setSearchQuery(
  view: WebView,
  query: string,
): Promise<void> {
  const input = await UIUtils.findWebElement(view, searchInput);
  await input.clear();
  if (query) {
    await input.sendKeys(query);
  }
  await UIUtils.sleep(500);
}

/**
 * Opens the catalog filtered down to just "cfs_base_plugins", so its
 * checkbox and version dropdown are unambiguous to locate.
 */
export async function openCfsBasePluginsOnly(
  timeout = 240000,
): Promise<WebView> {
  const view = await openCatalog(timeout);
  await setSearchQuery(view, "cfs_base_plugins");
  return view;
}

/** Parses the "{start}-{end} of {total}" pagination range's total. */
export async function getPaginationTotal(view: WebView): Promise<number> {
  const rangeElement = await UIUtils.findWebElement(view, paginationRange);
  const rangeText = await rangeElement.getText();
  const total = Number(rangeText.match(/of\s+(\d+)/)?.[1]);
  console.log(`[packman-test] pagination range text: ${rangeText}`);
  return total;
}

/**
 * Opens a package's version dropdown and selects the first option whose
 * label does ("installed") or doesn't ("non-installed") read "Installed".
 */
export async function selectPackageVersion(
  name: string,
  which: "installed" | "non-installed",
): Promise<void> {
  await VSBrowser.instance.driver.executeScript(
    `document.querySelector('${packageCardDropdownSelector(name)}')?.click();`,
  );
  await UIUtils.sleep(500);
  const wantsInstalled = which === "installed";
  const selected = await VSBrowser.instance.driver.executeScript(
    `
    const options = [...document.querySelectorAll('${packageCardOptionsSelector(name)}')];
    const option = options.find(o => o.textContent.includes('Installed') === ${wantsInstalled});
    if (!option) return false;
    option.click();
    return true;
    `,
  );
  if (selected !== true) {
    throw new Error(
      `Could not find a ${which} version option for package "${name}"`,
    );
  }
  await UIUtils.sleep(500);
}

/**
 * Registers the before/afterEach hooks shared by every Package Manager
 * suite: resets to the workbench and closes all editors, but skips cleanup
 * after a failing test so its CI screenshot shows the actual broken state.
 */
export function registerPackageManagerHooks(logTag: string): void {
  before(async function () {
    this.timeout(60000);
    await resetToWorkbench();
    // Closes via the VS Code command rather than EditorView().closeAllEditors(),
    // which clicks each tab's .codicon-close and is brittle across VS Code UI changes.
    await new Workbench().executeCommand("workbench.action.closeAllEditors");
  });

  afterEach(async function () {
    // Leave the panel open on failure so the CI failure screenshot shows the
    // actual broken state instead of the cleaned-up workbench.
    if (this.currentTest?.state === "failed") {
      console.log(
        `${logTag} test failed - skipping cleanup so the failure screenshot shows the real state`,
      );
      return;
    }
    await resetToWorkbench();
    await new Workbench().executeCommand("workbench.action.closeAllEditors");
  });
}
