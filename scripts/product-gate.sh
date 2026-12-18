#!/usr/bin/env bash
# Open the built Browser on a fresh org preset session on the selected LastDB channel.
set -euo pipefail
cd "$(dirname "$0")/.."
test "${CI:-}" = true
test -n "${RUNNER_TEMP:-}"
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
# Only tear down the fresh, local session created by this invocation. A
# resumed session belongs to a different operation, even on a capture error.
session_dir="$(jq -er '
  select(.action == "created" and .session == "default" and
         .preset == "org" and .relay.kind == "local") |
  .directory | select(type == "string" and startswith("/"))
' "$session_json")"
owned_session() {
  [[ -d "$session_dir" && -O "$session_dir" && ! -L "$session_dir" ]] &&
    [[ "$(cd "$session_dir" && pwd -P)" == "$session_dir" ]] &&
    /usr/bin/stat -f '%d:%i' "$session_dir"
}
identity="$(owned_session)"
cleanup() {
  local result=$? current
  trap - EXIT
  if current="$(owned_session)" && [[ -n "$identity" && "$current" == "$identity" ]] &&
    lastdb dev down --delete >"$preview_dir/cleanup.txt" 2>&1 &&
    [[ ! -e "$session_dir" && ! -L "$session_dir" ]]; then
    echo "Browser preview session stopped and deletion verified."
  else
    echo "Browser preview session ownership or deletion could not be verified." >&2
    if (( result == 0 )); then result=1; fi
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
node scripts/capture-on-node.mjs
