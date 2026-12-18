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
  DefaultTreeSection,
  EditorView,
  Key,
  ModalDialog,
  NotificationType,
  TreeItem,
  VSBrowser,
  WebView,
  Workbench,
} from "vscode-extension-tester";
import * as os from "os";
import * as fs from "fs";
import * as path from "path";

import { UIUtils } from "../../../ui-test-utils/ui-utils";
import { findVsix } from "../../../ui-test-utils/vsix-utils";
import {
  createWorkspaceButton,
  inlineErrorMessage,
  modelFileBrowseButton,
  modelFileError,
  modelFileInput,
  socButton,
  socCompatibleIndicator,
  socInput,
  socNoSearchResultsTitle,
  socSearchMatchCount,
  useSelectedModelButton,
  workspaceNameError,
  workspaceNameInput,
} from "../../page-objects/cfs-ai-tools-section/cfs-ai-tools";

/** Name of the CFS view container in the activity bar */
const CFS_VIEW_CONTAINER = "CodeFusion Studio";

/** Prefix of the unique workspace name each test uses, so a run never touches an existing workspace. */
const TEST_WORKSPACE_PREFIX = "cfs-ui-test-ai-";

/** Text of the create button once the creation request has settled; it reads "Creating Workspace..." while running */
const CREATE_BUTTON_LABEL = "Create Workspace";

/** Start of the error notification the extension shows when generation fails */
const GENERATION_ERROR_MESSAGE =
  "An error occurred while generating the workspace";

/** Validation message shown under the model file field when no model is selected */
const MODEL_REQUIRED_MESSAGE = "Please select a file.";

/** Validation message shown in the SoC section when no SoC is selected */
const SOC_REQUIRED_MESSAGE = "Please select a SoC.";

/** Name with a space and a special character, both rejected by the wizard */
const INVALID_WORKSPACE_NAME = "invalid name!";

/** Validation message shown under the workspace name field for disallowed characters */
const INVALID_WORKSPACE_NAME_MESSAGE =
  'Spaces and special characters (except "_", "-" and ".") are not allowed';

/** Error notification text shown when the target workspace folder already exists */
const WORKSPACE_EXISTS_MESSAGE = "Workspace path already exists";

/** File placed in the pre-existing folder to prove the wizard leaves it untouched */
const EXISTING_FOLDER_MARKER = "existing-folder-marker.txt";

/** Search term matching exactly one SoC in the fixture list */
const SOC_SEARCH_MATCH = "TEST690";

/** Search term matching no SoC */
const SOC_SEARCH_NO_MATCH = "ZZZ";

/** Default location the wizard creates workspaces in (~/cfs/<VSIX version>); set in before() */
let workspaceLocation: string;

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
 * Feature: Create a workspace from an AI model
 *     As a CodeFusion Studio user
 *     I want to create a workspace from the AI Model wizard
 *     So that I can start from a model and a supported SoC
 *
 * Background:
 *     Given VS Code is open with the CodeFusion Studio extension loaded
 *     And all editors are closed
 *     And all notifications are dismissed
 */

