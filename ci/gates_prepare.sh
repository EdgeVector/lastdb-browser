#!/usr/bin/env bash
# Build the shipped UI and Playwright Chromium for browser product gates.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$(uname -s)" = Darwin ] && [ -d /Users/runner/hostedtoolcache/node ]; then
  node22_bin="$(find /Users/runner/hostedtoolcache/node -maxdepth 3 -type d -path '*/22.*/bin' 2>/dev/null | sort -V | tail -n1)"
  if [ -n "$node22_bin" ]; then
    export PATH="$node22_bin:$PATH"
  fi
fi
npm ci
npm run build
npx --yes playwright@1.65.2 install chromium