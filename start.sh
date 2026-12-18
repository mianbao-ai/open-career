#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if command -v uv >/dev/null; then
  if [[ ! -x backend/.venv/bin/python ]]; then
    uv venv --python 3.12 backend/.venv
  fi
  uv pip install --python backend/.venv/bin/python -r backend/requirements.txt
else
  if [[ ! -x backend/.venv/bin/python ]]; then
    python3 -m venv backend/.venv
  fi
  backend/.venv/bin/python -m pip install -r backend/requirements.txt
fi
if [[ ! -f frontend/dist/index.html || "${1:-}" == "--build" ]] ||
  [[ -n "$(find backend/features/resume_agent/resume_layout.json frontend/src frontend/public frontend/package*.json frontend/index.html frontend/vite.config.ts -newer frontend/dist/index.html -print -quit)" ]]; then
  npm --prefix frontend ci --no-fund --no-audit
  npm --prefix frontend run build
fi
cd backend
exec .venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port "${PORT:-8765}"
