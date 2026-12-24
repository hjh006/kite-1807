#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -n "${VIRTUAL_ENV:-}" ]; then
  PY="$VIRTUAL_ENV/bin/python"
elif [ -x .venv/bin/python ]; then
  PY=.venv/bin/python
elif command -v python3.12 >/dev/null 2>&1; then
  PY=python3.12
else
  echo 'Python 3.12 is required. Install python3.12 or activate an isolated Python 3.12 venv.' >&2
  exit 2
fi
export PYTHONDONTWRITEBYTECODE=1
export KITE_EVIDENCE="${KITE_EVIDENCE:-runs}"
exec "$PY" -B -u tests/verify.py
