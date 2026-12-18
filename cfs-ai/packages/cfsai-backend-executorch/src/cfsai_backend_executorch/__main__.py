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

import argparse
import logging
import sys
from pathlib import Path

from cfsai_backend_executorch.compile import CompileOptions, compile_model
from cfsai_backend_executorch.exceptions import ExecuTorchError

logger = logging.getLogger("cfsai_backend_executorch")


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="cfsai_backend_executorch",
        description="Compile a PyTorch model to an ExecuTorch program "
        "for an Arm Ethos-U NPU.",
    )
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--target", required=True)
    parser.add_argument("--model-input", type=Path)
    parser.add_argument("--config", type=Path)
    parser.add_argument("--system-config")
    parser.add_argument("--memory-mode")
    parser.add_argument("--calibration-data", type=Path)
    parser.add_argument("--max-scratch-size", type=int)
    parser.add_argument("--verbose", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """
    Run the ExecuTorch compilation from the command line.

    Args:
        argv: Command line arguments, `sys.argv` is used when unset.

    Returns:
        The process exit code.
    """
    args = _parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        stream=sys.stderr,
    )

    options = CompileOptions(
        model=args.model,
        output=args.output,
        target=args.target,
        model_input=args.model_input,
        config=args.config,
        system_config=args.system_config,
        memory_mode=args.memory_mode,
        calibration_data=args.calibration_data,
        max_scratch_size=args.max_scratch_size,
    )

    try:
        output = compile_model(options)
    except ExecuTorchError as e:
        logger.error(e.msg)
        return 1

    logger.info("Created %s", output)
    return 0


if __name__ == "__main__":
    sys.exit(main())
