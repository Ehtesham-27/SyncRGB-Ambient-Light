#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV_DIR="$DIR/.venv"

echo "============================================="
echo "   SyncRGB Ambient Light - Linux Setup"
echo "============================================="

if ! command -v python3 &>/dev/null; then
    echo "Error: Python 3 is not installed." >&2
    exit 1
fi

if [ ! -d "$VENV_DIR" ]; then
    echo "[1/3] Creating virtual environment in $VENV_DIR..."
    python3 -m venv "$VENV_DIR"
else
    echo "[1/3] Virtual environment already exists."
fi

REQ_FILE="$DIR/requirements.txt"
if [ ! -f "$REQ_FILE" ]; then
    REQ_FILE="$DIR/../requirements.txt"
fi

echo "[2/3] Installing dependencies..."
if command -v uv &>/dev/null; then
    VIRTUAL_ENV="$VENV_DIR" uv pip install -r "$REQ_FILE"
else
    "$VENV_DIR/bin/pip" install --upgrade pip
    "$VENV_DIR/bin/pip" install -r "$REQ_FILE"
fi

echo "[3/3] Checking environment..."
if [ -n "$WAYLAND_DISPLAY" ]; then
    if command -v grim &>/dev/null; then
        echo "  ✓ Wayland detected with 'grim' screen capture installed."
    else
        echo "  ! Wayland detected but 'grim' was not found."
        echo "    Install grim for hardware-accelerated screen capture:"
        echo "    Arch/Omarchy: sudo pacman -S grim"
        echo "    Ubuntu/Debian: sudo apt install grim"
    fi
fi

if command -v ufw &>/dev/null; then
    if systemctl is-active --quiet ufw; then
        echo ""
        echo "[Note] UFW firewall is active. If your phone cannot connect to port 5000,"
        echo "       run ./linux/fix_firewall.sh to allow incoming connections on port 5000."
    fi
fi

echo ""
echo "=== Setup Complete! ==="
echo "Run './linux/start_server.sh' to start SyncRGB."
