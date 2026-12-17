#!/usr/bin/env bash
# Open the built Browser on a fresh org preset session on the LastDB channel under test.
set -euo pipefail
cd "$(dirname "$0")/.."
test -n "${LASTDB_BIN:-}"
export PATH="$LASTDB_BIN:$PATH"
unset LASTDB_HOME LASTDB_SOCKET LASTDB_SOCKET_PATH LASTDB_APP || true

preview_dir="$RUNNER_TEMP/browser-preview"
mkdir -p "$preview_dir"
# Use the channel selected when downloading the signed release.
people_channel="${PEOPLE_CHANNEL:?}"

export GH_TOKEN="${GITHUB_TOKEN:-}"

people_source="${PEOPLE_SOURCE:?}"
test -x "$people_source/dist/people"

session_json="$preview_dir/session.json"
session_err="$preview_dir/session.err"
if ! lastdb dev up --preset org --channel "$people_channel" --people-source "$people_source" --json \
  >"$session_json" 2>"$session_err"; then
  echo 'lastdb dev up failed:' >&2
  cat "$session_err" >&2
  exit 1
fi
node scripts/capture-on-node.mjs
lastdb dev down --delete >"$preview_dir/cleanup.txt" 2>&1 || true