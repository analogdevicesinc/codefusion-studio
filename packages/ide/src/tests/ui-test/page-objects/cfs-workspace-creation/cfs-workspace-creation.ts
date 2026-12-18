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

export const cfsHomePageTab = By.xpath(
  "//span[@class='monaco-highlighted-label' and contains(text(), 'CFS Home Page')]",
);

export async function socButton(socName: string): Promise<By> {
  return By.css(`[data-test="soc-selection:option:${socName}"]`);
}
export const manualConfigure = By.xpath(
  "//*[@data-test='workspaceOptions:card:manualConfig']",
);

export async function selectCoreProject(coreId: string): Promise<By> {
  return By.xpath(
    `//div[starts-with(@data-test,'coresSelection:card:corepart') and .//h3[normalize-space()='${coreId}']]`,
  );
}

export async function selectPlugin(pluginId: string): Promise<By> {
  return By.css(
    `[data-test='coreConfig:card:com.analog.project.${pluginId}.mock.plugin']`,
  );
}

export async function pluginBoardName(pluginId: string): Promise<By> {
  return By.css(
    `[data-test="core-config:dynamic-form:control-${pluginId}BoardName-control-input"]`,
  );
}

export const workspaceNameInput = By.css(
  `[data-test="confirmation-screen:workspace-name:text-field-control-input"]`,
);

export const useDefaultLocationCheckbox = By.css(
  `[data-test="confirmation-screen:workspace-path:default-location-checkbox"]`,
);

export const defaultLocationInput = By.css(
  `[data-test="confirmation-screen:workspace-path:text-field-control-input"]`,
);
