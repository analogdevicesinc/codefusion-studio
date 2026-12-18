---
description: Run the full AI model workflow from compatibility check to flash and capture using cfsutil ai e2e.
author: Analog Devices
date: 2026-12-09
---

# End-to-end workflow

The `cfsutil ai e2e` command runs the full workflow for deploying and testing an AI model on a target board in a single command: compatibility check, workspace creation, build, flash, and capture of the trace output over a serial port or RTT (Real-Time Transfer).

```sh
cfsutil ai e2e --soc <value> --board <value> --model <value> --debugger <value> [--port <value>] [-v | -q] [--core <value>] [--dataset <value>] [-o <value>] [--name <value>] [--skip-compat] [--run-profiler] [-x <value>...] [--timeout <value>] [--no-create-reports]
```

## What happens during the workflow

Before running any workflow step, `cfsutil ai e2e` verifies that `--soc` matches a known SoC. The command fails immediately if the check doesn't pass. The workspace decides how the board outputs its traces: over a serial port (UART or JTAG) or over RTT. Before capturing over a serial port, the command also verifies that `--port` matches a currently detected serial port.

When you run `cfsutil ai e2e`, the following steps run in sequence:

1. **Compatibility check** — Runs [`cfsutil ai compat`](./compat.md) against the target SoC and core (passing `--dataset` through when provided), unless `--skip-compat` is set. If the model isn't compatible, `cfsutil ai e2e` stops here; rerun with `--skip-compat` to bypass the check.
2. **Profiling (optional)** — Runs [`cfsutil ai profile`](./profile.md) and writes a `.cfsreport` file at `<output>/<name>.cfsreport` when `--run-profiler` is set.
3. **Workspace creation** — Runs [`cfsutil ai workspace create`](./workspace.md) to generate a workspace with the model integrated and an initial build performed.
4. **Flash and capture** — Looks up the flash-and-run task for the specified `--debugger` in the hardware profiling data of the new workspace. It flashes the built firmware with [`cfsutil tasks run`](../tasks.md#run-a-task) and captures the trace output. For serial output, it captures from the `--port` serial port. For RTT output, it reads the RTT telnet server of the J-Link GDB server on `127.0.0.1`, using the RTT port from the hardware profiling data of the workspace. The command fails if the workspace has no task for the requested debugger.
5. **Report creation** — Runs [`cfsutil convert`](../convert.md) on each TEF trace file produced by the capture to create CodeFusion Studio reports. This step is skipped when you set `--no-create-reports` or when the workspace outputs text traces. If the capture produced no TEF traces, the command warns that no reports were created.

## Create a workspace and test on hardware

To run the full workflow, you must provide:

- The target hardware configuration: SoC with `--soc`, board with `--board`, and (optionally) core with `--core`
- The model file path or URL with `--model` (or `-m`)
- The debugger to use with `--debugger` (or `-d`): `JLink` or `CMSIS-DAP`
- The serial port to capture from with `--port`, unless the workspace outputs its traces over RTT

!!! note
    With a J-Link debugger, set `cfs.jlink.path` to your J-Link installation directory in the `cfsutil` `config.json` file before you run the command, because `cfsutil` doesn't read your VS Code user settings. See [Configuration file location](../tasks.md#configuration-file-location).

```sh
cfsutil ai e2e \
    --soc <soc> \
    --board <board> \
    --model <path/to/model_file> \
    --debugger <debugger> \
    --port <port>
```

!!! example
    ```sh
    cfsutil ai e2e --soc MAX32690 --board EvKit_V1 --model model.tflite --debugger JLink --port /dev/ttyUSB0
    ```

If the workspace outputs its traces over serial and `--port` is missing or doesn't match an available serial port, the command fails. In the second case, it lists the ports it detected. Run [`cfsutil port list`](../port.md) to check available ports beforehand.

### Capture traces over RTT

When the workspace outputs its traces over RTT, omit `--port`. The command captures the output through the RTT telnet server of the J-Link GDB server. If you pass `--port`, the command warns that the flag is ignored.

If `cfs.jlink.path` isn't set, the board is flashed but the command captures no output.

!!! example
    ```sh
    cfsutil ai e2e --soc AE822FA0E5597LS0 --board DevKit-E8 --core M55_HP --model model.tflite --debugger JLink
    ```

## Flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--board` | | (required) Board name. |
| `--core` | `-c` | Target core. Inferred automatically when exactly one core in the SoC supports AI. |
| `--create-reports` | | Convert the captured TEF traces into CodeFusion Studio reports. Enabled by default. Use `--no-create-reports` to skip. Supported only by workspaces that output CTF traces. |
| `--dataset` | | Path or URL to the sample dataset for the model. |
| `--debugger` | `-d` | (required) Debugger to use for flash and run after build: `JLink` or `CMSIS-DAP`. |
| `--format` | `-f` | Output format. Only `text` is supported; `--format json` fails with an error. Default is `text`. |
| `--model` | `-m` | (required) Path or URL to the model file. |
| `--name` | | Name for the new workspace. Defaults to `ws.<soc>.<core>.<timestamp>`. |
| `--output` | `-o` | Output path for the new workspace, excluding the workspace name. Default is the current directory. |
| `--port` | | Serial port name (for example, `COM3` or `/dev/ttyUSB0`). Required unless the workspace outputs its traces over RTT, in which case the command ignores it. |
| `--quiet` | `-q` | Suppress non-error output, including warnings, from every step of the workflow. Errors are still shown. Mutually exclusive with `--verbose`. |
| `--run-profiler` | | Run static profiling analysis and write a `.cfsreport` file. |
| `--search-path` | `-x` | Additional search path for templates and data models. Can be used multiple times. |
| `--skip-compat` | | Skip the model compatibility check. |
| `--soc` | `-s` | (required) SoC name. |
| `--timeout` | | Stop the capture automatically after the specified number of seconds. Default is 20 seconds. Set it to `0` to capture until you stop it manually. |
| `--verbose` | `-v` | Enable verbose mode. Mutually exclusive with `--quiet`. |

!!! tip
    Run [`cfsutil socs list`](../socs.md#list) to list available SoCs. Then run `cfsutil socs info <SOC> --boards --cores` to list the boards and cores for a target SoC.

!!! warning
    Skipping the compatibility check with `--skip-compat` may result in build errors or runtime failures if the model is not compatible with the target hardware.
