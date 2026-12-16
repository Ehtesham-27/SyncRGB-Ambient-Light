"""Assemble a self-contained portable Python runtime for Electron packaging."""

import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "python-runtime"
PREFIX = Path(sys.prefix)

ROOT_FILES = [
    "python.exe",
    "pythonw.exe",
    "python3.dll",
    f"python{sys.version_info.major}{sys.version_info.minor}.dll",
    "vcruntime140.dll",
    "vcruntime140_1.dll",
]

SKIP_LIB_DIRS = {
    "__pycache__",
    "site-packages",
    "test",
    "tkinter",
    "turtledemo",
    "idlelib",
    "ensurepip",
    "venv",
    "lib2to3",
    "distutils",
    "pydoc_data",
}

SITE_PACKAGES = [
    "flask",
    "werkzeug",
    "jinja2",
    "markupsafe",
    "itsdangerous",
    "click",
    "blinker",
    "numpy",
    "numpy.libs",
    "mss",
    "dxcam",
    "comtypes",
    "typing_extensions.py",
    "pyaudiowpatch",
]


def ignore_pycache(_dir: str, names: list[str]) -> list[str]:
    return [n for n in names if n == "__pycache__" or n.endswith(".pyc")]


def main() -> int:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True, exist_ok=True)

    for fname in ROOT_FILES:
        src = PREFIX / fname
        if src.exists():
            shutil.copy2(src, OUT / fname)

    # Copy DLLs needed for ctypes, sockets, SSL, hash, expat, etc.
    dlls_src = PREFIX / "DLLs"
    dlls_dst = OUT / "DLLs"
    if dlls_src.exists():
        dlls_dst.mkdir(parents=True, exist_ok=True)
        for item in dlls_src.iterdir():
            if item.is_file() and item.suffix.lower() in (".pyd", ".dll"):
                if item.name.startswith(("_tk", "tcl", "tk", "_test")):
                    continue
                shutil.copy2(item, dlls_dst / item.name)

    # Copy standard library excluding bloated/dev-only folders
    lib_src = PREFIX / "Lib"
    lib_dst = OUT / "Lib"
    lib_dst.mkdir(parents=True, exist_ok=True)
    for item in lib_src.iterdir():
        if item.name in SKIP_LIB_DIRS:
            continue
        if item.is_dir():
            shutil.copytree(item, lib_dst / item.name, ignore=ignore_pycache)
        elif item.is_file() and not item.name.endswith(".pyc"):
            shutil.copy2(item, lib_dst / item.name)

    # Copy selected site-packages
    sp_src = lib_src / "site-packages"
    sp_dst = lib_dst / "site-packages"
    sp_dst.mkdir(parents=True, exist_ok=True)
    for pkg in SITE_PACKAGES:
        src = sp_src / pkg
        if not src.exists():
            continue
        dst = sp_dst / pkg
        if src.is_dir():
            shutil.copytree(src, dst, ignore=ignore_pycache)
        else:
            shutil.copy2(src, dst)

    # Copy top-level extension modules required by PyAudioWPatch (_portaudiowpatch*.pyd)
    for item in sp_src.iterdir():
        if item.is_file() and item.name.lower().startswith("_portaudiowpatch") and item.suffix.lower() in (".pyd", ".dll"):
            shutil.copy2(item, sp_dst / item.name)

    # Copy dist-info metadata for importlib.metadata compatibility
    for item in sp_src.iterdir():
        if item.is_dir() and item.name.endswith(".dist-info"):
            base = item.name.split("-")[0].lower().replace("_", "-")
            if base in {p.lower().replace(".py", "").replace("_", "-") for p in SITE_PACKAGES}:
                shutil.copytree(item, sp_dst / item.name, ignore=ignore_pycache)

    # Write python311._pth to force isolated self-contained module resolution
    ver_tag = f"python{sys.version_info.major}{sys.version_info.minor}"
    pth_file = OUT / f"{ver_tag}._pth"
    pth_file.write_text(
        ".\nDLLs\nLib\nLib/site-packages\n../backend/asus-keyboard-sync\n../backend/phone-screen-sync\nimport site\n",
        encoding="utf-8",
    )

    total_bytes = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"Created portable python-runtime at {OUT} ({total_bytes / (1024 * 1024):.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
