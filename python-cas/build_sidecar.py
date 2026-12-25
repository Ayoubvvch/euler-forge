#!/usr/bin/env python3
"""Build the standalone PyInstaller --onedir CAS engine sidecar for Euler Forge."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY_DIR = ROOT / "python-cas"
OUT_RES = ROOT / "src-tauri" / "resources" / "cas-engine"


def main() -> None:
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onedir",
        "--noconsole",
        "--name",
        "euler-cas",
        "--paths",
        str(PY_DIR),
        "--collect-submodules",
        "engine",
        "--hidden-import",
        "sympy",
        "--hidden-import",
        "mpmath",
        "--exclude-module",
        "tkinter",
        "--exclude-module",
        "matplotlib",
        "--exclude-module",
        "numpy",
        "--exclude-module",
        "scipy",
        "--exclude-module",
        "PIL",
        "--exclude-module",
        "pytest",
        "--distpath",
        str(PY_DIR / "dist"),
        "--workpath",
        str(PY_DIR / "build"),
        "--specpath",
        str(PY_DIR / "build"),
        str(PY_DIR / "cas_worker.py"),
    ]
    print("Running:", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)

    built_dir = PY_DIR / "dist" / "euler-cas"
    if not built_dir.exists():
        raise FileNotFoundError(f"PyInstaller output not found at {built_dir}")

    if OUT_RES.exists():
        shutil.rmtree(OUT_RES)
    OUT_RES.mkdir(parents=True, exist_ok=True)
    shutil.copytree(built_dir, OUT_RES, dirs_exist_ok=True)
    print(f"Sidecar deployed to {OUT_RES}", flush=True)


if __name__ == "__main__":
    main()
