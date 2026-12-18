# CFSAI Backend ExecuTorch

This package compiles a PyTorch model (`.pt`) into an ExecuTorch program (`.pte`) for the
Arm Ethos-U NPUs found on Alif Ensemble devices. It wraps ExecuTorch's
`executorch.backends.arm.scripts.aot_arm_compiler`, which quantizes the model to int8,
delegates the supported operators to Ethos-U through Vela, and writes the `.pte`.

The C/C++ generation from the `.pte` is done by `cfs-lib`.

> [!NOTE]
> The ExecuTorch backend is disabled in CFS 2.5.0.

## Environment

This package is part of the main `cfsai` Python environment (`<CFS install>/Tools/cfsai/python`).
ExecuTorch requires `torch==2.15.0` and `numpy>=2`, which conflict with the pins of izer
(`torch==2.13.0` and `numpy==1.26.4`). Izer is therefore built into its own environment,
`<CFS install>/Tools/cfsai-izer/python`, and is not a member of the cfs-ai uv workspace.

`tosa-tools` is pinned to the version ExecuTorch 1.6.0 requires (`2026.5.0`). If it cannot be
resolved, `2026.8.0` is available upstream and can be used instead.

## Installing for local testing

`cfs-lib` looks for the interpreter at `<CFS install>/Tools/cfsai/python`. Without a
`cfsai_backend_executorch` module in it, building a `.pt` model fails. A `.pte` model needs no
Python and works without this step.

The `.pte` and its C/C++ output only need the backend definition `executorch.json`, which must
also be in `<CFS install>/Tools/cfsai/backends` (copy `cfs-ai/backends/executorch.json` if the
installed copy is older).

1. Build the base package (requires `uv`, and access to GitHub to download the standalone Python):

   ```sh
   cd cfs-ai
   uv run python scripts/package.py --package cfsai --py-version 3.11
   ```

   The output is `dist/cfsai-cpython-3.11-<os>.tar.xz`, with `<os>` being
   `windows-latest`, `ubuntu-latest` or `macos-latest`. The tarball root contains the `python`
   folder. Use `--no-tar` to skip the tarball, the result is then in `dist/workspace`.

2. Extract it into the CFS install, for example on Windows:

   ```powershell
   tar -xf dist\cfsai-cpython-3.11-windows-latest.tar.xz -C C:\analog\cfs\2.5.0\Tools\cfsai
   ```

   `C:\analog\cfs\2.5.0\Tools\cfsai\python\python.exe` must exist afterwards.

3. Build a model. `CFS_INSTALL_DIR` points the CLI to the install, and `.pt` models need
   `--acc` plus `--input-tensor input.pt` (a `.pt` file with example inputs, same as `-e InputTensor=input.pt`):

   ```powershell
   $env:CFS_INSTALL_DIR = 'C:\analog\cfs\2.5.0'
   cfsutil ai build --soc AE822FA0E5597LS0 --core M55_HE --acc NPU_HE `
       --model model.pt --backend executorch --input-tensor input.pt -o out_executorch -v
   ```

   This writes `<symbol>.cpp` and `<symbol>.hpp` into `out_executorch`.

> The packaging step has not been run end to end and the `cfs-installer` integration has not
> been verified. If the steps above differ from what the installer produces, the installer is
> the source of truth.

## Usage

```sh
python -m cfsai_backend_executorch \
    --model model.pt \
    --model-input input.pt \
    --output model.pte \
    --target ethos-u55-128 \
    --config ae822fa0e5597ls0.ini \
    --system-config RTSS_HE_SRAM_MRAM \
    --memory-mode Shared_Sram
```

| Option               | Description                                                                   |
| -------------------- | ----------------------------------------------------------------------------- |
| `--model`            | Model to compile (`.pt` holding a whole `torch.nn.Module`, `.py`, `.pth`)      |
| `--model-input`      | `.pt` with example inputs. Required for `.pt` models                           |
| `--output`           | `.pte` file to write                                                           |
| `--target`           | Ethos-U target, for example `ethos-u55-128`, `ethos-u55-256`, `ethos-u85-256`  |
| `--config`           | Vela `.ini` file (default: Arm's `Arm/vela.ini`)                               |
| `--system-config`    | System configuration from the Vela `.ini`                                      |
| `--memory-mode`      | Memory mode from the Vela `.ini`                                               |
| `--calibration-data` | `.pt` file, or folder of `.pt` files, used to calibrate quantization           |
| `--max-scratch-size` | Fail if the Ethos-U scratch arena exceeds this many bytes                      |

## Tests

```sh
uv run --directory packages/cfsai-backend-executorch pytest
```
