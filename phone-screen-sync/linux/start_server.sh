#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV_PYTHON="$DIR/.venv/bin/python"

if [ ! -x "$VENV_PYTHON" ]; then
    echo "Virtual environment not found. Running setup first..."
    "$DIR/linux/setup.sh"
fi

# Default to firewall-safe port 8766 on Linux if not specified
PORT_ARGS=()
if [[ ! "$*" =~ --port ]]; then
    PORT_ARGS=(--port 8766)
fi

echo "============================================="
echo "        Starting SyncRGB Ambient Light       "
echo "============================================="

if command -v prime-run &>/dev/null && [ -n "$PRIME_RUN" ]; then
    exec prime-run "$VENV_PYTHON" "$DIR/server_fast.py" "${PORT_ARGS[@]}" "$@"
else
    exec "$VENV_PYTHON" "$DIR/server_fast.py" "${PORT_ARGS[@]}" "$@"
fi
