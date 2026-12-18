---
description: Generate Code in CFS
author: Analog Devices
date: 2026-12-14
---

# Generate Code

The code generation feature allows you to generate configuration code for your project. This includes generating the necessary source files to configure memory allocation, peripheral settings, pin mappings, clock configurations, and other essential system settings.

![Code generation feature](images/generate-code-dark.png#only-dark)
![Code generation feature](images/generate-code-light.png#only-light)

## Prerequisites

Before generating code:

- Ensure you have resolved any configuration errors, such as pin multiplexing conflicts or clock misconfigurations.
- Review the the **Generate AI Models** option to confirm that the AI model files configured for the core will be generated.
- Be aware that generated files will overwrite any existing versions. Back up any manually modified files if needed.

## Generating code files

1. Select the cores you want to generate code for.
1. Click **Generate**.
1. If you have unsaved changes, you will be prompted to save the CFS configuration file (`.cfsconfig`) before generating code.
1. The generated files are saved to your project or workspace according to the selected plugin's configuration.

## Working with generated code

The generated files are added to your project automatically and are built without any configuration changes. What's generated depends on the project:

- **MSDK projects:** Pin and peripheral initialization functions are written to `soc_init.c`. The MSDK startup code calls them, so you don't need to call them yourself.
- **SHARC-FX projects:** Pin and Signal Routing Unit (SRU) initialization functions are written to `src/system/soc_init.c`, and the settings for each peripheral you allocate to its driver configuration header. The `main()` function in the template calls them for you.
- **Zephyr projects:** On processors with [System Planner configuration-tool support](../about/supported-processors.md), pin, clock, and peripheral settings are written to `boards/<board>.overlay`, and the matching Kconfig settings to `boards/<board>.conf`. Zephyr applies both automatically when you build.
- **AI model files:** Written to `src/adi_tflm` for TFLM and Vela backend models, and to `src/adi_cnn` for izer backend models. Regenerating doesn't delete model files you no longer use. To get a clean output, delete these directories before regenerating.
