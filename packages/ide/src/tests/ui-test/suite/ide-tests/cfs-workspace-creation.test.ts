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
import {
  ActivityBar,
  By,
  DefaultTreeSection,
  EditorView,
  TreeItem,
  InputBox,
  VSBrowser,
  WebView,
  Workbench,
} from "vscode-extension-tester";
import * as os from "os";
import * as fs from "fs";
import * as path from "path";
import { existsSync } from "node:fs";

import { UIUtils } from "../../../ui-test-utils/ui-utils";
import { findVsix } from "../../../ui-test-utils/vsix-utils";
import {
  browseExamplesLink,
  newWorkspaceLink,
  openWorkspaceLink,
} from "../../page-objects/cfs-home-section/cfs-home-screen";
import { Locatorspaths } from "../../../ui-test-workspace-creation/pageElements/pageobjects";
import {
  manualConfigure,
  pluginBoardName,
  selectCoreProject,
  selectPlugin,
  socButton,
  workspaceNameInput,
  useDefaultLocationCheckbox,
  defaultLocationInput,
  cfsHomePageTab,
} from "../../page-objects/cfs-workspace-creation/cfs-workspace-creation";

/** Name of the CFS view container in the activity bar */
const CFS_VIEW_CONTAINER = "CodeFusion Studio";

/** Name of the existing CFS workspace that is opened (created by the workspace creation test) */
const WORKSPACE_NAME = "TEST690-wrkspace-creation";

/** Name of the workspace created from the sidebar "New Workspace" item */
const SIDEBAR_WORKSPACE_NAME = "TEST690-workspace-creation-test";

/** Default location the wizard creates workspaces in (~/cfs/<VSIX version>); set in before() */
let workspaceLocation: string;

/** Location of the existing CFS workspace; set in before() */
let workspaceDir: string;

/** Deletes only the named test workspace; the wizard refuses to create over an existing folder. */
function removeTestWorkspace(name: string): void {
  fs.rmSync(path.join(workspaceLocation, name), {
    recursive: true,
    force: true,
  });
}

/** The generator writes .cfs/.cfsworkspace after the workspace folder appears, so poll until it parses. */
async function waitForCfsWorkspace(
  workspacePath: string,
): Promise<Record<string, any>> {
  const file = path.join(workspacePath, ".cfs", ".cfsworkspace");

  // driver.wait resolves with the first truthy value the condition returns
  return VSBrowser.instance.driver.wait(
    () => {
      try {
        return JSON.parse(fs.readFileSync(file, "utf-8"));
      } catch {
        return false;
      }
    },
    15000,
    `${file} was not generated as valid JSON`,
  );
}

/** Config file the wizard writes into the workspace's .cfs folder */
const CONFIG_FILE_NAME = `${WORKSPACE_NAME}.cfsconfig`;

/** Workspace descriptor file in the workspace's .cfs folder */
const CFS_WORKSPACE_FILE_NAME = ".cfsworkspace";

const EXAMPLE_NAME = "Hello_World";

/** Label of the quick pick option that opens a folder dialog instead of a path */
const BROWSE_OPTION_LABEL = "Browse...";

/** Example selected in the Browse MSDK Examples dialog, relative to the runner cwd (packages/ide) */
const EXAMPLE_SOURCE_DIR = path.resolve(
  "src",
  "tests",
  "ui-test",
  "data",
  EXAMPLE_NAME,
);

/** Finds a row in a sidebar section, collapsing the other sections so the tree is tall enough to render it. */
async function findSidebarItem(
  sectionTitle: string,
  label: string,
): Promise<TreeItem> {
  const content = new Workbench().getSideBar().getContent();

  for (const other of await content.getSections()) {
    if ((await other.getTitle()) !== sectionTitle) await other.collapse();
  }

  const section = (await content.getSection(
    sectionTitle,
  )) as DefaultTreeSection;
  await section.expand();

  const rowsSeen = new Set<string>();

  // The tree is populated asynchronously after the view opens, so poll
  for (let attempt = 0; attempt < 30; attempt++) {
    for (const item of await section.getVisibleItems()) {
      try {
        // Row text is the label followed by an optional description
        const text = (await item.getText()).trim().split("\n")[0].trim();
        rowsSeen.add(text);
        if (text === label) return item;
      } catch (error) {
        if ((error as Error).name !== "StaleElementReferenceError") throw error;
      }
    }

    await UIUtils.sleep(1000);
  }

  throw new Error(
    `"${label}" not found in the "${sectionTitle}" section. Rows seen: ${JSON.stringify([...rowsSeen])}`,
  );
}

