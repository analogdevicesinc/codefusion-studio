---
description: Use the West Editor in CodeFusion Studio to view and edit the projects, groups, and group filter of a west.yml manifest.
author: Analog Devices
date: 2026-11-23
---

# West Editor

The `west.yml` manifest lists the projects (Git repositories) in a west workspace, and the revision of each one. The West Editor shows the manifest of your workspace as cards instead of YAML. Use it to:

- View the current status of each project in your workspace.
- Search and filter the project list.
- Edit the revision and groups of a project, and turn groups on or off in the group filter.
- Review the remotes and imported manifests that the manifest uses.

The editor changes only the fields it shows and leaves the rest of the file as it was.

## Open the West Editor

The West Editor opens by default when you open a file named `west.yml`. To open a manifest from a west workspace that you manage yourself, such as one you create with `west init`:

1. Open the west topdir (the folder that contains `.west/`), or a folder that contains it, as a VS Code workspace folder. The editor needs this to show project folders in the Explorer.
2. Open the main manifest from the manifest repository, for example `zephyr/west.yml`.

You can also open imported manifests that have other file names from the **Manifests** tab.

!!! tip
    Zephyr projects created by CodeFusion Studio use the west workspace that ships with the installed Zephyr package, which you can't modify. To view this west workspace in the West Editor, open the [Packages view](../installation/package-manager/view-installed-packages.md) in the CodeFusion Studio sidebar, expand a Zephyr package, and open its `zephyr/west.yml` file. The West Editor opens this file in [read-only mode](#edit-a-manifest), but you can still use it to browse the tabs, search, and filters.

### Switch between the West Editor and text

To switch between the West Editor and the plain text view of a `west.yml` file, use the buttons in the editor title bar:

