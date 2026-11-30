#!/usr/bin/env bash
# macOS/Linux counterpart of start.bat: stop any previous instance, install, build, start.
set -euo pipefail
cd "$(dirname "$0")"

# Shut down any previous Claudia instance (reads token from ~/.claudia/shutdown-token)
node bin/cli.js shutdown >/dev/null 2>&1 || true
sleep 1

echo "Installing dependencies..."
npm ci
echo "Building web UI..."
npm run build
echo "Starting Claudia..."
exec node bin/cli.js