/*
 * Feature: CFS Home Page Navigation and Quick Access Links
 *     As a CodeFusion Studio user
 *     I want to open the CFS Home Page and verify quick access links
 *     So that I can quickly navigate to common tasks and features
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And all editors are closed
 *     And all notifications are dismissed
 */

describe("CFS Workspace Creation Tests", function () {
  // Allow retries for flaky UI tests
  this.retries(3);

  let view: WebView;
  let workspaceOpened = false;
  let copiedExampleDir: string | undefined;
  const locatorspath = new Locatorspaths();

  before(async function () {
    this.timeout(60000);

    // The wizard defaults to ~/cfs/<extension version>, and the extension under test is the VSIX runTest installs
    const vsixPath = await findVsix();
    const version = /cfs-ide-(\d+\.\d+\.\d+)/.exec(
      path.basename(vsixPath),
    )?.[1];
    expect(version, `Cannot read the version from ${vsixPath}`).to.not.be
      .undefined;
    workspaceLocation = path.join(os.homedir(), "cfs", version!);
    workspaceDir = path.join(workspaceLocation, WORKSPACE_NAME);
    await new Workbench().executeCommand("workbench.action.closeAllEditors");
  });

  afterEach(async function () {
    this.timeout(60000);
    await UIUtils.sleep(3000);
    // A failed test can leave the driver inside a webview iframe, where workbench commands can't be found
    await VSBrowser.instance.driver.switchTo().defaultContent();
    // A test that opened a folder reloads the window, so the workbench may not be ready yet
    await VSBrowser.instance.waitForWorkbench(60000);
    // The palette can be torn down by a reload mid-command, so retry until it sticks
    await VSBrowser.instance.driver.wait(
      async () => {
        try {
          await UIUtils.teardownTestSuite();
          return true;
        } catch {
          await VSBrowser.instance.driver.switchTo().defaultContent();
          return false;
        }
      },
      30000,
      "Could not close editors after the test",
    );
    if (workspaceOpened) {
      await new Workbench().executeCommand("workbench.action.closeFolder");
      await VSBrowser.instance.waitForWorkbench();
      workspaceOpened = false;
    }
  });

  /*
   * Scenario: User creates a new workspace from the CFS Home Page
   *     Given the CFS Home Page is open
   *     When I click the "New Workspace" link
   *     And I select a SoC, a kit, manual configuration and the primary Arm core
   *     And I select the Zephyr plugin and keep the default board name
   *     And I enter a workspace name and keep the default location
   *     And I click "Create Workspace"
   *     Then the workspace folder is created in the default CFS location
   *     And the .cfsworkspace file contains the selected SoC, kit, plugin, core name and board name
   */
  it("Should open the CFS Home Page and verify new workspace creation @regression", async function () {
    this.timeout(60000);

    // A retry must not find the folder left by a failed attempt
    removeTestWorkspace(WORKSPACE_NAME);

    // Step 1: Click on CodeFusion Studio icon in activity bar
    const activityBar = new ActivityBar();
    const cfsViewControl = await activityBar.getViewControl(CFS_VIEW_CONTAINER);
    expect(cfsViewControl, "CFS icon not found in activity bar").to.not.be
      .undefined;

    await cfsViewControl?.openView();
    await UIUtils.sleep(5000); // Wait for sidebar to load

    // Step 2: Click on the "CFS Home Page" editor tab to focus it
    console.log("Looking for 'CFS Home Page' editor tab...");

    const driver = new EditorView().getDriver();
    // The tab is a workbench element, so look it up on the driver; no WebView exists yet
    const homePageTabElement = await driver.findElement(cfsHomePageTab);
    expect(homePageTabElement, "CFS Home Page tab not found").to.not.be
      .undefined;

    console.log("Clicking on 'CFS Home Page' tab using direct click...");
    await homePageTabElement.click();
    await UIUtils.sleep(2000); // Wait for tab to be selected

    // Step 4: Switch to webview frame and verify first Quick Access link
    console.log("Switching to webview frame...");
    view = new WebView();
    await view.wait(10000);
    await view.switchToFrame(5000); // Pass timeout to switchToFrame
    await UIUtils.sleep(2000); // Wait for webview content to load

    console.log("Waiting for 'New Workspace' link to be visible...");
    // Wait for element to be present before verifying
    const firstLink = await UIUtils.waitForElement(view, newWorkspaceLink);
    expect(firstLink, "New Workspace link not found").to.not.be.undefined;

    const isDisplayed = await firstLink.isDisplayed();
    expect(isDisplayed, "New Workspace link is not visible").to.be.true;
    console.log("'New Workspace' link verified successfully!");

    await UIUtils.clickElement(view, firstLink);

    // leave the Home Page iframe
    await view.switchBack();

    // wait for the wizard tab, then close the Home Page so only one webview is left to attach to
    const newEditorView = new EditorView();
    await newEditorView
      .getDriver()
      .wait(
        async () =>
          (await newEditorView.getOpenEditorTitles()).includes(".cfsworkspace"),
        15000,
        "Workspace creation editor did not open",
      );
    // The tab close button is hover-only and not reliably locatable in CI, so close via command
    await newEditorView.openEditor("CFS Home Page");
    await new Workbench().executeCommand("workbench.action.closeActiveEditor");
    await UIUtils.sleep(1000);
    await newEditorView.openEditor(".cfsworkspace");

    // attach to the new editor's webview
    view = new WebView();
    await view.wait(10000);
    await view.switchToFrame(5000);

    await UIUtils.clickElement(view, locatorspath.selectorSoc);

    await UIUtils.sendKeysToElements(view, locatorspath.selectorSoc, "TEST690");

    await UIUtils.clickElement(view, await socButton("TEST690"));

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // Kit Selection
    console.log("KIT SELECTION SCREEN");
    const kitSelect = await UIUtils.findWebElement(
      view,
      locatorspath.kitSelect("KIT_BOARD___PQFN"),
    );

    await UIUtils.clickElement(view, kitSelect);

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // Manual Template Configuration Screen
    console.log("TEMPLATE SELECTION SCREEN - MANUAL CONFIGURATION");
    console.log("Waiting for manual configure option");
    await UIUtils.waitForElementToBeVisible(view, manualConfigure);
    console.log("Found manual configure option");

    await UIUtils.clickElement(view, manualConfigure);

    await UIUtils.waitForElementToBeVisible(view, locatorspath.continueButton);
    await UIUtils.clickElement(view, locatorspath.continueButton);

    // The primary Arm core is selected by default; clicking it would deselect it
    const activeCore = await UIUtils.findWebElement(
      view,
      await selectCoreProject("Arm Cortex-M4F"),
    );
    expect(await activeCore.getAttribute("data-active")).to.equal("true");
    const armcorename = await activeCore.getText();
    console.log("Arm Cortex-M4 core is selected by default");

    await UIUtils.waitForElementToBeVisible(view, locatorspath.continueButton);

    await UIUtils.clickElement(view, locatorspath.continueButton);

    console.log("PLUGIN SELECTION SCREEN - ARM CORES");
    await UIUtils.clickElement(view, await selectPlugin("zephyr"));

    const activePlugin = await UIUtils.findWebElement(
      view,
      await selectPlugin("zephyr"),
    );
    expect(await activePlugin.getAttribute("data-active")).to.equal("true");
    const pluginId = await activePlugin.getAttribute("id");

    // Zephyr Board Name is auto-populated by the plugin's default for the selected SoC
    const defaultBoardName = await UIUtils.waitForElement(
      view,
      await pluginBoardName("Zephyr"),
    );
    const boardNameValue = await defaultBoardName.getAttribute("current-value");
    console.log("Board name arm cortex is: " + boardNameValue);
    expect(boardNameValue).to.equal("test690evkit/test690/m4");

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // Workspace Input Screen
    console.log("WORKSPACE NAME DETAILS SCREEN");

    const workspaceNameInputElement = await UIUtils.waitForElement(
      view,
      workspaceNameInput,
    );
    await UIUtils.sendKeysToElements(view, workspaceNameInput, WORKSPACE_NAME);

    const workspaceName =
      await workspaceNameInputElement.getAttribute("current-value");
    expect(workspaceName).to.equal(WORKSPACE_NAME);

    const useDefaultLocationCheckboxElement = await UIUtils.findWebElement(
      view,
      useDefaultLocationCheckbox,
    );
    expect(
      await useDefaultLocationCheckboxElement.getAttribute("current-value"),
    ).to.equal("true");

    console.log("Sent workspace name to input element");

    console.log("Found create workspace button");
    await UIUtils.clickElement(view, locatorspath.createworkspacebutton);

    // Assert that the workspace is created successfully
    const location = workspaceLocation;
    console.log(`location is ${location}`);
    const workspacePath = `${location}/${workspaceName}`;
    if (workspacePath === undefined || workspacePath === null)
      throw new Error("workspacePath is undefined or null");
    console.log(`workspacePath is ${workspacePath}`);
    await VSBrowser.instance.driver.wait(
      () => existsSync(workspacePath),
      10000,
      `Workspace was not created at expected location: ${workspacePath}`,
    );
    const workspaceExists = existsSync(workspacePath);
    expect(workspaceExists).to.equal(true);
    console.log(`Workspace created at: ${workspacePath}`);
    const workspaceData = await waitForCfsWorkspace(workspacePath);
    console.log("Parsed workspace data: below");
    // Assertions of Persistance of workspace data and schema verification
    if (!workspaceData) throw new Error("workspaceData is undefined or null");
    expect(workspaceData.Soc, "workspaceData.Soc mismatch").to.equal("TEST690");
    expect(workspaceData.Board, "workspaceData.Board mismatch").to.equal(
      "KIT_BOARD___PQFN".slice(0, 9),
    );
    expect(
      workspaceData.WorkspaceName,
      "workspaceData.WorkspaceName mismatch",
    ).to.equal(workspaceName);
    expect(
      workspaceData.Projects[0].PluginId,
      "workspaceData.Projects[0].PluginId (Arm core) mismatch",
    ).to.equal(pluginId);
    expect(
      workspaceData.Projects[0].Name,
      "workspaceData.Projects[0].Name (Arm core) mismatch",
    ).to.equal(armcorename.slice(0, 14));

    expect(
      workspaceData.Projects[0].PlatformConfig.ZephyrBoardName,
      "workspaceData.Projects[0].PlatformConfig.ZephyrBoardName mismatch",
    ).to.equal(boardNameValue);
    expect(workspaceData.Location).to.equal(location);
    // Switch back to default content after verification
    await view.switchBack();
  });

  /*
   * Scenario: User opens an existing workspace from the CFS Home Page
   *     Given a workspace created by the workspace creation scenario exists
   *     And the CFS Home Page is open
   *     When I click the "Open Workspace" link
   *     And I enter the path of the .code-workspace file in the dialog
   *     Then the workspace is opened
   *     And opening the .cfsworkspace file from the Explorer also opens the .cfsconfig file
   *     And the window title contains the name of each file when it is the active editor
   */
  it("Should open a workspace using the Open Workspace link @regression", async function () {
    this.timeout(120000);

    expect(
      existsSync(workspaceDir),
      `Workspace not found at ${workspaceDir}`,
    ).to.equal(true);

    // Given: the CFS Home Page is open
    const cfsViewControl = await new ActivityBar().getViewControl(
      CFS_VIEW_CONTAINER,
    );
    expect(cfsViewControl, "CFS icon not found in activity bar").to.not.be
      .undefined;
    await cfsViewControl?.openView();
    await UIUtils.sleep(5000);

    const section = await new Workbench()
      .getSideBar()
      .getContent()
      .getSection("Home");
    await UIUtils.sleep(2000);

    for (const item of await section.getVisibleItems()) {
      if ((await item.getText()).includes("Open Home Page")) {
        await item.click();
        break;
      }
    }
    await UIUtils.sleep(3000);

    const driver = new EditorView().getDriver();
    await (
      await driver.findElement(
        By.xpath(
          "//span[@class='monaco-highlighted-label' and contains(text(), 'CFS Home Page')]",
        ),
      )
    ).click();
    await UIUtils.sleep(2000);

    // When: I click the "Open Workspace" link
    view = new WebView();
    await view.wait(10000);
    await view.switchToFrame(5000);
    await UIUtils.sleep(2000);

    const link = await UIUtils.waitForElement(view, openWorkspaceLink);
    expect(await link.isDisplayed(), "Open Workspace link is not visible").to.be
      .true;
    await UIUtils.clickElement(view, link);

    // The dialog is a quick input in the workbench, outside the Home Page iframe
    await view.switchBack();

    // And: I enter the path of the .code-workspace file in the dialog
    const workspaceFile = path.join(
      workspaceDir,
      `${WORKSPACE_NAME}.code-workspace`,
    );
    const input = await InputBox.create(10000);
    await input.setText(workspaceFile);
    await input.confirm();
    workspaceOpened = true;

    await UIUtils.sleep(2000);

    // And: no config editor is opened automatically, so open the .cfsconfig from the Explorer
    const explorerView = await new ActivityBar().getViewControl("Explorer");
    const explorer = await explorerView?.openView();
    const [workspaceRoot] = await explorer!.getContent().getSections();
    // And: opening the .cfsworkspace file puts it in the window title
    await (workspaceRoot as DefaultTreeSection).openItem(
      ".cfs",
      CFS_WORKSPACE_FILE_NAME,
    );
    const editorView = new EditorView();
    // Opening .cfsworkspace also opens the .cfsconfig and takes focus, so wait for both tabs
    await driver.wait(
      async () => {
        const titles = await editorView.getOpenEditorTitles();
        return (
          titles.includes(CFS_WORKSPACE_FILE_NAME) &&
          titles.includes(CONFIG_FILE_NAME)
        );
      },
      15000,
      `${CFS_WORKSPACE_FILE_NAME} and ${CONFIG_FILE_NAME} did not both open`,
    );

    // Open the .cfsworkspace file in the editor to check the window title
    await editorView.openEditor(CFS_WORKSPACE_FILE_NAME);
    await driver.wait(
      async () => (await driver.getTitle()).includes(CFS_WORKSPACE_FILE_NAME),
      15000,
      `Window title does not contain ${CFS_WORKSPACE_FILE_NAME}`,
    );
    expect(await driver.getTitle()).to.include(CFS_WORKSPACE_FILE_NAME);

    // Open the .cfsconfig file in the editor to check the window title
    await editorView.openEditor(CONFIG_FILE_NAME);
    await driver.wait(
      async () => (await driver.getTitle()).includes(CONFIG_FILE_NAME),
      15000,
      `Window title does not contain ${CONFIG_FILE_NAME}`,
    );
    expect(await driver.getTitle()).to.include(CONFIG_FILE_NAME);
  });

  /*
   * Scenario: User copies an example to the default destination folder
   *     Given an example project folder exists
   *     And the CFS Home Page is open
   *     When I click the "Browse MSDK Examples" link
   *     And I select the example folder in the dialog
   *     Then the destination folder quick pick offers the default CFS location
   *     When I select the default location
   *     Then the example is copied to the default location
   *     And the copied example is opened in the window
   */
  it("Should copy the selected MSDK example to the destination folder when Browse MSDK Examples is used @regression", async function () {
    this.timeout(120000);

    expect(
      existsSync(EXAMPLE_SOURCE_DIR),
      `Example not found at ${EXAMPLE_SOURCE_DIR}`,
    ).to.equal(true);

    // Given: the CFS Home Page is open
    const cfsViewControl = await new ActivityBar().getViewControl(
      CFS_VIEW_CONTAINER,
    );
    expect(cfsViewControl, "CFS icon not found in activity bar").to.not.be
      .undefined;
    await cfsViewControl?.openView();
    await UIUtils.sleep(5000);

    const section = await new Workbench()
      .getSideBar()
      .getContent()
      .getSection("Home");
    await UIUtils.sleep(2000);

    for (const item of await section.getVisibleItems()) {
      if ((await item.getText()).includes("Open Home Page")) {
        await item.click();
        break;
      }
    }
    await UIUtils.sleep(3000);

    const driver = new EditorView().getDriver();
    await (
      await driver.findElement(
        By.xpath(
          "//span[@class='monaco-highlighted-label' and contains(text(), 'CFS Home Page')]",
        ),
      )
    ).click();
    await UIUtils.sleep(2000);

    // When: I click the "Browse MSDK Examples" link
    view = new WebView();
    await view.wait(10000);
    await view.switchToFrame(5000);
    await UIUtils.sleep(2000);

    const link = await UIUtils.waitForElement(view, browseExamplesLink);
    expect(await link.isDisplayed(), "Browse MSDK Examples link is not visible")
      .to.be.true;
    await UIUtils.clickElement(view, link);

    // The dialog is a quick input in the workbench, outside the Home Page iframe
    await view.switchBack();

    // Then: a folder selection dialog is shown
    const input = await InputBox.create(15000);
    expect(input, "Browse MSDK Examples folder dialog was not shown").to.not.be
      .undefined;

    // When: I select the example folder
    await input.setText(EXAMPLE_SOURCE_DIR);
    await input.confirm();

    // Then: the destination folder is asked and the default location is offered
    const destinationInput = await InputBox.create(15000);
    let destinationDir: string | undefined;
    await driver.wait(
      async () => {
        const picks = await destinationInput.getQuickPicks();
        const labels = await Promise.all(picks.map((pick) => pick.getLabel()));
        // The default location is ~/cfs/<extension version>, so read it instead of hard-coding it
        destinationDir = labels.find((label) => label !== BROWSE_OPTION_LABEL);
        return destinationDir !== undefined;
      },
      15000,
      "Destination quick pick did not offer a default location",
    );
    expect(path.isAbsolute(destinationDir!)).to.equal(true);

    // The extension refuses to copy over an existing folder
    copiedExampleDir = path.join(destinationDir!, EXAMPLE_NAME);
    fs.rmSync(copiedExampleDir, { recursive: true, force: true });

    // When: I select the destination folder
    await destinationInput.selectQuickPick(destinationDir!);
    workspaceOpened = true;

    // Then: the example is copied to the destination folder
    await driver.wait(
      async () => existsSync(path.join(copiedExampleDir!, "main.c")),
      30000,
      `Example was not copied to ${copiedExampleDir}`,
    );
    expect(
      existsSync(copiedExampleDir),
      `${EXAMPLE_NAME} is not present in ${destinationDir}`,
    ).to.equal(true);

    // The extension opens the copied folder, which reloads the window
    await driver.wait(
      async () => {
        try {
          return (await driver.getTitle()).includes(EXAMPLE_NAME);
        } catch {
          return false;
        }
      },
      60000,
      `${EXAMPLE_NAME} folder was not opened in the window`,
    );
    await VSBrowser.instance.waitForWorkbench(60000);
  });

  /*
   * Scenario: User creates a new workspace from the sidebar "New Workspace" item
   *     Given the CodeFusion Studio sidebar is open
   *     When I select the "New Workspace" item in the Home section
   *     Then the workspace creation editor opens
   *     When I select a SoC, a kit, manual configuration and the primary Arm core
   *     And I also select the RISC-V core
   *     And I select the Zephyr plugin for the Arm core and keep its default board name
   *     And I select the MSDK plugin for the RISC-V core and keep its default board name
   *     And I enter a workspace name and keep the default location
   *     And I click "Create Workspace"
   *     Then the workspace folder is created in the default CFS location
   *     And the .cfsworkspace file contains the selected SoC, kit, location and workspace name
   *     And it contains a project for each core with its plugin, core name and board name
   */
  it('Verify new workspace creation directly by clicking on "New Workspace" @regression', async function () {
    this.timeout(60000);

    // A retry must not find the folder left by a failed attempt
    removeTestWorkspace(SIDEBAR_WORKSPACE_NAME);

    // Step 1: Click on CodeFusion Studio icon in activity bar
    const activityBar = new ActivityBar();
    const cfsViewControl = await activityBar.getViewControl(CFS_VIEW_CONTAINER);
    expect(cfsViewControl, "CFS icon not found in activity bar").to.not.be
      .undefined;

    await cfsViewControl?.openView();
    await UIUtils.sleep(5000); // Wait for sidebar to load

    // Step 2: Select "New Workspace" in the Home sidebar section
    const newWorkspaceItem = await findSidebarItem("Home", "New Workspace");
    await newWorkspaceItem.click();

    // Step 3: Wait for the workspace creation editor to open
    const editorView = new EditorView();
    await editorView
      .getDriver()
      .wait(
        async () =>
          (await editorView.getOpenEditorTitles()).includes(".cfsworkspace"),
        15000,
        "Workspace creation editor did not open",
      );
    await UIUtils.sleep(2000); // Wait for tab to be selected

    // Step 4: Switch to the workspace creation webview frame
    console.log("Switching to webview frame...");
    view = new WebView();
    await view.wait(10000);
    await view.switchToFrame(5000); // Pass timeout to switchToFrame
    await UIUtils.sleep(2000); // Wait for webview content to load

    await UIUtils.clickElement(view, locatorspath.selectorSoc);

    await UIUtils.sendKeysToElements(view, locatorspath.selectorSoc, "TEST690");

    await UIUtils.clickElement(view, await socButton("TEST690"));

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // Kit Selection
    console.log("KIT SELECTION SCREEN");
    const kitSelect = await UIUtils.findWebElement(
      view,
      locatorspath.kitSelect("KIT_BOARD___PQFN"),
    );

    await UIUtils.clickElement(view, kitSelect);

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // Manual Template Configuration Screen
    console.log("TEMPLATE SELECTION SCREEN - MANUAL CONFIGURATION");
    console.log("Waiting for manual configure option");
    await UIUtils.waitForElementToBeVisible(view, manualConfigure);
    console.log("Found manual configure option");

    await UIUtils.clickElement(view, manualConfigure);

    await UIUtils.waitForElementToBeVisible(view, locatorspath.continueButton);
    await UIUtils.clickElement(view, locatorspath.continueButton);

    // The primary Arm core is selected by default; clicking it would deselect it
    const activeCore = await UIUtils.findWebElement(
      view,
      await selectCoreProject("Arm Cortex-M4F"),
    );
    expect(await activeCore.getAttribute("data-active")).to.equal("true");
    const armcorename = await activeCore.getText();
    console.log("Arm Cortex-M4 core is selected by default");

    const riscvCore = await UIUtils.findWebElement(
      view,
      await selectCoreProject("RISC-V"),
    );
    await UIUtils.clickElement(view, riscvCore);
    expect(await riscvCore.getAttribute("data-active")).to.equal("true");
    const riscvcorename = await riscvCore.getText();
    console.log("RISC-V core is selected");

    await UIUtils.waitForElementToBeVisible(view, locatorspath.continueButton);

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // ARM Core - Code Generation Plugin Selection Screen

    console.log("PLUGIN SELECTION SCREEN - ARM CORES");
    await UIUtils.clickElement(view, await selectPlugin("zephyr"));

    const activePlugin = await UIUtils.findWebElement(
      view,
      await selectPlugin("zephyr"),
    );
    expect(await activePlugin.getAttribute("data-active")).to.equal("true");
    const pluginId = await activePlugin.getAttribute("id");

    // Zephyr Board Name is auto-populated by the plugin's default for the selected SoC
    const defaultBoardName = await UIUtils.waitForElement(
      view,
      await pluginBoardName("Zephyr"),
    );
    const boardNameValue = await defaultBoardName.getAttribute("current-value");
    console.log("Board name arm cortex is: " + boardNameValue);
    expect(boardNameValue).to.equal("test690evkit/test690/m4");

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // RISC-V - Code Generation Plugin Selection Screen
    await UIUtils.clickElement(view, await selectPlugin("msdk"));

    const activeRiscvPlugin = await UIUtils.findWebElement(
      view,
      await selectPlugin("msdk"),
    );
    expect(await activeRiscvPlugin.getAttribute("data-active")).to.equal(
      "true",
    );
    const riscvPluginId = await activeRiscvPlugin.getAttribute("id");

    // MSDK Board Name is auto-populated by the plugin's default for the selected SoC
    const riscvDefaultBoardName = await UIUtils.waitForElement(
      view,
      await pluginBoardName("Msdk"),
    );
    const riscvBoardNameValue =
      await riscvDefaultBoardName.getAttribute("current-value");
    console.log("Board name riscv is: " + riscvBoardNameValue);
    expect(riscvBoardNameValue).to.equal("test690evkit");

    await UIUtils.clickElement(view, locatorspath.continueButton);

    // Workspace Input Screen
    console.log("WORKSPACE NAME DETAILS SCREEN");

    const workspaceNameInputElement = await UIUtils.waitForElement(
      view,
      workspaceNameInput,
    );
    await UIUtils.sendKeysToElements(
      view,
      workspaceNameInput,
      SIDEBAR_WORKSPACE_NAME,
    );

    const workspaceName =
      await workspaceNameInputElement.getAttribute("current-value");
    expect(workspaceName).to.equal(SIDEBAR_WORKSPACE_NAME);

    const useDefaultLocationCheckboxElement = await UIUtils.findWebElement(
      view,
      useDefaultLocationCheckbox,
    );
    expect(
      await useDefaultLocationCheckboxElement.getAttribute("current-value"),
    ).to.equal("true");

    const defaultLocationInputElement = await UIUtils.findWebElement(
      view,
      defaultLocationInput,
    );
    console.log(
      "Default location input value: " +
        (await defaultLocationInputElement.getAttribute("current-value")),
    );

    console.log("Sent workspace name to input element");

    console.log("Found create workspace button");
    await UIUtils.clickElement(view, locatorspath.createworkspacebutton);

    // Assert that the workspace is created successfully
    const location = workspaceLocation;
    console.log(`location is ${location}`);
    const workspacePath = `${location}/${workspaceName}`;
    if (workspacePath === undefined || workspacePath === null)
      throw new Error("workspacePath is undefined or null");
    console.log(`workspacePath is ${workspacePath}`);
    await VSBrowser.instance.driver.wait(
      () => existsSync(workspacePath),
      10000,
      `Workspace was not created at expected location: ${workspacePath}`,
    );
    const workspaceExists = existsSync(workspacePath);
    expect(workspaceExists).to.equal(true);
    console.log(`Workspace created at: ${workspacePath}`);
    const workspaceData = await waitForCfsWorkspace(workspacePath);
    console.log("Parsed workspace data: below");
    // Assertions of Persistance of workspace data and schema verification
    if (!workspaceData) throw new Error("workspaceData is undefined or null");
    expect(workspaceData.Soc, "workspaceData.Soc mismatch").to.equal("TEST690");
    expect(workspaceData.Board, "workspaceData.Board mismatch").to.equal(
      "KIT_BOARD___PQFN".slice(0, 9),
    );
    expect(
      workspaceData.WorkspaceName,
      "workspaceData.WorkspaceName mismatch",
    ).to.equal(workspaceName);
    expect(
      workspaceData.Projects[0].PluginId,
      "workspaceData.Projects[0].PluginId (Arm core) mismatch",
    ).to.equal(pluginId);
    expect(
      workspaceData.Projects[0].Name,
      "workspaceData.Projects[0].Name (Arm core) mismatch",
    ).to.equal(armcorename.slice(0, 14));
    expect(
      workspaceData.Projects[0].PlatformConfig.ZephyrBoardName,
      "workspaceData.Projects[0].PlatformConfig.ZephyrBoardName mismatch",
    ).to.equal(boardNameValue);

    expect(
      workspaceData.Projects[1].PluginId,
      "workspaceData.Projects[1].PluginId (RISC-V core) mismatch",
    ).to.equal(riscvPluginId);
    expect(
      workspaceData.Projects[1].Name,
      "workspaceData.Projects[1].Name (RISC-V core) mismatch",
    ).to.equal(riscvcorename.slice(0, 14));
    expect(
      workspaceData.Projects[1].PlatformConfig.MsdkBoardName,
      "workspaceData.Projects[1].PlatformConfig.MsdkBoardName mismatch",
    ).to.equal(riscvBoardNameValue);
    expect(workspaceData.Location).to.equal(location);
    // Switch back to default content after verification
    await view.switchBack();
  });
});
