#!/usr/bin/env sh
# Run getdiff on macOS / Linux: ./start-getdiff.sh
# First run installs dependencies and builds (a few minutes).
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install the LTS version from https://nodejs.org and run this again."
  exit 1
fi
if [ ! -f node_modules/vite/package.json ]; then
  echo "First run: installing dependencies and building. This takes a few minutes..."
  npm run setup -- --no-browsers
fi
exec npm start
