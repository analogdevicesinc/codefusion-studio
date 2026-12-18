/**
 *
 * Copyright (c) 2025-2026 Analog Devices, Inc.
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

import { By } from "selenium-webdriver";

export async function socButton(socName: string): Promise<By> {
  return By.css(`[data-test="searchable-grouped-selection:option:${socName}"]`);
}

export const modelFileBrowseButton = By.xpath(
  "//vscode-text-field[@data-test='model-file-control-input']//vscode-button[contains(text(),'Browse')]",
);

export const workspaceNameInput = By.css(
  "[data-test='workspace-name-control-input']",
);

export const workspaceNameError = By.css("[data-test='workspace-name-error']");

export const createWorkspaceButton = By.css(
  "[data-test='create-workspace-button']",
);

export const socInput = By.css(
  "[data-test='searchable-grouped-selection-control-input']",
);

/** Match counter inside the SoC search box, which has no data-test, so match its visible text. */
export async function socSearchMatchCount(message: string): Promise<By> {
  return By.xpath(`//span[normalize-space(.)='${message}']`);
}

export const socNoSearchResultsTitle = By.css(
  "[data-test='no-search-results'] h2",
);

/** "Compatible" indicator in the SoC row; it has no data-test, so match its text inside the row. */
export async function socCompatibleIndicator(socName: string): Promise<By> {
  return By.xpath(
    `//*[@data-test='searchable-grouped-selection:option:${socName}']//div[normalize-space(text())='Compatible']`,
  );
}

export async function modelFileInput(modelFileName: string): Promise<By> {
  return By.xpath(`//h3[contains(text(),'${modelFileName}')]`);
}

export const useSelectedModelButton = By.css(
  "[data-test='model-zoo-use-model']",
);

export const modelFileError = By.css("[data-test='model-file-error']");

/** Inline error shown in the SoC section, which has no data-test, so match its visible text. */
export async function inlineErrorMessage(message: string): Promise<By> {
  return By.xpath(`//div[normalize-space(text())='${message}']`);
}
