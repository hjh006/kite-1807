#!/bin/sh
# Linux/macOS. Installs only into this project's venv or an explicitly activated one.
set -eu
cd "$(dirname "$0")"
export PYTHONDONTWRITEBYTECODE=1 PIP_DISABLE_PIP_VERSION_CHECK=1
if [ -n "${VIRTUAL_ENV:-}" ]; then
  PY="$VIRTUAL_ENV/bin/python"
else
  PY=".venv/bin/python"
  if ! [ -x "$PY" ]; then python3.12 -m venv .venv; fi
fi
"$PY" -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3,12) and sys.prefix != sys.base_prefix else "Activate a Python 3.12 virtual environment.")'
"$PY" -m pip install --quiet --require-hashes --only-binary=:all: --index-url https://pypi.org/simple -r requirements.txt
"$PY" -m pip check
if [ ! -d node_modules ]; then
  npm ci --include=dev --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org
else
  npm ls --omit=dev --depth=0 >/dev/null || { echo 'Dependency mismatch, run npm ci --ignore-scripts.' >&2; exit 1; }
fi
npm run build
exec "$PY" -B -m uvicorn server.main:app --host 127.0.0.1 --port 8207 --no-access-log --no-proxy-headers