describe("Create Workspace from AI Model", function () {
  // Allow retries for flaky UI tests
  this.retries(3);

  let view: WebView;

  /** Unique per test, so a test never reuses or deletes an existing workspace folder. */
  let workspaceName: string;

  beforeEach(function () {
    workspaceName = `${TEST_WORKSPACE_PREFIX}${Date.now()}`;
  });

  /** Opens the Create Workspace from AI Model wizard and waits until its form has rendered. */
  async function openAiModelWizard(): Promise<void> {
    const cfsViewControl = await new ActivityBar().getViewControl(
      CFS_VIEW_CONTAINER,
    );
    expect(cfsViewControl, "CFS icon not found in activity bar").to.not.be
      .undefined;
    await cfsViewControl?.openView();

    const wizardItem = await findSidebarItem(
      "Home",
      "Create Workspace from AI Model",
    );
    await wizardItem.click();

    const editorView = new EditorView();
    await editorView
      .getDriver()
      .wait(
        async () =>
          (await editorView.getOpenEditorTitles()).includes(".cfsworkspace"),
        15000,
        "Workspace creation editor did not open",
      );

    view = new WebView();
    await view.wait(10000);
    await view.switchToFrame(5000);
    await UIUtils.waitForElementToBeVisible(view, modelFileBrowseButton, 15000);
  }

  /** Opens the Model Zoo from the model file field and confirms the named model. */
  async function selectModelZooModel(modelName: string): Promise<void> {
    const browseButton = await UIUtils.waitForElementToBeVisible(
      view,
      modelFileBrowseButton,
      10000,
    );
    await UIUtils.clickElement(view, browseButton);
    await UIUtils.waitForElementToBeVisible(
      view,
      await modelFileInput(modelName),
      10000,
    );
    await UIUtils.clickElement(view, await modelFileInput(modelName));
    await UIUtils.clickElement(view, useSelectedModelButton);
  }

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

    // A freshly launched VS Code isn't ready for palette commands until the workbench has loaded
    await UIUtils.setupTestSuite({ waitForWorkbench: true, sleepMs: 3000 });
  });

  afterEach(async function () {
    this.timeout(60000);
    try {
      await UIUtils.sleep(3000);
      // A failed test can leave the driver inside a webview iframe, where workbench commands can't be found
      await VSBrowser.instance.driver.switchTo().defaultContent();
      // A test that opened a folder reloads the window, so the workbench may not be ready yet
      await VSBrowser.instance.waitForWorkbench(60000);
      await new Workbench().executeCommand("workbench.action.closeAllEditors");

      // The wizard's temporary .cfsworkspace is left dirty, so VS Code asks whether to save it
      try {
        await new ModalDialog().pushButton("Don't Save");
      } catch {
        // no dialog was shown
      }

      // Error notifications persist, and a leftover one would fail the next attempt's error check
      const center = await new Workbench().openNotificationsCenter();
      await center.clearAllNotifications();
      await center.close();
    } finally {
      fs.rmSync(path.join(workspaceLocation, workspaceName), {
        recursive: true,
        force: true,
      });
    }
  });

  /*
   * Scenario: User creates a workspace from a Model Zoo model
   *     Given the Create Workspace from AI Model wizard is open
   *     When I select a model from the Model Zoo
   *     And I enter a workspace name and select a SoC
   *     Then the SoC shows a "Compatible" indicator
   *     When I click "Create Workspace"
   *     Then the creation request finishes without generation errors
   *     And the workspace folder is created with a .cfsworkspace and a .cfsconfig file
   *     And the .cfsconfig contains the selected SoC and board
   */
  it("Verify AI Tools Happy Path @smoke @regression", async function () {
    this.timeout(120000);

    // Given: the wizard is open
    await openAiModelWizard();

    // When: I select a model from the Model Zoo
    await selectModelZooModel("DS-CNN Small");

    await UIUtils.sendKeysToElements(view, workspaceNameInput, workspaceName);

    await UIUtils.sendKeysToElements(view, socInput, "TEST690");
    await UIUtils.clickElement(view, await socButton("TEST690"));

    // Then: the compatibility check finishes and the SoC shows "Compatible"
    // Times out on a local Windows run: the fixture SDK has only a Unix python3 shim, not python.exe.
    const compatibleIndicator = await UIUtils.waitForElement(
      view,
      await socCompatibleIndicator("TEST690"),
      30000,
    );
    expect(
      await compatibleIndicator.isDisplayed(),
      "Compatible indicator is not visible for the selected SoC",
    ).to.equal(true);

    // When: I click "Create Workspace"
    await UIUtils.clickElement(view, createWorkspaceButton);

    // Generated files sit in the hidden .cfs folder; fs sees them regardless of Finder/Explorer visibility
    const cfsDir = path.join(workspaceLocation, workspaceName, ".cfs");
    const configFile = path.join(cfsDir, `${workspaceName}.cfsconfig`);
    // The config is written first, so its presence means the request has started and the button is in its busy state
    await VSBrowser.instance.driver.wait(
      () => fs.existsSync(configFile),
      30000,
      `Config file was not generated at ${configFile}`,
    );

    // Then: the request finishes, i.e. configuration-code and AI generation are done
    await VSBrowser.instance.driver.wait(
      async () => {
        try {
          const button = await view.findWebElement(createWorkspaceButton);
          return (await button.getText()).trim() === CREATE_BUTTON_LABEL;
        } catch {
          return false;
        }
      },
      60000,
      "Workspace creation did not finish",
    );

    // And: a failed later step would have raised an error notification
    await view.switchBack();
    const center = await new Workbench().openNotificationsCenter();
    try {
      const errors = await center.getNotifications(NotificationType.Error);
      const messages = await Promise.all(errors.map((n) => n.getMessage()));
      expect(
        messages.filter((m) => m.includes(GENERATION_ERROR_MESSAGE)),
        "Workspace generation reported an error",
      ).to.deep.equal([]);
    } finally {
      await center.close();
    }

    // And: the output files are valid
    expect(
      fs.existsSync(path.join(cfsDir, ".cfsworkspace")),
      ".cfsworkspace was not generated",
    ).to.equal(true);

    const config = JSON.parse(fs.readFileSync(configFile, "utf-8"));
    expect(config.Soc, "cfsconfig Soc mismatch").to.equal("TEST690");
    expect(config.BoardName, "cfsconfig BoardName mismatch").to.equal(
      "KIT_BOARD",
    );
  });

  /*
   * Scenario: User tries to create a workspace without selecting a model
   *     Given the Create Workspace from AI Model wizard is open
   *     And a workspace name is entered but no model file is selected
   *     When I click "Create Workspace"
   *     Then a "Please select a file." error is shown under the model file field
   *     And no workspace folder is created
   */
  it("Should show an error and create nothing when no model is selected @regression", async function () {
    this.timeout(60000);

    // Given: the wizard is open
    await openAiModelWizard();

    // And: a workspace name is entered but no model is selected
    await UIUtils.sendKeysToElements(view, workspaceNameInput, workspaceName);

    // When: I click "Create Workspace"
    await UIUtils.clickElement(view, createWorkspaceButton);

    // Then: the validation error is shown under the model file field
    const modelError = await UIUtils.waitForElementToBeVisible(
      view,
      modelFileError,
      10000,
    );
    expect(
      (await modelError.getAttribute("textContent")) ?? "",
      "Model file error message mismatch",
    ).to.contain(MODEL_REQUIRED_MESSAGE);

    // And: validation stops generation, so no workspace folder is created
    expect(
      fs.existsSync(path.join(workspaceLocation, workspaceName)),
      "Workspace folder was created although no model was selected",
    ).to.equal(false);
  });

  /*
   * Scenario: User tries to create a workspace without selecting a SoC
   *     Given the Create Workspace from AI Model wizard is open
   *     And a model is selected and a workspace name is entered
   *     But no SoC is selected
   *     When I click "Create Workspace"
   *     Then a "Please select a SoC." error is shown in the SoC section
   *     And no workspace folder is created
   */
  it("Should show an error and create nothing when no SoC is selected @regression", async function () {
    this.timeout(60000);

    // Given: the wizard is open
    await openAiModelWizard();

    // And: a model is selected and a workspace name is entered
    await selectModelZooModel("DS-CNN Small");
    await UIUtils.sendKeysToElements(view, workspaceNameInput, workspaceName);

    // When: I click "Create Workspace" without choosing a SoC
    await UIUtils.clickElement(view, createWorkspaceButton);

    // Then: the SoC validation error is shown
    const socError = await UIUtils.waitForElementToBeVisible(
      view,
      await inlineErrorMessage(SOC_REQUIRED_MESSAGE),
      10000,
    );
    expect(
      (await socError.getAttribute("textContent")) ?? "",
      "SoC error message mismatch",
    ).to.contain(SOC_REQUIRED_MESSAGE);

    // And: validation stops generation, so no workspace folder is created
    expect(
      fs.existsSync(path.join(workspaceLocation, workspaceName)),
      "Workspace folder was created although no SoC was selected",
    ).to.equal(false);
  });

  /*
   * Scenario: User tries to create a workspace with an invalid name
   *     Given the Create Workspace from AI Model wizard is open
   *     And a model is selected
   *     When I enter a workspace name containing a space and a special character
   *     And I click "Create Workspace"
   *     Then an error about spaces and special characters is shown under the name field
   *     And no workspace folder is created
   */
  it("Should show an error and create nothing when the workspace name is invalid @regression", async function () {
    this.timeout(60000);

    // Given: the wizard is open
    await openAiModelWizard();

    // And: a model is selected
    await selectModelZooModel("DS-CNN Small");

    // When: I enter an invalid workspace name and click "Create Workspace"
    await UIUtils.sendKeysToElements(
      view,
      workspaceNameInput,
      INVALID_WORKSPACE_NAME,
    );
    await UIUtils.clickElement(view, createWorkspaceButton);

    // Then: the name validation error is shown
    const nameError = await UIUtils.waitForElementToBeVisible(
      view,
      workspaceNameError,
      10000,
    );
    expect(
      (await nameError.getAttribute("textContent")) ?? "",
      "Workspace name error message mismatch",
    ).to.contain(INVALID_WORKSPACE_NAME_MESSAGE);

    // And: validation stops generation, so no workspace folder is created
    expect(
      fs.existsSync(path.join(workspaceLocation, INVALID_WORKSPACE_NAME)),
      "Workspace folder was created although the name was invalid",
    ).to.equal(false);
  });

  /*
   * Scenario: User tries to create a workspace in a folder that already exists
   *     Given a folder with the workspace name already exists in the default location
   *     And the Create Workspace from AI Model wizard is open
   *     When I select a model, enter that workspace name and select a compatible SoC
   *     And I click "Create Workspace"
   *     Then an error notification says the workspace path already exists
   *     And the existing folder is left untouched
   */
  it("Should show an error and leave the folder untouched when the workspace already exists @regression", async function () {
    this.timeout(90000);

    const existingDir = path.join(workspaceLocation, workspaceName);
    const markerFile = path.join(existingDir, EXISTING_FOLDER_MARKER);

    // Given: a folder with the workspace name already exists
    fs.mkdirSync(existingDir, { recursive: true });
    fs.writeFileSync(markerFile, "keep");

    // And: the wizard is open
    await openAiModelWizard();

    // When: I fill the form with the same name and a compatible SoC
    await selectModelZooModel("DS-CNN Small");
    await UIUtils.sendKeysToElements(view, workspaceNameInput, workspaceName);
    await UIUtils.sendKeysToElements(view, socInput, "TEST690");
    await UIUtils.clickElement(view, await socButton("TEST690"));

    // Clicking Create while compatibility is pending opens a confirmation dialog instead of sending the request
    await UIUtils.waitForElement(
      view,
      await socCompatibleIndicator("TEST690"),
      30000,
    );

    // And: I click "Create Workspace"
    await UIUtils.clickElement(view, createWorkspaceButton);

    // Then: an error notification reports the existing path
    await view.switchBack();
    const center = await new Workbench().openNotificationsCenter();
    let errorMessage = "";
    try {
      await VSBrowser.instance.driver.wait(
        async () => {
          try {
            for (const notification of await center.getNotifications(
              NotificationType.Error,
            )) {
              const message = await notification.getMessage();
              if (message.includes(WORKSPACE_EXISTS_MESSAGE)) {
                errorMessage = message;
                await notification.dismiss();
                return true;
              }
            }
          } catch {
            // notification list re-rendered while reading; poll again
          }
          return false;
        },
        20000,
        `No "${WORKSPACE_EXISTS_MESSAGE}" error notification appeared`,
      );
    } finally {
      await center.close();
    }
    expect(
      errorMessage,
      "Error notification does not name the folder",
    ).to.contain(existingDir);

    // And: the existing folder is untouched and nothing was generated in it
    expect(
      fs.existsSync(markerFile),
      "Existing folder content was removed",
    ).to.equal(true);
    expect(
      fs.existsSync(path.join(existingDir, ".cfs")),
      "Workspace files were generated in the existing folder",
    ).to.equal(false);
  });

  /*
   * Scenario: User searches the SoC list
   *     Given the Create Workspace from AI Model wizard is open
   *     When I search for a name that matches one SoC
   *     Then the list shows "1 match available"
   *     When I replace the search with a term that matches no SoC
   *     Then "No Search Results" is shown
   */
  it("Should filter the SoC list by search and show no results for an unknown SoC @regression", async function () {
    this.timeout(60000);

    // Given: the wizard is open
    await openAiModelWizard();

    // When: I search for a name that matches one SoC
    await UIUtils.sendKeysToElements(view, socInput, SOC_SEARCH_MATCH, 1000);

    // Then: the list shows a single match
    const matchCount = await UIUtils.waitForElement(
      view,
      await socSearchMatchCount("1 match available"),
      10000,
    );
    expect(
      await matchCount.isDisplayed(),
      "Single-match counter is not visible",
    ).to.equal(true);

    // When: I replace the search with a term that matches no SoC
    await UIUtils.sendKeysToElements(
      view,
      socInput,
      Key.BACK_SPACE.repeat(SOC_SEARCH_MATCH.length) + SOC_SEARCH_NO_MATCH,
      1000,
    );

    // Then: "No Search Results" is shown
    const noResults = await UIUtils.waitForElement(
      view,
      socNoSearchResultsTitle,
      10000,
    );
    expect(
      (await noResults.getAttribute("textContent")) ?? "",
      "No-results title mismatch",
    ).to.contain("No Search Results");
  });
});
