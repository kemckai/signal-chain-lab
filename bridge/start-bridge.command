#!/bin/zsh
# Double-click in Finder to start the Signal Chain Lab Ableton Bridge.

set -euo pipefail
cd "$(dirname "$0")"

clear
echo "Starting Signal Chain Lab Bridge..."
echo "Press Ctrl+C to stop."
echo ""

if [ ! -x ".venv/bin/python" ]; then
  echo "Error: Python virtualenv not found at .venv/bin/python."
  echo "Run: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt"
  read -k 1 "?Press any key to close..."
  exit 1
fi

exec .venv/bin/python bridge.py --verbose "$@"
