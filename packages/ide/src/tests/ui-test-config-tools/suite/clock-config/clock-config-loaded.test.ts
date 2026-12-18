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

/**
 * These tests cover the persistence schema of the already configured clock configuration
 */

import { expect } from "chai";
import {
  ModalDialog,
  VSBrowser,
  WebView,
  Workbench,
} from "vscode-extension-tester";

import { UIUtils } from "../../../ui-test-utils/ui-utils";
import {
  accordion,
  backButton,
  clockConfig,
  clockFrequencyEXT_CLKn,
  clockNodeEXT_CLKn,
  clockNodeLPTMR0,
  clockSourceDropdown,
  clockSourceOption,
  muxType,
  option,
  pinInputBox,
  toggle,
} from "../../page-objects/clock-config-section/clock-config-screen";
import { clockTab, peripheralTab, pinTab } from "../../page-objects/main-menu";
import {
  getConfigPathForFile,
  parseJSONFile,
} from "../../config-tools-utility/cfsconfig-utils";
import {
  pinAssignmentToggle,
  signalAccordion,
  signalAssignChevron,
} from "../../page-objects/peripheral-allocation-section/peripheral-allocation-screen";
import { clearAndSearch } from "../../page-objects/pin-config-section/pin-config-screen";

/*
  *
  * Feature: System Planner clock configuration diagram for frequencies used by different peripherals
     *     As a CodeFusion Studio user
     *     I want to allocate clock nodes to different clock sources
     *     So that I can ensure proper clock frequency distribution
     *
  * Background:
     *     Given VS Code is open with the CodeFusion Studio extension loaded
     *     And all editors are closed
     *     And all notifications are dismissed
     *
  * Scenario: User has loaded clock configurations from previously loaded cfsconfig file
     *     Given the existing cfsconfig file with LPTMR0 with external clock configured which further configures Pin Input frequency for external clock is opened
     *     Then dismiss all notifications ,wait for the webview to load
     *     Then switch to frame
     *     And I click on the "clock" navigation tab
     *     Then click on the MUX accordion and select the LPM node
     *     And verify that the value in the dropdown is "SYS_CLK_DIV_2"
     *     And I verify the value in DMA toggle selected
     *     Then verify the value of clock frequency PinInput entered as 1000 for P3.5, navigating back

  * Scenario: User modifies existing clock configurations in the loaded file, saves them, and verifies correctness
     *     And I click on MUX accordion to select node values for LPM MUX from "SYS_CLK_DIV_2" to "SYS_CLK_DIV_2_ISO",verify the new value
     *     Then I click on back button
     *     Then I click on DMA node from peripheral, switching the toggle ON , verifying new value
     *     And click on back button
     *     Then change the Pin Input Value of P3.5 Pin as "2222", verify it
     *     And close the file, save the changes
     *     Then Verify the persistence schema of the config file after changes being saved
     *     Then Assert the names of the clockNodes with their values of the clockNodes
     *
 *
 */

