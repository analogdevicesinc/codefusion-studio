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

"""MkDocs hook that exposes the project version to templates.

Reads the ``VERSION`` key from ``VERSION.ini`` at the repository root (the
single source of truth also consumed by the publish workflows) and makes it
available to templates as ``config.extra.cfs_version``. This keeps the PDF
cover page version in sync with every release automatically.
"""

from __future__ import annotations

import os


def _read_version(version_file: str) -> str | None:
    """Return the ``VERSION`` value from a ``KEY=VALUE`` ini file, or None."""
    try:
        with open(version_file, encoding="utf-8") as handle:
            for raw_line in handle:
                line = raw_line.strip()
                if line.startswith("#") or "=" not in line:
                    continue
                key, _, value = line.partition("=")
                if key.strip() == "VERSION":
                    return value.strip() or None
    except OSError:
        return None
    return None


def on_config(config):
    """Inject ``cfs_version`` into ``config.extra`` from ``VERSION.ini``."""
    repo_root = os.path.dirname(os.path.abspath(config["config_file_path"]))
    version = _read_version(os.path.join(repo_root, "VERSION.ini"))
    if version:
        config["extra"]["cfs_version"] = version
    return config
