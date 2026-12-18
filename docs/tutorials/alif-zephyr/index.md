---
description: Getting started with the Alif Ensemble E8 DK-E8 and Balletto B1 DK-B1 on Zephyr using CodeFusion Studio
author: Analog Devices
date: 2026-12-11
---

# Alif Zephyr

This tutorial gets you up and running with Zephyr development on the Alif Ensemble E8 DK-E8 and Balletto B1 DK-B1 kits using CodeFusion Studio. You install the required packages and run the Blinky example to verify your board.

!!! info "Preview"
    Alif support in CodeFusion Studio is a preview, for evaluation and demo purposes only. It isn't ready for production.

## Prerequisites

Before you begin:

1. Install the following packages before you create the workspace:
    - `zephyr_alif` 2.4.0.
    - `zephyr_arm_toolchain` 0.17.0.
    - `alif_setools` 1.112.0. The workspace tasks use the Alif Security Toolkit to flash and erase the board.

    For details on each package, see [Available packages](../../user-guide/installation/package-manager/available-packages.md#alif-projects). For the ways to install packages, see [Package Manager](../../user-guide/installation/package-manager/index.md).

    !!! warning
        The Alif Zephyr SDK needs `zephyr_arm_toolchain` 0.17.0 and doesn't build with a 1.0.x version. If CodeFusion Studio reports missing packages when you open the workspace, install them. See [Install required packages](../../user-guide/installation/package-manager/install-required.md).

2. Install J-Link drivers and configure your CFS J-Link path (`cfs.jlink.path`) to point to the J-Link installation directory — see [Install J-Link drivers](../../user-guide/debugging/debug-drivers/install-jlink-drivers.md).

    !!! tip
        The [:octicons-link-external-24: Alif DK-E8 user guide](https://www.mouser.com/pdfDocs/AUGD0023-Ensemble-E8-DevKit-DK-E8-User-Guide-v10.pdf){:target="_blank"} recommends downloading the latest Segger tools. Alif tested debugging on the DK-E8 with J-Link GDB server V8.88.

3. Install the **Serial Monitor** extension for VS Code. The tutorials use it to view console output. See [VS Code Serial Monitor](../../user-guide/debugging/debug-interface.md#vs-code-serial-monitor).

4. Connect your board — see Connect hardware for the [DK-E8](../../user-guide/debugging/connect-hardware.md#alif-ensemble-e8-dk-e8) or the [DK-B1](../../user-guide/debugging/connect-hardware.md#alif-balletto-b1-dk-b1).

## Tutorials

- [Blinky](blinky.md) — Flash an LED and verify your board (DK-E8 and DK-B1).

For other examples, the workspace creation wizard lists the templates available for your board. Each workspace includes a README with details.

## What else you can do

- **Run AI models on the Ethos NPU.** On Alif processors with an Ethos NPU, compile an int8 TensorFlow Lite model with the Vela backend so that it runs on the NPU.
    - **In VS Code:** Set up the backend in [Manage AI Models](../../user-guide/tools/manage-ai-models.md#configure-vela-backend-settings), or [create a workspace from an AI model](../../user-guide/workspaces/create-workspace-from-ai-model.md).
    - **From the command line:** See [Ethos NPU (Vela backend)](../../user-guide/cfsutil/ai/build.md#ethos-npu-vela-backend).
- **Profile AI models over real-time transfer (RTT).** Capture profiling output through your debugger, with no serial connection.
    - **In VS Code:** [Create a workspace from an AI model](../../user-guide/workspaces/create-workspace-from-ai-model.md), then [deploy and profile it](../../user-guide/workspaces/deploy-and-profile-ai-model.md).
    - **From the command line:** See [Capture traces over RTT](../../user-guide/cfsutil/ai/e2e.md#capture-traces-over-rtt).
- **Analyze crashes with Core Dump Analysis.** Zephyr projects on Alif processors send the core dump to the console output. Save the output to a log file, then analyze it. See [Retrieve and analyze core dumps](../../user-guide/debugging/debug-tools/core-dump-analysis/core-dump-analyze.md#log-output).
- **Analyze a running application with the GDB Toolbox.** The Alif templates include GDB Toolbox scripts, such as **Dump Registers**, that you run while the debugger is paused. See [Using the GDB Toolbox](../../user-guide/debugging/debug-tools/gdb-toolbox/gdb-toolbox.md).
