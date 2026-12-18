---
description: Add, list, update, and remove AI models within a workspace using cfsutil ai model commands.
author: Analog Devices
date: 2026-12-09
---
<!-- markdownlint-disable MD024 -->

# Model management

The `cfsutil ai model` commands let you manage AI models within a workspace. Use these commands to add new models, list configured models, update model properties, and remove models from a workspace.

## Add command

Adds a model to a workspace. The command adds a new entry to the `AIModels` array in the `.cfsconfig` file. For example, adding a TFLM model targeting `CM4` produces an entry like:

```json
{
  "Name": "hello_world_f32",
  "Files": {
    "Model": "path/to/hello_world_f32.tflite"
  },
  "Target": {
    "Core": "CM4"
  },
  "Backend": {
    "Name": "tflm",
    "Extensions": {}
  },
  "Enabled": true
}
```

The model name is derived from the file name. The backend is inferred from `--core`, `--acc`, and the file extension of `--model`. Only backends that support the model format are considered.

!!! note
    The name is taken from the model file name (without extension) and must not exceed 64 characters. If the derived name is longer, rename the model file to a shorter name.

!!! note "Identifier collisions"
    `cfsutil ai model add` and `cfsutil ai model update` normalize and compare both `Name` and `Symbol` (when set) for every model. They reject a model when either value collides case-insensitively with either value from another model in the same workspace. Run `cfsutil ai model list --verbose` to review existing values, then select unique `Name` and `Symbol` values.

!!! note "Paths and URLs are stored as provided"
    `cfsutil ai model add` stores the `--model`, `--dataset`, and `--network-config` values in the `.cfsconfig` file as provided, not resolved to absolute paths. `cfsutil ai model update` does the same for `model`, `dataset`, and `networkconfig` values passed through `--set`. Enter relative paths relative to the workspace root, and run both commands from the workspace root because `cfsutil ai build` resolves relative paths from there.

```sh
cfsutil ai model add --core <value> -m <value> [--format text|json] [-w <value>] [--config <value>] [--dataset <value>] [-a <value>] [--network-config <value>] [-e <value>...] [--ignore-cache]
```

### Required flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--model` | `-m` | Path or URL to the model file. |
| `--config` or `--workspace` | | One must be provided. `--config` takes precedence over `--workspace` if both are given. |
| `--core` | | Target core (for example, `CM4`, `CM33`). |

!!! example
    ```sh
    cfsutil ai model add --config .cfs/max32690.cfsconfig --core CM4 --model path/to/model.tflite
    ```

!!! example "Sample output"
    ```sh
    Model 'model' added successfully.
    ```

### JSON output