| Icon | Action | Description |
| ---- | ------ | ----------- |
| ![Open west.yml in West Editor icon](./images/open-west-as-editor-dark.png#only-dark)![Open west.yml in West Editor icon](./images/open-west-as-editor-light.png#only-light) | **Open west.yml in West Editor** | Open the file in the West Editor. Appears when the file is open as text. |
| ![Open west.yml as Text icon](./images/open-west-as-text-dark.png#only-dark)![Open west.yml as Text icon](./images/open-west-as-text-light.png#only-light) | **Open west.yml as Text** | Open the file as plain text. Appears when the file is open in the West Editor. |

You can also switch views from the editor menu in the breadcrumb bar. Select **West Editor - CodeFusion Studio** or **Text Editor**. The menu shows the current editor, such as **West Editor**.

Both views open the same file, so changes you make in one view appear in the other, and undo, redo, and save work across both.

To choose which editor opens by default for `west.yml` files, open the editor dropdown in the breadcrumb bar, then select **Set Default for '\*\*/west.yml'**.

![Editor dropdown in the breadcrumb bar with the West Editor, Text Editor, and Set Default options](./images/west-editor-title-bar-buttons-dark.png#only-dark)
![Editor dropdown in the breadcrumb bar with the West Editor, Text Editor, and Set Default options](./images/west-editor-title-bar-buttons-light.png#only-light)

## The West Editor interface

The editor has four tabs.

![West Editor showing the Projects tab with project cards](./images/west-editor-overview-dark.png#only-dark)
![West Editor showing the Projects tab with project cards](./images/west-editor-overview-light.png#only-light)

### Projects

The **Projects** tab shows one card for each project in the manifest. Each card shows:

- The project name
- The status badge, when available, that compares the project in your local workspace with what `west.yml` defines
- The **Revision** that the manifest defines for the project
- The **Groups** the project belongs to
- The path west checks the project out to, and the URL west fetches it from

To reveal a project folder in the VS Code Explorer, select its path. The path isn't selectable for projects marked **Disabled** or **Not Cloned**. The Explorer can reveal the folder only if it's inside an open workspace folder.

To open a remote repository in your browser, select its HTTP or HTTPS URL. To copy the project path or any remote URL to the clipboard, select **Copy path** or **Copy URL** next to it.

The status badge shows the first of the following that applies to the project:

| Status | Meaning |
| --- | --- |
| Disabled | West treats the project as inactive, for example because the group filter disables its groups. |
| Not Cloned | The project is enabled but hasn't been cloned, or has been removed from your local workspace. Run `west update` to clone it. |
| Different Revision | The checked-out commit doesn't match the revision that `west.yml` defines. See [Resolve a different revision](#resolve-a-different-revision). |
| Modified Files | The project has uncommitted changes to tracked files. |
| Untracked Files | The project has files that Git doesn't track. |
| In Sync | The project in your local workspace matches what `west.yml` defines, with no local changes. |

The editor reads statuses from your workspace with `west` and Git, and updates them while the editor is open. When a project's files, Git state, or revision change on disk, the editor refreshes the status badge of that project without a save or tab switch, and the status filters update with it.

![Three project cards showing the Different Revision, Modified Files, and Untracked Files status badges, with the matching status filter chips turned on](./images/west-editor-status-badges-dark.png#only-dark)
![Three project cards showing the Different Revision, Modified Files, and Untracked Files status badges, with the matching status filter chips turned on](./images/west-editor-status-badges-light.png#only-light)

### Remotes

The **Remotes** tab lists the remotes in the manifest. Each card shows the remote name and the base URL (`url-base`) that projects on the remote resolve against. Select **Copy URL** to copy the URL to the clipboard.

### Manifests

The **Manifests** tab lists the imported manifest files. Each card shows the path of the imported file and the project it comes from. Select the arrow icon (**Open manifest**) to open the imported file in the West Editor in a new tab.

### Groups

The **Groups** tab lists every group that the manifest mentions, including groups that only appear in the `group-filter` setting. For each group, select one of the following:

- **Enabled:** turns the group on. Its projects are used.
- **Disabled:** turns the group off. A project that belongs only to disabled groups is inactive, and shows **Disabled** on the **Projects** tab.
- **None:** leaves the group out of the group filter. West then treats the group as on.

The editor records these choices in the `group-filter` setting of `west.yml`, as `+<group>` and `-<group>` entries. For how west uses groups, see [:octicons-link-external-24: Project groups](https://docs.zephyrproject.org/latest/develop/west/manifest.html#west-manifest-groups) in the Zephyr documentation.

## Find projects

To find projects, enter text in **Search Projects**. The editor filters the list to the projects whose names contain the text, ignoring case, and highlights the matching text in each name. Use the filter chips to filter the list by project status, group, or remote.

![Projects tab with the text cm entered in Search Projects, the In sync chip and a Groups filter selected, and the Groups filter menu open](./images/west-editor-search-filters-dark.png#only-dark)
![Projects tab with the text cm entered in Search Projects, the In sync chip and a Groups filter selected, and the Groups filter menu open](./images/west-editor-search-filters-light.png#only-light)

## Edit a manifest

You can edit a manifest that's inside your VS Code workspace. Open the `west.yml` file, make your changes, and save the file. Your changes apply to the open file and are written to disk when you save. The editor also refreshes the project statuses from your workspace.

To prevent accidental changes, the West Editor opens some manifests in read-only mode. A ribbon explains why. The editing controls are disabled, and the editor rejects changes to the file.

| Manifest location | Ribbon message | Can you unlock it in the West Editor? |
| --- | --- | --- |
| Inside an installed CodeFusion Studio package, or inside a tool search folder (see the `cfs.tools.searchDirectories` setting) | **Read-only: this manifest is part of a package-managed workspace.** | No. |
| Outside every folder of your VS Code workspace | **Read-only: West Manifest is outside of the current workspace.** | Yes. Select **Edit** on the ribbon. The manifest stays editable until you close the editor. |

If you open a manifest from a package or tool search folder as text with **Open west.yml as Text**, the text editor is also read-only.

If the editor shows `Could not sync west.yml:`, it couldn't read or update the manifest. See [Fix manifest errors](#fix-manifest-errors).

### Edit a project revision

On the **Projects** tab, edit the **Revision** field on the project card.

### Resolve a different revision

When a project card shows **Different Revision**, the checked-out revision differs from the manifest. This can happen when you check out a different commit or branch in the project, or change its revision in `west.yml` without running `west update`.

To resolve the mismatch for one project, select an action on its card:

- **Update Manifest:** Sets the project revision in `west.yml` to the full Git commit ID of the checked-out commit. The file remains unsaved so you can review or undo the edit. The button is disabled when the manifest is read-only.
- **Update Project:** Saves any unsaved changes to `west.yml`, then runs `west update <project>` to check out the project revision that the manifest defines. The command times out after 10 minutes.

![A project card showing the Different Revision status badge, with the Update Manifest and Update Project buttons](./images/west-editor-different-revision-dark.png#only-dark)
![A project card showing the Different Revision status badge, with the Update Manifest and Update Project buttons](./images/west-editor-different-revision-light.png#only-light)

To resolve mismatches for all projects, select an action in the out-of-sync warning on the **Projects** tab:

- **Update Manifest:** Does the same as **Update Manifest** on a project card, for every project with a different revision. The changes form a single edit, so one undo reverts them all.
- **Update Projects:** Does the same as **Update Project** on a project card, for every project with a different revision, one at a time. If an update fails, the remaining updates continue.

The warning counts projects with a different revision, modified files, or untracked files. Both actions apply only to projects with a different revision and are disabled when no projects have that status.

!!! note
    Both **Update Manifest** actions also immediately move the Git `manifest-rev` reference of each affected project to its checked-out commit. Undoing the edit to `west.yml` doesn't restore these references.

#### Troubleshoot updates

If an update fails, the project card displays the output from west or Git.

If projects fail during a bulk update, an error message also shows how many failed. Select the chevron icon :material-chevron-down: to list the failed projects, then select a project name to scroll to its card and read the output. Selecting a project name also clears the search and filters.

To close the output or dismiss the error message, select the × icon.

![The out-of-sync warning with the Update Manifest and Update Projects buttons, and an error message reporting that one project failed to update, expanded to list hal_adi](./images/west-editor-update-failed-dark.png#only-dark)
![The out-of-sync warning with the Update Manifest and Update Projects buttons, and an error message reporting that one project failed to update, expanded to list hal_adi](./images/west-editor-update-failed-light.png#only-light)

If a project follows a branch, such as `main`, it can show **Different Revision** even if you haven't changed the project, for example after a failed `west update`. Select **Update Project** to retry the update and refresh the status.

### Add a group to a project

1. On the project card, select the **+** icon (**Add Group**) next to **Groups**.
2. In the **Select a Group** list, which shows the groups in the manifest that the project doesn't have yet, do one of the following:
    - Select a group.
    - Select **Create a Group**, enter a name, and press **Enter** or select the check mark.

To cancel, press **Esc** or select the **×**. A group name can't contain whitespace, commas, or colons, and can't start with `-` or `+`.

### Remove a group from a project

On the project card, select the **×** on a listed group (**Remove group**).

### Remove a project

On the project card, select the trash icon (**Remove project**).

### Set the group filter

On the **Groups** tab, set each group to **Enabled**, **Disabled**, or **None**. For what each option means, see [Groups](#groups).

## Add a project

In the current version, the West Editor doesn't support adding projects. To add one, open `west.yml` as text and add the project entry. The editor then shows the new project as a card. If the manifest is read-only, see [Edit a manifest](#edit-a-manifest).

## Fix manifest errors

The editor shows `Could not sync west.yml:` when it can't read the manifest or can't apply a change to it.

- If `west.yml` isn't valid YAML, or doesn't match the structure that west expects, the editor can't read it and doesn't show the manifest. Select **Open west.yml as Text** to fix the file. The editor updates when you change the file.
- If the editor can't apply a change to the file, the manifest stays on screen and the change isn't saved.