describe("System Planner clock configuration for already loaded pins", () => {
  // === Given the existing cfsconfig file with LPTMR0 with external clock configured which further configures Pin Input frequency for external clock is opened===
  const configFile = "max32690-wlp.cfsconfig";
  const configPath = getConfigPathForFile(configFile);

  // ===Test Setup===
  let workbench: Workbench;
  let browser: VSBrowser;
  let view: WebView;

  before(async () => {
    ({ browser, workbench } = await UIUtils.setupTestSuite({ sleepMs: 3000 }));
  });

  after(async () => {
    // Teardown - reset cfsconfig file
    await UIUtils.teardownTestSuite(view, configPath);
  });

  it("Should display the clock screen correctly for a pre-configured file @regression", async () => {
    await browser.openResources(configPath);
    workbench = new Workbench();
    view = new WebView();
    await view.wait(4000);

    // === Then dismiss all notifications ,wait for the webview to load===
    await UIUtils.dismissAllNotifications(workbench, browser);

    // ===Then switch to frame===
    console.log("Switched to the WebView frame");
    await view.switchToFrame(5000);
    expect(
      await (await UIUtils.waitForElement(view, clockTab)).isDisplayed(),
      "Clock tab should be visible after loading the WebView",
    ).to.be.true;

    // ===And I click on the "clock" navigation tab===
    await UIUtils.clickElement(view, clockTab, 5000, 5);
    // === Then click on the MUX accordion and select the LPM node===
    await UIUtils.clickElement(view, accordion("MUX"));
    await UIUtils.clickElement(view, muxType("LPM"));

    // === And I verify the value in the dropdown is "SYS_CLK_DIV_2"===
    const LPMNodeValue = await UIUtils.clickElement(view, muxType("MUX-LPM"));
    const LPMNodeValueAttr = await LPMNodeValue.getAttribute("current-value");
    expect(
      LPMNodeValueAttr,
      "The clock source value should be matched",
    ).to.equal("SYS_CLK_DIV_2");

    await UIUtils.clickElement(view, backButton);

    // ===And I verify the value in DMA toggle selected====
    await UIUtils.clickElement(view, accordion("PERIPHERAL"));
    await UIUtils.clickElement(view, "DMA");
    const DMAPeripheralValue = await UIUtils.findWebElement(
      view,
      toggle("DMA"),
    );
    const DMAPeripheralValueAttr =
      await DMAPeripheralValue.getAttribute("data-checked");
    expect(DMAPeripheralValueAttr, "The toggle for DMA should be ON").to.equal(
      "true",
    );
    await UIUtils.clickElement(view, backButton);

    // ===Then verify the value of clock frequency PinInput entered as 1000 for P3.5, further navigating back====
    await UIUtils.clickElement(view, accordion("PIN INPUT"));
    await UIUtils.clickElement(view, "P3.5");
    await UIUtils.waitForElementToBeVisible(view, pinInputBox);
    const pinInputElement = await UIUtils.findWebElement(view, pinInputBox);
    const pinInputCurrentValue =
      await pinInputElement.getAttribute("current-value");
    expect(
      pinInputCurrentValue,
      "The pin value for P3.5 should be matched",
    ).to.include("1000");
    await UIUtils.clickElement(view, backButton);
  });

  it("2.Should update and save clock configurations correctly @regression", async () => {
    // ===Then I click on MUX accordion to select node values for LPM MUX from "SYS_CLK_DIV_2" to "SYS_CLK_DIV_2_ISO",verify the new value===
    await UIUtils.clickElement(view, accordion("MUX"));
    await UIUtils.clickElement(view, muxType("LPM"));
    await UIUtils.clickElement(view, muxType("MUX-LPM"));
    const MUXNodeValue = await UIUtils.clickElement(
      view,
      option("SYS_CLK_DIV_2_ISO"),
    );
    const MUXNodeValueAttr = await MUXNodeValue.getAttribute("value");
    expect(MUXNodeValueAttr, "The MUX node value should be matched").to.include(
      "SYS_CLK_DIV_2_ISO",
    );

    // ===And I click on the back button===
    await UIUtils.clickElement(view, backButton);

    // ===Then I click on DMA node from peripheral, switching the toggle ON , verifying new value===
    await UIUtils.clickElement(view, accordion("PERIPHERAL"));
    await UIUtils.clickElement(view, "DMA");
    const checkedCanValue = await UIUtils.clickElement(view, toggle("DMA"));
    const checkedCanValueAttr =
      await checkedCanValue.getAttribute("data-checked");
    expect(checkedCanValueAttr, "The toggle for DMA should be OFF").to.equal(
      "false",
    );

    // ===And I click on the back button===
    await UIUtils.clickElement(view, backButton);

    // ===Then change the Pin Input Value of P3.5 Pin as "2222", verify it===
    await UIUtils.clickElement(view, accordion("PIN INPUT"));
    await UIUtils.clickElement(view, "P3.5");
    const pinValueToBeFilled = await UIUtils.sendKeysToElements(
      view,
      pinInputBox,
      "2222",
    );
    const pinCurrentValue = await pinValueToBeFilled.getAttribute("value");
    expect(
      pinCurrentValue,
      "The pin value for P3.5 should be matched after change",
    ).to.include("2222");

    // ===And close the file, save the changes===
    await view.switchBack();
    await workbench.executeCommand("view: close all editors");
    const dialog = new ModalDialog();
    await dialog.pushButton("Save");
    console.log("Saved the configuration file");
    await UIUtils.sleep(200);

    // ===Then Verify the persistence schema of the config file after changes being saved===
    const config = await parseJSONFile(configPath);

    // ===Then Assert the names of the clockNodes with their values of the clockNodes===
    const clockNodeNamesAndValues = config.ClockNodes.map((node: any) => ({
      name: node.Name,
      value: node.Value,
    }));
    console.log("Include the values and data");
    expect(
      clockNodeNamesAndValues,
      "The MUX name and value are matched",
    ).to.deep.include({
      name: "LPM Mux",
      value: "SYS_CLK_DIV_2_ISO",
    });
    expect(
      clockNodeNamesAndValues,
      "The Pin Input values are matched with Pin name",
    ).to.deep.include({
      name: "P3.5",
      value: "2222",
    });
    expect(
      clockNodeNamesAndValues.filter((node: any) => node.name === "DMA"),
      "DMA peripheral is not present in config",
    ).to.be.empty;
  }).timeout(120000);
});

