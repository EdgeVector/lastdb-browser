#!/usr/bin/env bash
# Open the built Browser on a fresh org preset session on the LastDB channel under test.
set -euo pipefail
cd "$(dirname "$0")/.."
test -n "${LASTDB_BIN:-}"
export PATH="$LASTDB_BIN:$PATH"

preview_dir="$RUNNER_TEMP/browser-preview"
mkdir -p "$preview_dir"
people_channel=stable
if [ "${LASTDB_CHANNEL:-}" = nightly ]; then
  people_channel=next
fi

lastdb dev up --preset org --channel "$people_channel" --json >"$preview_dir/session.json" 2>"$preview_dir/session.err"
node scripts/capture-on-node.mjs
lastdb dev down --delete >"$preview_dir/cleanup.txt" 2>&1