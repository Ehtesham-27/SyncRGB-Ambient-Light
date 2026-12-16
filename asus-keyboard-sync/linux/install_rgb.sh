#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV_DIR="$DIR/.venv"
REQ_FILE="$DIR/requirements.txt"
if [ ! -f "$REQ_FILE" ]; then
    REQ_FILE="$DIR/../requirements.txt"
fi

if ! command -v python3 &>/dev/null; then
    echo "Error: Python 3 is not installed." >&2
    exit 1
fi

if [ ! -d "$VENV_DIR" ]; then
    echo "[1/2] Creating virtual environment in $VENV_DIR..."
    python3 -m venv "$VENV_DIR"
fi

echo "[2/2] Installing dependencies..."
if command -v uv &>/dev/null; then
    VIRTUAL_ENV="$VENV_DIR" uv pip install -r "$REQ_FILE"
else
    "$VENV_DIR/bin/pip" install --upgrade pip
    "$VENV_DIR/bin/pip" install -r "$REQ_FILE"
fi

BIN_DIR="$HOME/.local/bin"
mkdir -p "$BIN_DIR"
CMD_PATH="$BIN_DIR/rgb"

cat > "$CMD_PATH" <<EOF
#!/usr/bin/env bash
exec "$VENV_DIR/bin/python" "$DIR/keyboard_sync.py" --fps 40 --smoothing 0.15 --threshold 1 "\$@"
EOF
chmod +x "$CMD_PATH"

RGB_SYSFS="/sys/class/leds/asus::kbd_backlight/kbd_rgb_mode"
if [ -e "$RGB_SYSFS" ] && [ ! -w "$RGB_SYSFS" ]; then
    echo ""
    echo "Granting non-root permission for ASUS TUF keyboard RGB (requires sudo once)..."
    RULE_FILE="/etc/udev/rules.d/99-asus-tuf-rgb.rules"
    if sudo tee "$RULE_FILE" >/dev/null <<'RULE'
ACTION=="add", SUBSYSTEM=="leds", KERNEL=="asus::kbd_backlight", RUN+="/bin/chmod 0666 /sys/class/leds/asus::kbd_backlight/kbd_rgb_mode /sys/class/leds/asus::kbd_backlight/brightness"
ACTION=="add", SUBSYSTEM=="platform", DRIVER=="asus-nb-wmi", RUN+="/bin/chmod 0666 /sys/devices/platform/asus-nb-wmi/kbd_rgb_mode"
RULE
    then
        sudo udevadm control --reload-rules
        sudo udevadm trigger --subsystem-match=leds --subsystem-match=platform || true
    fi
fi

echo ""
echo "Setup complete! Open any terminal and type: rgb"
case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) echo "Note: Add ~/.local/bin to your PATH if 'rgb' is not found: export PATH=\"\$HOME/.local/bin:\$PATH\"" ;;
esac
