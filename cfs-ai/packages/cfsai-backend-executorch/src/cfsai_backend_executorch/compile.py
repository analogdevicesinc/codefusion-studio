# Copyright (c) 2026 Analog Devices, Inc.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

import logging
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from cfsai_backend_executorch.exceptions import ExecuTorchError

logger = logging.getLogger("cfsai_backend_executorch")

AOT_COMPILER_MODULE = "executorch.backends.arm.scripts.aot_arm_compiler"
_LOG_TAIL_LINES = 20
_ERROR_LINE = re.compile(r"^(\w+\.)*\w*(Error|Exception):")


@dataclass(frozen=True)
class CompileOptions:
    """
    Options for compiling a model with the ExecuTorch Arm AOT compiler.

    Attributes:
        model: Model to compile.
        output: `.pte` file to write.
        target: Ethos-U target, for example `ethos-u55-128`.
        model_input: `.pt` with example inputs, required for `.pt` models.
        config: Vela `.ini` file. ExecuTorch uses `Arm/vela.ini` when unset.
        system_config: System configuration name from the Vela `.ini`.
        memory_mode: Memory mode name from the Vela `.ini`.
        calibration_data: `.pt` file or folder of `.pt` files for calibration.
        max_scratch_size: Fail if the Ethos-U scratch arena exceeds this size.
    """

    model: Path
    output: Path
    target: str
    model_input: Path | None = None
    config: Path | None = None
    system_config: str | None = None
    memory_mode: str | None = None
    calibration_data: Path | None = None
    max_scratch_size: int | None = None


def validate(options: CompileOptions) -> None:
    """
    Check the options before starting the (slow) compilation.

    Args:
        options: Options to validate.

    Raises:
        ExecuTorchError: If the options are invalid.
    """
    if not options.target.lower().startswith("ethos-u"):
        raise ExecuTorchError(
            f"Unsupported target '{options.target}', expected an Ethos-U "
            "target such as 'ethos-u55-128'"
        )

    if options.output.suffix.lower() != ".pte":
        raise ExecuTorchError(
            f"Output '{options.output}' must be a '.pte' file"
        )

    if options.model.suffix.lower() == ".pt" and options.model_input is None:
        raise ExecuTorchError("A '.pt' model requires example inputs")

    if (options.system_config is None) != (options.memory_mode is None):
        raise ExecuTorchError(
            "System configuration and memory mode must be set together"
        )

    if options.max_scratch_size is not None and options.max_scratch_size <= 0:
        raise ExecuTorchError("Maximum scratch size must be positive")

    for label, path in (
        ("Model", options.model),
        ("Model input", options.model_input),
        ("Vela config", options.config),
        ("Calibration data", options.calibration_data),
    ):
        if path is not None and not path.exists():
            raise ExecuTorchError(f"{label} not found: {path}")


def build_command(
    options: CompileOptions, python: str = sys.executable
) -> list[str]:
    """
    Build the command line running the ExecuTorch Arm AOT compiler.

    Ethos-U only runs int8 operators, so the model is always quantized.

    Args:
        options: Compilation options.
        python: Python interpreter to run the compiler with.

    Returns:
        The command and its arguments.
    """
    cmd = [
        python,
        "-m",
        AOT_COMPILER_MODULE,
        f"--model_name={options.model}",
        "--quantize",
        "--delegate",
        f"--target={options.target}",
        f"--output={options.output}",
    ]

    if options.model_input is not None:
        cmd.append(f"--model_input={options.model_input}")
    if options.calibration_data is not None:
        cmd.append(f"--calibration_data={options.calibration_data}")
    if options.config is not None:
        cmd.append(f"--config={options.config}")
    if options.system_config is not None:
        cmd.append(f"--system_config={options.system_config}")
    if options.memory_mode is not None:
        cmd.append(f"--memory_mode={options.memory_mode}")
    if options.max_scratch_size is not None:
        cmd.append(f"--max_scratch_size={options.max_scratch_size}")

    return cmd


def compile_model(options: CompileOptions) -> Path:
    """
    Compile a model into an ExecuTorch program.

    Args:
        options: Compilation options.

    Returns:
        Path of the generated `.pte` file.

    Raises:
        ExecuTorchError: If the options are invalid or the compilation fails.
    """
    validate(options)
    options.output.parent.mkdir(parents=True, exist_ok=True)

    cmd = build_command(options)
    logger.debug("Executing => %s", " ".join(cmd))

    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        check=False,
    )
    logger.debug(result.stdout)

    if result.returncode != 0 or not options.output.exists():
        lines = result.stdout.splitlines()
        cause = next(
            (ln for ln in reversed(lines) if _ERROR_LINE.match(ln)), None
        )
        tail = "\n".join(lines[-_LOG_TAIL_LINES:])
        detail = f"{cause}\n{tail}" if cause and cause not in tail else tail
        raise ExecuTorchError(
            f"ExecuTorch compilation failed (exit code {result.returncode}):\n"
            f"{detail}"
        )

    return options.output
