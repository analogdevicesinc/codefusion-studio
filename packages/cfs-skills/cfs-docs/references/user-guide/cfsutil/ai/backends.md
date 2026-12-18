---
description: List available AI backends using cfsutil ai backends.
author: Analog Devices
date: 2026-12-09
---

# Backends

The `cfsutil ai backends` commands let you inspect available AI backends.

## Backends command

The `cfsutil ai backends list` command lists the AI backends available in your environment, or displays detailed information about a specific backend including its supported hardware and extension fields.

```sh
cfsutil ai backends list [--format text|json] [-n <value>]
```

With `--format json`, output uses the [JSON output envelope](../index.md#json-output-envelope).

!!! example "Sample output"
    ```sh
    izer: ai8x-izer generation for MAX78002 CNN
    tflm: Generation for Tflite-micro run-time
    vela: Arm Vela compiler for Ethos NPU
    ```

### List a specific backend

Use `--name` (`-n`) to display detailed information about a specific backend, including supported hardware targets and available extension fields.

```sh
cfsutil ai backends list --name <backend>
```

!!! example
    ```sh
    cfsutil ai backends list --name tflm
    cfsutil ai backends list --name izer
    cfsutil ai backends list --name vela
    ```

!!! example "Output in JSON format"
    ```sh
    cfsutil ai backends list --format json
    ```

!!! example "Sample output — izer backend"
    ```sh
    izer: ai8x-izer generation for MAX78002 CNN
        Model Formats: .pth.tar
        Advanced Tool Support: false
    Supported hardware:
        SoC: max78002, Core: CM4, Acc: CNN, Firmware: msdk
    Extension fields:
        Softmax: Enable softmax layer generation
          Type: boolean, Default: true.
        Timer: Inference timer
          Type: enum, Default: 0.
        Prefix: Test name prefix
          Type: string, Default: undefined.
        AvgPoolRounding: Round average pooling results
          Type: boolean, Default: true.
        ClockDivider: CNN Clock divider
          Type: enum, Default: 1.
        InputShape: Input shape
          Type: string, Default: undefined.
        Fifo: Use FIFO
          Type: boolean, Default: true.
        NetworkConfig: Network Configuration File
          Type: File, Default: undefined.
    ```

    For how to install and use the `izer` backend, see [CNN accelerator (Izer backend)](build.md#cnn-accelerator-izer-backend).

!!! example "Sample output — vela backend"
    ```sh
    vela: Arm Vela compiler for Ethos NPU
        Model Formats: .tflite
        Advanced Tool Support: false
    Supported hardware:
        SoC: ae822fa0e5597ls0, Core: M55_HP, Acc: NPU_HP
        SoC: ae822fa0e5597ls0, Core: M55_HE, Acc: NPU_HE
        SoC: ae822fa0e5597ls0, Core: M55_HE, Acc: NPU_HG
        SoC: ae822fa0e5597ls0, Core: M55_HP, Acc: NPU_HG
        SoC: ae822fa0e5597ls0, Core: A32, Acc: NPU_HG
        SoC: ae402fa0e5597le0, Core: M55_HP, Acc: NPU_HP
        SoC: ae402fa0e5597le0, Core: M55_HE, Acc: NPU_HE
        SoC: ae402fa0e5597le0, Core: M55_HE, Acc: NPU_HG
        SoC: ae402fa0e5597le0, Core: M55_HP, Acc: NPU_HG
        SoC: ab1c1f4m51820ph0, Core: M55_HE, Acc: NPU_HE
    Extension fields:
        Optimise: Optimization strategy
          Type: enum, Default: Performance.
        Section: Memory section for data
          Type: string, Default: undefined.
        Symbol: Symbol for data
          Type: string, Default: undefined.
        ArenaSize: Arena size for model
          Type: integer, Default: undefined.
        ArenaSection: Memory section for arena
          Type: string, Default: undefined.
        DatasetSection: Memory section for dataset
          Type: string, Default: undefined.
        Dataset: Dataset File
          Type: File, Default: undefined.
    ```

    For how to use the `vela` backend, see [Ethos NPU (Vela backend)](build.md#ethos-npu-vela-backend).

!!! note "Listing supported targets"
    To see the full list of supported SoCs and cores, use [`cfsutil socs list`](../socs.md).
