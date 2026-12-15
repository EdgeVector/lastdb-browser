#!/usr/bin/env bash
# Build the shipped UI and Playwright Chromium for browser product gates.
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci
npm run build
npx --yes playwright@1.65.2 install chromium