With `--format json`, the command returns the [JSON output envelope](../index.md#json-output-envelope). `data.added` is `true` and `data.model` is the model entry written to the `.cfsconfig` file. If adding the model disables another model because the maximum number of active models for the backend is exceeded, `warnings` in the envelope lists the disabled models.

```json
{
  "ok": true,
  "command": "ai model add",
  "data": {
    "added": true,
    "model": {
      "Name": "model",
      "Target": { "Core": "CM4" },
      "Enabled": true,
      "Files": { "Model": "path/to/model.tflite" },
      "Backend": { "Name": "tflm", "Extensions": {} },
      "OutDir": "."
    }
  },
  "warnings": []
}
```

!!! note "C/C++ build compatibility"
    For TFLM models, `cfsutil ai build` generates C++ source and header files (`.cpp`, `.hpp`). If your project uses a non-AI template with `main.c`, you may see compiler warnings when integrating the generated files. Replace `main.c` with `main.cpp` or use a C++ wrapper.

### Optional flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--acc` | `-a` | Target accelerator, for example an Ethos NPU name such as `NPU_HE`. See [Target an accelerator](./build.md#target-an-accelerator). |
| `--extension` | `-e` | Backend-specific fields as `key=value` pairs. Can be repeated. For example, for `tflm`: `-e Symbol=my_model -e Section=.data`. Use [`cfsutil ai backends list --name <backend>`](./backends.md#list-a-specific-backend) to see available extension fields for a given backend. |
| `--dataset` | | Path or URL to a sample input dataset in binary format. The build embeds the dataset in the generated code so you can test the model. |
| `--ignore-cache` | | Bypass the cache and fetch the latest remote files. |
| `--network-config` | | Path or URL to the Izer network configuration YAML. Required for `izer` backends. |
| `--format` | `-f` | Output format: `text` (default) or `json`. JSON output uses the [JSON output envelope](../index.md#json-output-envelope). |

!!! note
    For reference on how to train PyTorch models compatible with MAX78002, see the open-source [:octicons-link-external-24: ai8x-synthesis repository](https://github.com/analogdevicesinc/ai8x-synthesis){:target="_blank"}.

!!! example "Add a TFLM model with custom symbol and memory section"
    ```sh
    cfsutil ai model add \
        --config .cfs/max32690.cfsconfig \
        --core CM4 \
        --model path/to/hello_world_f32.tflite \
        -e Symbol=hello_world_model \
        -e Section=.data
    ```

!!! example "Add an izer model for MAX78002 with network config"
    `--acc CNN` selects the izer backend, which activates `--network-config`. Both `--model` and `--network-config` accept local paths or URLs. The izer backend isn't installed with CodeFusion Studio; see [Install the Izer backend](build.md#install-the-izer-backend).

    ```sh
    cfsutil ai model add \
        --config .cfs/max78002.cfsconfig \
        --core CM4 \
        --acc CNN \
        --model path/to/model.pth.tar \
        --network-config path/to/network.yaml \
        -e Softmax=true
    ```

    !!! warning
        If `--acc CNN` is omitted, the model is treated as a `tflm` model and `--network-config` is silently ignored.

!!! example "Add a model for an Alif Ethos NPU"
    `model add` has no `--backend` flag, so `--acc` with an NPU name selects the backend: Vela for a `.tflite` model. This example adds a model to the Cortex-M55 HE core of the Balletto B1, which uses the Ethos-U55 NPU (`NPU_HE`).

    ```sh
    cfsutil ai model add \
        --config .cfs/ab1c1f4m51820ph0-fbga.cfsconfig \
        --core M55_HE \
        --acc NPU_HE \
        --model path/to/model.tflite
    ```

    !!! warning
        If `--acc` is omitted, a `.tflite` model uses the `tflm` backend and runs on the CPU instead of the NPU.

## List command

Lists the AI models configured in a workspace. Use `--core` to filter by a specific core, or `--verbose` to show full model details.

```sh
cfsutil ai model list [--format text|json] [-v | -q] [-w <value>] [--config <value>] [-c <value>]
```

### Required flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--config` or `--workspace` | | One must be provided. `--config` takes precedence over `--workspace` if both are given. |

### Optional flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--core` | `-c` | Filter models by target core. |
| `--format` | `-f` | Output format: `text` (default) or `json`. JSON output uses the [JSON output envelope](../index.md#json-output-envelope). |
| `--verbose` | `-v` | Show file name, backend, and extension details for each model. Mutually exclusive with `--quiet`. |
| `--quiet` | `-q` | Suppress non-error output. Mutually exclusive with `--verbose`. |

!!! example
    ```sh
    cfsutil ai model list --config .cfs/max32690-tqfn.cfsconfig
    cfsutil ai model list --config .cfs/max32690-tqfn.cfsconfig --core CM4 --verbose
    ```

!!! example "Sample output (verbose)"
    ```sh
    CM4:
      Hello World Float 32
        Backend: tflm
        Files:
          Model: ./m4/hello_world_f32.tflite
        Extensions:
          Symbol: hello_world_model_f32
          Section: .data
        Enabled: true
    ```

### JSON output

With `--format json`, the command returns the [JSON output envelope](../index.md#json-output-envelope). `data.models` is the list of model entries from the `.cfsconfig` file, in the same shape as the `AIModels` entries. The list is empty when no models match.

```json
{
  "ok": true,
  "command": "ai model list",
  "data": {
    "models": [
      {
        "Name": "hello_world_f32",
        "Target": { "Core": "CM4" },
        "Enabled": true,
        "Files": { "Model": "./m4/hello_world_f32.tflite" },
        "Backend": { "Name": "tflm", "Extensions": {} }
      }
    ]
  },
  "warnings": []
}
```

## Remove command

Removes a model from a workspace by name. The command deletes the corresponding entry from the `AIModels` array in the `.cfsconfig` file.

```sh
cfsutil ai model remove --name <value> [--format text|json] [-w <value>] [--config <value>]
```

### Required flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--name` | | Name of the model to remove. Use quotes if the name contains spaces, for example `--name "Hello World Float 32"`. |
| `--config` or `--workspace` | | One must be provided. `--config` takes precedence over `--workspace` if both are given. |

### Optional flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--format` | `-f` | Output format: `text` (default) or `json`. JSON output uses the [JSON output envelope](../index.md#json-output-envelope). |

!!! example
    ```sh
    cfsutil ai model remove --name hello_world_f32 --config .cfs/max32690-tqfn.cfsconfig
    ```

### JSON output

With `--format json`, the command returns the [JSON output envelope](../index.md#json-output-envelope). `data.removed` is `true` and `data.name` is the name of the removed model.

```json
{
  "ok": true,
  "command": "ai model remove",
  "data": { "removed": true, "name": "hello_world_f32" },
  "warnings": []
}
```

## Update command

Updates properties of an existing model in a workspace. Use `--set key=value` to specify the fields to change. The `--set` flag can be repeated to update multiple fields in one command.

```sh
cfsutil ai model update --name <value> --set <value>... [--format text|json] [-w <value>] [--config <value>] [-c <value>] [--ignore-cache]
```

### Required flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--name` | | Name of the model to update. Use quotes if the name contains spaces, for example `--name "Hello World Float 32"`. |
| `--set` | | Field to update as `key=value`. Can be repeated. |
| `--config` or `--workspace` | | One must be provided. `--config` takes precedence over `--workspace` if both are given. |

### Optional flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--core` | `-c` | Target core. |
| `--ignore-cache` | | Bypass the cache and fetch the latest remote files. |
| `--format` | `-f` | Output format: `text` (default) or `json`. JSON output uses the [JSON output envelope](../index.md#json-output-envelope). |

### Updatable fields

#### Core fields

| Key | Description |
| --- | ----------- |
| `enabled` | Enable or disable the model (`true` or `false`). |
| `model` | Replace the model file path or URL. Stored as provided; see [Paths and URLs are stored as provided](#add-command). |
| `name` | Rename the model. Must not exceed 64 characters. See [Identifier collisions](#add-command) for name and Symbol uniqueness rules. |

!!! example "Update core fields"
    ```sh
    cfsutil ai model update --config .cfs/max32690-tqfn.cfsconfig --name hello_world_f32 --set name=hello_world_renamed
    cfsutil ai model update --config .cfs/max32690-tqfn.cfsconfig --name hello_world_f32 --set model=path/to/new_model.tflite
    cfsutil ai model update --config .cfs/max32690-tqfn.cfsconfig --name hello_world_f32 --set enabled=false
    ```

#### tflm extension fields

| Key | Description |
| --- | ----------- |
| `ArenaSection` | Memory section for the arena. |
| `ArenaSize` | Arena size for the model. |
| `Dataset` | Dataset file path or URL. Stored as provided; see [Paths and URLs are stored as provided](#add-command). |
| `DatasetSection` | Memory section for the dataset. |
| `Section` | Memory section for model data. |
| `Symbol` | Symbol name for model data. |

!!! example "Update tflm extension fields"

    ```sh
    cfsutil ai model update --config .cfs/max32690-tqfn.cfsconfig --name hello_world_f32 --set Symbol=hello_world_model --set Section=.data
    ```

#### vela extension fields

Vela models have the same extension fields as [tflm](#tflm-extension-fields), plus:

| Key | Description |
| --- | ----------- |
| `Optimise` | Optimization strategy: `Performance` (default) or `Size`. |

!!! example "Update vela extension fields"
    ```sh
    cfsutil ai model update --config .cfs/ae822fa0e5597ls0-fbga.cfsconfig --name hello_world_i8 --set Optimise=Size
    ```

#### izer extension fields

| Key | Description |
| --- | ----------- |
| `AvgPoolRounding` | Round average pooling results. |
| `ClockDivider` | CNN clock divider. |
| `Fifo` | Use FIFO. |
| `InputShape` | Input shape. |
| `Prefix` | Test name prefix. |
| `NetworkConfig` | Izer network configuration path or URL. Stored as provided; see [Paths and URLs are stored as provided](#add-command). |
| `Softmax` | Enable softmax layer generation. |
| `Timer` | Inference timer. |

!!! example "Update izer extension fields"
    ```sh
    cfsutil ai model update --config .cfs/max78002-csbga.cfsconfig --name cats-dogs --set Softmax=true --set ClockDivider=4
    ```

!!! tip
    Use [`cfsutil ai backends list --name <backend>`](./backends.md#list-a-specific-backend) to see all available extension fields for a given backend.

### JSON output

With `--format json`, the command returns the [JSON output envelope](../index.md#json-output-envelope). `data.updated` is `true` and `data.name` is the model name after the update, which is the new name if you renamed the model. If the update disables another model because the maximum number of active models for the backend is exceeded, `warnings` in the envelope lists the disabled models.

```json
{
  "ok": true,
  "command": "ai model update",
  "data": { "updated": true, "name": "hello_world_renamed" },
  "warnings": []
}
```
