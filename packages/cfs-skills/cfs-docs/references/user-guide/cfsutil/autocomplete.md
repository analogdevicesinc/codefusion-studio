---
description: Set up shell autocomplete for the CFSUtil command line utility in bash, zsh, and PowerShell
author: Analog Devices
date: 2026-11-12
---

# Autocomplete

Shell autocomplete (also called tab completion) lets you press Tab to complete `cfsutil` commands and flags in your terminal. It helps you find commands faster and avoid typing mistakes.

Autocomplete works in the following shells:

- bash
- zsh
- PowerShell 7 or later

Setup is manual. You run `cfsutil autocomplete` to get the instructions for your shell, follow them once, and then use Tab in every new terminal session.

!!! note
    Autocomplete works for both `cfsutil` and its alias `cfs`.

## Prerequisites

Autocomplete applies to the command name you enter, so the `cfsutil` command must be available on your `PATH`. The CFS Terminal adds it automatically. In any other terminal, add the directory that contains `cfsutil` to your `PATH`. For the location of the executable, see [Accessing CFSUtil](index.md#accessing-cfsutil).

!!! note
    Autocomplete doesn't change how any other `cfsutil` command works.

## Show the setup instructions

`cfsutil autocomplete [<shell>] [-r|--refresh-cache]`

Builds the autocomplete cache and shows the setup instructions for a shell.

| Argument | Description |
| --- | --- |
| `<shell>` | The shell to show instructions for: `bash`, `zsh`, or `powershell`. If omitted, CFSUtil uses your current shell. |

| Flag | Description |
| --- | --- |
| `-r, --refresh-cache` | Rebuild the autocomplete cache without showing the setup instructions. |

If your shell isn't supported, the command shows a message that lists the supported shells.

!!! example
    ```sh
    cfsutil autocomplete
    cfsutil autocomplete bash
    cfsutil autocomplete zsh
    cfsutil autocomplete powershell
    ```

## Set up autocomplete

Follow the steps for your shell. You only need to do this once.

### bash

1. Add the autocomplete setup to your bash configuration file and load it:

    ```sh
    printf '%s\n' "$(cfsutil autocomplete script bash)" >> ~/.bashrc; source ~/.bashrc
    ```

    If your terminal starts as a login shell, update `~/.bash_profile` or `~/.profile` instead. For example:

    ```sh
    printf '%s\n' "$(cfsutil autocomplete script bash)" >> ~/.bash_profile; source ~/.bash_profile
    ```

2. Try it out. For example, enter `cfsutil` and press Tab twice.

### zsh

1. Add the autocomplete setup to your zsh configuration file and load it:

    ```sh
    printf '%s\n' "$(cfsutil autocomplete script zsh)" >> ~/.zshrc; source ~/.zshrc
    ```

2. (Optional) Check for permission conflicts that can stop zsh from loading completions:

    ```sh
    compaudit -D
    ```

3. Try it out. For example, enter `cfsutil` and press Tab.

### PowerShell

!!! warning
    Autocomplete for PowerShell requires PowerShell 7 or later (`pwsh`). Windows PowerShell 5.1, which is installed on Windows by default, isn't supported. `cfsutil autocomplete` can't detect your PowerShell version, so it shows this requirement as a warning every time you request the PowerShell instructions. If you set up autocomplete in Windows PowerShell 5.1, see [Remove autocomplete from Windows PowerShell 5.1](#remove-autocomplete-from-windows-powershell-51).

1. Check your PowerShell version:

    ```powershell
    $PSVersionTable.PSVersion
    ```

    The `Major` value must be 7 or higher. If it's lower, install PowerShell 7 and open it as `pwsh`, and then continue in that terminal.

2. Create the folder of your PowerShell profile if it doesn't exist, add the autocomplete setup to the profile, and load it:

    ```powershell
    New-Item -Type Directory -Path (Split-Path -Parent $PROFILE) -ErrorAction SilentlyContinue
    Add-Content -Path $PROFILE -Value (Invoke-Expression -Command "cfsutil autocomplete script powershell"); . $PROFILE
    ```

3. (Optional) To list all matching completions below the command line, run:

    ```powershell
    Set-PSReadlineKeyHandler -Key Tab -Function MenuComplete
    ```

4. Try it out. For example, enter `cfsutil` and press Tab.

## Use autocomplete

After setup, Tab completes the command line in the following ways:

| You enter                            | Result                                                                  |
|--------------------------------------|-------------------------------------------------------------------------|
| `cfsutil so` and press Tab           | Completes the command name, or lists the commands that start with `so`. |
| `cfsutil` and press Tab              | Lists the available top-level commands. In bash, press Tab twice.       |
| `cfsutil socs list --` and press Tab | Lists the flags of the command.                                         |
| `cfsutil zzz` and press Tab          | Inserts nothing and shows no error, because no command matches.         |

!!! example
    ```sh
    cfsutil socs <TAB>
    cfsutil socs list --<TAB>
    ```

## Refresh the autocomplete cache

Autocomplete uses a cache that CFSUtil builds when you run `cfsutil autocomplete`. The cache doesn't update on its own. After a CodeFusion Studio update adds or removes commands or flags, refresh the cache so completion reflects the current commands:

```sh
cfsutil autocomplete --refresh-cache
```

Open a new terminal session afterward to load the refreshed cache.

The cache is stored in your user cache directory, in the `cfsutil` folder:

- **Windows:** `%LOCALAPPDATA%\cfsutil`
- **macOS:** `~/Library/Caches/cfsutil`
- **Linux:** `~/.cache/cfsutil` (or `$XDG_CACHE_HOME/cfsutil`, if set)

## Remove autocomplete from Windows PowerShell 5.1

If you followed the PowerShell setup in Windows PowerShell 5.1, PowerShell can't load the completion script. It shows an error each time it starts, because the setup added a line to your profile that loads the script.

To fix it:

1. In Windows PowerShell 5.1, open your profile in an editor:

    ```powershell
    notepad $PROFILE
    ```

2. Delete the line that starts with a period and points to a file named `cfsutil.ps1` in the `autocomplete\functions\powershell` folder of your `cfsutil` cache. For the location of the cache, see [Refresh the autocomplete cache](#refresh-the-autocomplete-cache).
3. Save the file and start a new PowerShell session.

To use autocomplete on Windows, set it up in PowerShell 7 instead. Its profile is a separate file, so the line in your Windows PowerShell 5.1 profile doesn't affect it.
