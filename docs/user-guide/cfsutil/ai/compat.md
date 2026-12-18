---
description: Check model compatibility with a target SoC and core using cfsutil ai compat.
author: Analog Devices
date: 2026-12-09
---

# Compat

The `cfsutil ai compat` command checks whether a machine learning model can run on a supported processor. It validates operator support, memory constraints, and data type compatibility on the selected target. To resolve issues, you may need to replace unsupported operators, apply memory optimizations, or convert unsupported data types. After applying changes, re-run the command to confirm compatibility.

!!! note
    This is an early version of the reporting feature, and it may evolve in future releases. Only TFLM backend models are supported. Vela and izer backend models aren't supported for reporting.

!!! tip
    The analyzer logic is located in [:octicons-link-external-24: `analyze_compatibility.py`](https://github.com/analogdevicesinc/codefusion-studio/tree/main/cfs-ai/packages){:target="_blank"}. This script can be adapted or extended to suit your own use cases.

```sh
cfsutil ai compat [--format text|json] [-s <value>] [-p <value>] [-c <value>] [-a <value>] [-m <value>] [-d <value>] [--report-file <value>] [-x <value>...] [--ignore-cache]
```

To run the `cfsutil ai compat` command, you must provide:

- The model path with `--model` (or `-m`)
- The target SoC with `--soc` (or `-s`)

`--core` is optional for SoCs with a single AI-capable core — it is inferred automatically.

```sh
cfsutil ai compat --soc <soc> --model <path/to/model_file>
```

!!! tip
    If the SoC has exactly one AI-capable core, `--core` is inferred automatically. If the SoC has multiple cores but only one supports AI, it is still inferred — but a warning is shown confirming which core was selected. If multiple AI-capable cores are available, you must specify `--core`. Run [`cfsutil socs info <soc> --cores`](../socs.md) to see available cores for a given SoC.

!!! example
    ```sh
    # --core inferred (MAX32657 has one AI-capable core)
    cfsutil ai compat --soc MAX32657 --model model.tflite

    # --core required (ADSP-SC835 has two AI-capable cores)
    cfsutil ai compat --soc ADSP-SC835 --core FX --model model.tflite
    ```

## Flags

| Flag | Short | Description |
| ---- | ----- | ----------- |
| `--acc` | `-a` | Target accelerator. |
| `--core` | `-c` | Target core (optional when only one AI-capable core exists for the SoC — inferred automatically). |
| `--dataset` | `-d` | Path or URL to the dataset file to use for compatibility analysis. |
| `--model` | `-m` | Path or URL to the model file. |
| `--package` | `-p` | SoC package. |
| `--soc` | `-s` | Target SoC. |
| `--search-path` | `-x` | Additional search path for templates and data models. Can be repeated. |
| `--ignore-cache` | | Bypass cache and fetch latest remote files. |
| `--format` | `-f` | Output format: `text` (default) or `json`. JSON output uses the [JSON output envelope](../index.md#json-output-envelope). `ok` reports whether the command ran, not whether the model is compatible. Check `data` for the result. |
| `--report-file` | | Path to output JSON report file. |
| `--verbose` | `-v` | Show detailed information for each issue, grouped by category. |

!!! example "Check compatibility for a specific SoC package variant"
    ```sh
    cfsutil ai compat --soc MAX32690 --core CM4 --package WLP --model model.tflite
    ```

!!! example "Show detailed output"
    ```sh
    cfsutil ai compat --soc MAX32690 --core CM4 --model model.tflite --verbose
    ```

!!! example "Output in JSON format"
    ```sh
    cfsutil ai compat --soc MAX32690 --core CM4 --model model.tflite --format json
    ```

## Understanding the compatibility report output

The Compatibility Analyzer report checks whether your model fits the target hardware by evaluating three categories:

- Memory constraint issues — flash/RAM overflows.
- Operator compatibility issues — Unsupported operators and suggested alternatives.
- Data type compatibility issues — Unsupported data types.

If the model has no issues, the command reports `Model compatibility checks pass.`

!!! info "Report formats"
    The sample outputs show the default terminal output. For severity, suggested alternatives, and optimization details, refer to [Verbose output](#verbose-output). Use the `--report-file` flag to generate machine-readable JSON output for programmatic analysis or integration with other tools.

### Memory constraint issues

Memory constraint issues occur when the model exceeds the flash or RAM limits defined in the hardware profile. These are reported as `CRITICAL` or `WARNING` in the analyzer output. In CFS, they do not block code generation, but they may appear as errors in the report to indicate that the generated model is unlikely to run correctly on hardware.

#### How to read the output

Memory issues are reported in the terminal using the following structure:
`ISSUE_IDENTIFIER – MEMORY_SCOPE`

Where:

- **ISSUE_IDENTIFIER** identifies the type of memory constraint.
- **MEMORY_SCOPE** indicates whether the issue applies to flash, RAM, or both.

#### Memory issue identifiers

| Memory issue | Meaning |
| ------------ | ------- |
| `model_storage_memory_overflow – flash_and_ram` | Model exceeds both flash and RAM |
| `model_storage_flash_overflow – flash` | Exceeds flash, but fits in RAM |
| `model_storage_ram_overflow – ram` | Exceeds RAM, but fits in flash |
| `ram_memory_overflow – ram` | Peak runtime RAM usage exceeds limit |

!!! example "Sample output"

    ```sh
    Model incompatible - (1) issues identified:

    Memory issue: model_storage_memory_overflow - flash_and_ram memory

    Run with -v flag for detailed information.
    ```

#### How to fix memory constraint issues

- Apply quantization. Refer to the [:octicons-link-external-24: TensorFlow Lite post-training quantization guide](https://tensorflow.org/lite/performance/post_training_quantization){:target="_blank"} for details.
- Use weight pruning. Refer to the [:octicons-link-external-24: TensorFlow Model Optimization documentation](https://tensorflow.org/model_optimization){:target="_blank"} for details.
- Optimize the model architecture. Redesign the model to use more hardware-efficient layers or data flows (for example, replacing standard convolutions with depthwise separable convolutions).
- Reduce model complexity. Refer to the [:octicons-link-external-24: TensorFlow Model Optimization documentation](https://tensorflow.org/model_optimization){:target="_blank"} for details.
- For runtime-only RAM issues: lower batch size, enable layer fusion, or optimize tensor life.

### Operator compatibility issues

Operator compatibility issues indicate that a model layer uses an operator not supported by the target implementation. Code generation should not proceed until the operator has been replaced.

#### How to read the operator issues output

Operator issues are reported in the terminal using the following structure:
`Unsupported operator: OPERATOR in Layer(s) <index>`

Where:

- **OPERATOR** is the unsupported operator name.
- **Layer(s)** indicates where the operator appears in the model graph.

#### Operator issue fields

| Field | Description |
| ----- | ----------- |
| Operation | Operator name from the model. For example, `MEAN`, `CONV_2D`, `SOFTMAX`. |
| Layer index | Position of the layer or layers in the model graph. |

!!! example "Sample output"

    ```sh
    Model incompatible - (1) issues identified:

    Unsupported operator: MEAN in Layer(s) 50, 51

    Run with -v flag for detailed information.
    ```

#### How to fix operator compatibility issues

- Replace the unsupported operator. Run with `--verbose` to see a suggested alternative, if one exists.
- If no alternative is provided (the verbose output shows `no hardware-compatible alternative identified`), remove the unsupported operator or redesign the layer and retrain.

### Data type compatibility issues

Data type compatibility issues occur when a model layer uses a data type that is not supported by the target. These issues are flagged during analysis. Code generation should not proceed until an appropriate data type is used.

#### How to read the data type issues output

Data type issues are reported in the terminal using the following structure:
`Unsupported type: DATA_TYPE in Layer(s) <index>`

| Field | Description |
| ----- | ----------- |
| Data type | Unsupported type such as `FLOAT32`, `FLOAT16`, or `BF16`. |
| Layer index | Position of the layer or layers that use this data type. |

!!! example "Sample output"

    ```sh
    Model incompatible - (1) issues identified:

    Unsupported type: FLOAT32 in Layer(s) 0

    Run with -v flag for detailed information.
    ```

#### How to fix data type compatibility issues

Apply quantization to convert the model to a hardware-supported data type (for example, `INT8` or `UINT8`). Refer to the [:octicons-link-external-24: TensorFlow Lite post-training quantization guide](https://tensorflow.org/lite/performance/post_training_quantization){:target="_blank"} for details.

## Verbose output

With `--verbose` (or `-v`), the text output groups issues under these headings, each with a count:

- **Memory Constraint Issues** — For each issue, the severity, issue identifier, and memory scope. When available, the report also lists:
    - **Technical Details** — Detailed information about the overflow.
    - **Optimization Strategies** — Numbered methods to reduce memory use, with a reference where one is available.
    - **Optimization Opportunities** — Specific layers, the operation type, the suggested optimization method, the potential savings in KB, and the priority.
- **Unsupported Operators** — For each issue, the severity, operator name, affected layers, and a suggested alternative if one exists.
- **Unsupported Data Types** — For each issue, the severity, operation type, data type, and affected layers.

!!! example "Sample verbose output"

    ```sh
    Model incompatible - (1) issues identified:

    Memory Constraint Issues (1):
    Memory requirements exceed hardware limitations
    [CRITICAL] model_storage_memory_overflow - flash_and_ram memory
    Technical Details: Model requires 5804.8 KB + 576.0 KB RAM = 6380.8 KB total. Hardware limits: Flash 3072.0 KB, RAM 1024.0 KB
    Optimization Strategies:
    1. INT8 Quantization
    Reference: https://tensorflow.org/lite/performance/post_training_quantization
    2. Weight Pruning
    Reference: https://tensorflow.org/model_optimization
    3. Model Architecture Optimization
    Optimization Opportunities:
      - Layer 2 (CONV_2D): quantization - Potential savings: 54.8015625 KB (Priority: medium)
      - Layer 5 (CONV_2D): quantization - Potential savings: 54.8015625 KB (Priority: medium)
      ...
    ```
