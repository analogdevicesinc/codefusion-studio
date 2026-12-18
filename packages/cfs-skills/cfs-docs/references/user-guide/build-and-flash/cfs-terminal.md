---
description: The CFS Terminal
author: Analog Devices
date: 2026-12-10
---

# CFS Terminal

CodeFusion Studio (CFS) provides a custom terminal called the CFS Terminal.

The CFS Terminal is the default terminal in CodeFusion Studio. Most IDE tasks, such as building, flashing, and managing workspaces, have equivalent `cfsutil` (or `cfs`) commands that you can run in the CFS Terminal. For more information, see the [CFS Command Line Utility](../cfsutil/index.md) documentation.

The CFS Terminal automatically adds CodeFusion Studio tools to your `PATH`, including `cfsutil`, Zephyr's `west`, and the bundled Python interpreter.

The underlying shell depends on your host operating system:

- `cmd` on Windows
- `zsh` on macOS
- `bash` on Linux

!!! note "Installing Python packages"
    The bundled Python environment doesn't support installing additional packages directly. Running `pip install` produces an `externally-managed-environment` error. To install additional Python packages, first create a virtual environment with `python -m venv <dir>` and activate it.

## Launch new terminal

1. Open the terminal:

    - On macOS/Linux, select **Terminal > New Terminal**.
    - On Windows, select **View > Terminal**.
    - Use the ``Ctrl + Shift + ` `` keyboard shortcut.

2. In the terminal panel, click the dropdown arrow next to the **+** icon in the top right corner.

3. Choose **CFS Terminal** from the list.

    ![New CFS Terminal](./images/terminal-new-dark.png#only-dark)  
    ![New CFS Terminal](./images/terminal-new-light.png#only-light)

4. Run `cfsutil` in the terminal to confirm it's working correctly.

## Clear the terminal

Click on the **Views and More Actions...** menu (...) in the top right corner of the terminal window and select **Clear Terminal**.

## Copy and Paste in the terminal

To copy text from the terminal, select the text, and right-clicking on the selected text. Keyboard shortcut: **CONTROL+C** (**COMMAND+C** on Mac).

To paste text into the terminal, right-click in the desired location, or press `Ctrl+V` on Windows, `Ctrl+Shift+V` on Linux, or `Command+V` on macOS.

## Next steps

See [Zephyr RTOS projects](zephyr.md) for examples of using the CFS Terminal with `west build` commands.
