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
  By,
  VSBrowser,
  WebElement,
  WebView,
  Workbench,
} from "vscode-extension-tester";
import { UIUtils } from "../../../ui-test-utils/ui-utils";
import {
  clearPackageInstallNotifications,
  openPackageManagerFromSidebar,
  resetToWorkbench,
} from "../homePageSection";

export const remotesTab: By = By.css(
  '[data-test="package-manager:view-tabs:remotes"]',
);
export const remotesList: By = By.css('[data-test="remotes:list"]');
export const addRemoteButton: By = By.css('[data-test="remotes:add"]');
export const remoteSidebar: By = By.css('[data-test="remote-sidebar"]');
export const remoteNameInput: By = By.css(
  '[data-test="remote-sidebar:name-control-input"]',
);
export const remoteUrlInput: By = By.css(
  '[data-test="remote-sidebar:url-control-input"]',
);
export const remoteAuthDropdown: By = By.id(
  "remote-sidebar-auth-controlDropdown",
);
export const submitRemoteButton: By = By.css(
  '[data-test="remote-sidebar:submit"]',
);
export const closeRemoteSidebarButton: By = By.css(
  '[data-test="remote-sidebar:close"]',
);
export const remoteNameError: By = By.css(
  '[data-test="remote-sidebar:name-error"]',
);
export const remoteUrlError: By = By.css(
  '[data-test="remote-sidebar:url-error"]',
);
export const confirmRemoveRemoteButton: By = By.css(
  '[data-test="remove-remote-modal:confirm"]',
);

/** Locates a remote's card by its unique name. */
export const remoteCard = (name: string): By =>
  By.css(`[data-test="remote-card:${name}"]`);

/** Locates the URL displayed in a remote's card. */
export const remoteCardUrl = (name: string): By =>
  By.css(`[data-test="remote-card:${name}:url"]`);

/** Locates the authentication label displayed in a remote's card. */
export const remoteCardAuth = (name: string): By =>
  By.css(`[data-test="remote-card:${name}:auth"]`);

/** Locates the native enabled checkbox in a remote's card. */
export const remoteCardToggle = (name: string): By =>
  By.css(`[data-test="remote-card:${name}"] input[type="checkbox"]`);

/** Locates the visible slider rather than its hidden native checkbox. */
export const remoteCardSlider = (name: string): By =>
  By.css(`[data-test="remote-card:${name}:toggle-span"]`);

/** Locates a custom remote's Configure action. */
export const configureRemoteButton = (name: string): By =>
  By.css(`[data-test="remote-card:${name}:configure"]`);

/** Locates a custom remote's delete action. */
export const deleteRemoteButton = (name: string): By =>
  By.css(`[data-test="remote-card:${name}:delete"]`);

/** Opens the Package Manager's Remotes tab and waits for its list. */
export async function openRemotes(): Promise<WebView> {
  const view = await openPackageManagerFromSidebar();
  await UIUtils.waitForElement(view, remotesTab, 120000);
  await UIUtils.clickElement(view, remotesTab);
  await UIUtils.waitForElement(view, remotesList, 120000);
  return view;
}

/** Recreates the webview so assertions read the persisted remote state. */
export async function reopenRemotes(): Promise<WebView> {
  await resetToWorkbench();
  await new Workbench().executeCommand("workbench.action.closeAllEditors");
  return openRemotes();
}

/** Clears workbench overlays and clicks a visible, unlocked remote action. */
export async function clickRemoteAction(
  view: WebView,
  selector: By,
): Promise<void> {
  const button = await UIUtils.waitForElement(view, selector, 120000);
  await VSBrowser.instance.driver.wait(
    async () =>
      (await button.isDisplayed()) &&
      (await button.getAttribute("disabled")) === null,
    120000,
    `Remote action never became ready: ${selector.toString()}`,
  );
  await clearPackageInstallNotifications(view);
  await UIUtils.clickElement(view, selector);
}

/** Finds a remote form's native input inside the toolkit shadow root. */
export async function getRemoteFieldInput(
  view: WebView,
  selector: By,
): Promise<WebElement> {
  const field = await UIUtils.waitForElementToBeVisible(view, selector, 30000);
  const root = await field.getShadowRoot();
  return root.findElement(By.css("input"));
}

/** Replaces a remote form field using its native shadow-root input. */
export async function typeRemoteField(
  view: WebView,
  selector: By,
  value: string,
): Promise<void> {
  const input = await getRemoteFieldInput(view, selector);
  await input.clear();
  await input.sendKeys(value);
}

/** Waits for the sidebar to close after submitting, cancelling or disabling. */
export async function waitForRemoteSidebarClosed(view: WebView): Promise<void> {
  await VSBrowser.instance.driver.wait(
    async () => {
      const sidebar = await UIUtils.findWebElement(view, remoteSidebar);
      const className = await sidebar.getAttribute("class");
      return className !== null && className.includes("minimised");
    },
    120000,
    "Remote sidebar did not close",
  );
}

/** Waits for a toggle to settle, not just its optimistic checked state. */
export async function waitForRemoteState(
  view: WebView,
  name: string,
  enabled: boolean,
): Promise<void> {
  await UIUtils.waitForElement(view, remoteCard(name), 120000);
  await VSBrowser.instance.driver.wait(
    async () => {
      const toggle = await view.findWebElement(remoteCardToggle(name));
      const configure = await view.findWebElement(configureRemoteButton(name));
      const remove = await view.findWebElement(deleteRemoteButton(name));
      return (
        (await toggle.isSelected()) === enabled &&
        (await toggle.getAttribute("aria-label")) ===
          (enabled ? "Disable remote" : "Enable remote") &&
        ((await configure.getAttribute("disabled")) === null) === enabled &&
        (await remove.getAttribute("disabled")) === null
      );
    },
    120000,
    `Remote ${name} did not settle in the ${enabled ? "enabled" : "disabled"} state`,
  );
}

/** Toggles a custom remote through its visible switch and waits for completion. */
export async function setRemoteEnabled(
  view: WebView,
  name: string,
  enabled: boolean,
): Promise<void> {
  await waitForRemoteState(view, name, !enabled);
  await UIUtils.clickElement(view, remoteCardSlider(name));
  await waitForRemoteState(view, name, enabled);
}

/** Adds a no-auth custom remote through the sidebar and waits for it to be ready. */
export async function addRemote(
  view: WebView,
  name: string,
  url: string,
): Promise<void> {
  await clickRemoteAction(view, addRemoteButton);
  await typeRemoteField(view, remoteNameInput, name);
  await typeRemoteField(view, remoteUrlInput, url);
  await clickRemoteAction(view, submitRemoteButton);
  await waitForRemoteSidebarClosed(view);
  await waitForRemoteState(view, name, true);
}

/** Removes only the named test remote through the confirmation dialog. */
export async function removeRemote(view: WebView, name: string): Promise<void> {
  await clickRemoteAction(view, deleteRemoteButton(name));
  await clickRemoteAction(view, confirmRemoveRemoteButton);
  await VSBrowser.instance.driver.wait(
    async () => (await view.findWebElements(remoteCard(name))).length === 0,
    120000,
    `Test remote was not removed: ${name}`,
  );
}
