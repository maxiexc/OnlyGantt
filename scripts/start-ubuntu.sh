#!/usr/bin/env bash
set -euo pipefail

# Ubuntu 22.04+ native startup script for only_gantt
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_DIR}"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required. Install via NodeSource or nvm." >&2
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install --no-audit --no-fund
fi

if [ ! -f "packages/server/dist/index.js" ] || [ ! -f "packages/web/dist/index.html" ]; then
  echo "Building workspaces..."
  npm run build
fi

export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-3000}"
export WORKSPACE_DIR="${WORKSPACE_DIR:-${REPO_DIR}/projects}"

echo "Starting only_gantt on http://${HOST}:${PORT} (workspace: ${WORKSPACE_DIR})"
exec node packages/server/dist/index.js
