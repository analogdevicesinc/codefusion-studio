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

import subprocess
from pathlib import Path

import pytest

from cfsai_backend_executorch import compile as compile_mod
from cfsai_backend_executorch.compile import (
    CompileOptions,
    build_command,
    compile_model,
    validate,
)
from cfsai_backend_executorch.exceptions import ExecuTorchError


def _options(tmp_path: Path, **kwargs) -> CompileOptions:
    model = tmp_path / "m.pt"
    model.write_bytes(b"")
    inp = tmp_path / "i.pt"
    inp.write_bytes(b"")
    defaults = {
        "model": model,
        "output": tmp_path / "m.pte",
        "target": "ethos-u55-128",
        "model_input": inp,
    }
    defaults.update(kwargs)
    return CompileOptions(**defaults)


def test_build_command_minimal(tmp_path: Path) -> None:
    opts = _options(tmp_path)
    cmd = build_command(opts, python="py")
    assert cmd[:3] == ["py", "-m", "executorch.backends.arm.scripts.aot_arm_compiler"]
    assert "--quantize" in cmd and "--delegate" in cmd
    assert "--target=ethos-u55-128" in cmd
    assert not any(a.startswith("--max_scratch_size") for a in cmd)
    assert not any(a.startswith("--config") for a in cmd)


def test_build_command_optional(tmp_path: Path) -> None:
    opts = _options(
        tmp_path,
        system_config="RTSS_HE_SRAM_MRAM",
        memory_mode="Shared_Sram",
        max_scratch_size=1024,
    )
    cmd = build_command(opts, python="py")
    assert "--system_config=RTSS_HE_SRAM_MRAM" in cmd
    assert "--memory_mode=Shared_Sram" in cmd
    assert "--max_scratch_size=1024" in cmd


def test_validate_pt_requires_input(tmp_path: Path) -> None:
    with pytest.raises(ExecuTorchError):
        validate(_options(tmp_path, model_input=None))


def test_compile_error_shows_root_cause(tmp_path: Path, monkeypatch) -> None:
    log = "\n".join(
        ["Traceback (most recent call last):"]
        + ["RuntimeError: scratch arena too small"]
        + [f"vela line {i}" for i in range(30)]
    )
    monkeypatch.setattr(
        compile_mod.subprocess,
        "run",
        lambda *a, **k: subprocess.CompletedProcess(a, 1, stdout=log),
    )
    with pytest.raises(ExecuTorchError) as e:
        compile_model(_options(tmp_path))
    assert "RuntimeError: scratch arena too small" in e.value.msg


def test_validate_bad_target_and_output(tmp_path: Path) -> None:
    with pytest.raises(ExecuTorchError):
        validate(_options(tmp_path, target="cortex-m55"))
    with pytest.raises(ExecuTorchError):
        validate(_options(tmp_path, output=tmp_path / "m.bin"))