/*
 *
 * Feature: System Planner clock configuration persistence for external clock sources
 *     As a CodeFusion Studio user
 *     I want the EXT_CLKn clock node state to be saved correctly in the cfsconfig file
 *     So that clock sources chosen for LPTMR0 are restored on reload
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And all editors are closed
 *     And all notifications are dismissed
 *     And the "max32670-tqfn.cfsconfig" file is opened
 *     And the webview has loaded and the test has switched to its frame
 */

describe("System Planner clock configuration persistence", () => {
  // === Given the existing cfsconfig file with LPTMR0 with external clock configured which further configures Pin Input frequency for external clock is opened===
  const configFile = "max32670-tqfn.cfsconfig";
  const configPath = getConfigPathForFile(configFile);

  // ===Test Setup===
  let workbench: Workbench;
  let browser: VSBrowser;
  let view: WebView;
  browser = VSBrowser.instance;

  before(async () => {
    browser = VSBrowser.instance;
    await new Workbench().executeCommand("workbench.action.closeAllEditors");
    await UIUtils.sleep(3000);
  });

  after(async () => {
    // Teardown - reset cfsconfig file
    await UIUtils.restoreFixtureFileFromGit(configPath);
  });

  /* Scenario: User selects EXT_CLK2 as the LPTMR0 clock source and the EXT_CLKn node is persisted as enabled
   *     Given the "Peripheral" tab is visible
   *     When I click on the "Peripheral" tab
   *     And I expand the "LPTMR0" signal assignment
   *     And I switch on the "IA" and "OA" signals for "LPTMR0"
   *     And I click on the "Pin" tab
   *     And I expand the "MISC" signal accordion
   *     And I switch on the "EXT_CLK2" signal
   *     And I click on the "Clock Config" tab
   *     And I click on the LPTMR0 node in the clock diagram
   *     And I switch on the "ENABLE" toggle for "LPTMR0"
   *     And I select "EXT_CLK2" in the clock source MUX dropdown
   *     And I click on the EXT_CLKn node in the clock diagram
   *     And I enter the frequency "1" for the EXT_CLKn input
   *     And I close all editors and click "Save"
   *     Then the saved config contains a ClockNodes entry named "EXT_CLKn" with control "P0_12_FREQ_EXT2"
   *     And that entry has Enabled set to true
   */

  it("Verify the clock configuration persistence @regression", async () => {
    await browser.openResources(configPath);
    workbench = new Workbench();
    view = new WebView();
    await view.wait(4000);

    // === Then dismiss all notifications ,wait for the webview to load===
    await UIUtils.dismissAllNotifications(workbench, browser);

    // ===Then switch to frame===
    console.log("Switched to the WebView frame");
    await view.switchToFrame(5000);
    expect(
      await (await UIUtils.waitForElement(view, peripheralTab)).isDisplayed(),
      "Peripheral tab should be visible after loading the WebView",
    ).to.be.true;

    // ===And I click on the "clock" navigation tab===
    await UIUtils.clickElement(view, peripheralTab);
    await UIUtils.clickElement(view, await signalAssignChevron("LPTMR0"));
    await UIUtils.clickElement(
      view,
      await pinAssignmentToggle("LPTMR0", "IA"),
      5000,
    );
    await UIUtils.clickElement(
      view,
      await pinAssignmentToggle("LPTMR0", "OA"),
      5000,
    );

    // Move to the Pin config tab
    await UIUtils.clickElement(view, pinTab);
    await UIUtils.clickElement(view, await signalAccordion("MISC"));
    await UIUtils.clickElement(
      view,
      await pinAssignmentToggle("MISC", "EXT_CLK2"),
    );

    // Move to clock config tab
    await UIUtils.clickElement(view, clockConfig);
    await UIUtils.clickElement(view, clockNodeLPTMR0);
    await UIUtils.clickElement(
      view,
      await pinAssignmentToggle("ENABLE", "LPTMR0"),
    );

    await UIUtils.selectOptionFromDropdown(
      view,
      clockSourceDropdown,
      await clockSourceOption("EXT_CLK2"),
    );

    await UIUtils.clickElement(view, clockNodeEXT_CLKn);
    const clockFreqInput = await UIUtils.findWebElement(
      view,
      clockFrequencyEXT_CLKn,
    );
    await clearAndSearch(clockFreqInput, "1");

    // === AND: I save the configuration file ===
    await view.switchBack();
    await workbench.executeCommand("view: close all editors");
    const dialog = new ModalDialog();
    await dialog.pushButton("Save");

    console.log("Saved the configuration file");

    await UIUtils.sleep(300);
    const config = await parseJSONFile(configPath);

    const extClknNode = config.ClockNodes.find(
      (node: any) =>
        node.Name === "EXT_CLKn" && node.Control === "P0_12_FREQ_EXT2",
    );

    expect(
      extClknNode,
      "EXT_CLKn P0_12_FREQ_EXT2 entry should exist in ClockNodes",
    ).to.exist;

    expect(
      extClknNode.Enabled,
      "EXT_CLKn P0_12_FREQ_EXT2 should be disabled after switching LPTMR0 MUX away from EXT_CLK2",
    ).to.equal(true);
  });

  /* Scenario: User changes the LPTMR0 clock source away from EXT_CLK2 and the EXT_CLKn node is persisted as disabled
   *     Given the config file saved in the previous scenario is reopened
   *     And the "Pin" tab is visible
   *     When I click on the "Pin" tab
   *     And I expand the "MISC" signal accordion
   *     And I toggle the "EXT_CLK2" signal
   *     And I click on the "Clock Config" tab
   *     And I click on the LPTMR0 node in the clock diagram
   *     And I select "INRO" in the clock source MUX dropdown
   *     And I close all editors and click "Save"
   *     Then the saved config contains a ClockNodes entry named "EXT_CLKn" with control "P0_12_FREQ_EXT2"
   *     And that entry has Enabled set to false
   *
   */

  it("Verify the persistence afer clearing the clock nodes @regression", async () => {
    await browser.openResources(configPath);
    workbench = new Workbench();
    view = new WebView();
    await view.wait(4000);

    // === Then dismiss all notifications ,wait for the webview to load===
    await UIUtils.dismissAllNotifications(workbench, browser);

    // ===Then switch to frame===
    console.log("Switched to the WebView frame");
    await view.switchToFrame(5000);
    expect(
      await (await UIUtils.waitForElement(view, pinTab)).isDisplayed(),
      "Pin tab should be visible after loading the WebView",
    ).to.be.true;
    await UIUtils.clickElement(view, pinTab);
    await UIUtils.clickElement(view, await signalAccordion("MISC"));
    await UIUtils.clickElement(
      view,
      await pinAssignmentToggle("MISC", "EXT_CLK2"),
    );

    await UIUtils.clickElement(view, clockConfig);
    await UIUtils.clickElement(view, clockNodeLPTMR0);
    await UIUtils.selectOptionFromDropdown(
      view,
      clockSourceDropdown,
      await clockSourceOption("INRO"),
    );

    // === AND: I save the configuration file ===
    await view.switchBack();
    await workbench.executeCommand("view: close all editors");
    const dialog = new ModalDialog();
    await dialog.pushButton("Save");

    console.log("Saved the configuration file");

    await UIUtils.sleep(300);

    const config = await parseJSONFile(configPath);
    const extClknNode = config.ClockNodes.find(
      (node: any) =>
        node.Name === "EXT_CLKn" && node.Control === "P0_12_FREQ_EXT2",
    );

    expect(
      extClknNode,
      "EXT_CLKn P0_12_FREQ_EXT2 entry should exist in ClockNodes",
    ).to.exist;

    expect(
      extClknNode.Enabled,
      "EXT_CLKn P0_12_FREQ_EXT2 should be disabled after clearing the clock nodes",
    ).to.equal(false);
  });
});
