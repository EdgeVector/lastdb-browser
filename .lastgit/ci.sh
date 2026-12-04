#!/usr/bin/env bash
# Required CI gate for lastdb-browser (context: ci-required).
#
# The app is a Vite/React SPA plus a zero-dependency Node bridge. This job
# builds the shipped tree; app-preview captures that tree against real local nodes.
set -euo pipefail

python3 scripts/check-app-versioning.py

echo "== manifest =="
want_version="$(jq -r .version package.json)"
jq -e --arg version "$want_version" '
  .app_id == "lastdb-browser" and .version == $version
  and (.dependencies | type == "object")
  and (.dependencies | to_entries | all(.value | type == "string" and length > 0))
' lastdb-app.json >/dev/null || {
  echo "lastdb-app.json: version must match package.json and dependencies must map app IDs to ranges" >&2
  exit 1
}

echo "== node =="
node --version
npm --version

echo "== install =="
# `npm ci` needs the lockfile to match package.json; that is the point of the gate.
npm ci

echo "== dependency security =="
npm audit --package-lock-only --audit-level=high

echo "== build =="
npm run build
test -f dist/index.html || { echo "FAIL: dist/index.html not produced"; exit 1; }

echo "== bridge syntax =="
node --check server.mjs

echo "== shell entrypoints parse =="
bash -n .lastgit/ci.sh
bash -n bin/lastdb-browser
bash -n bin/lastdb-browser-registry-prepare
node --check scripts/capture-on-node.mjs

echo "== venue =="
# GitHub is the gate of record since 2026-09-30.
test "$(head -n 1 .last-stack/pr-venue)" = "github"
test -f .github/workflows/ci-required.yml

echo "== no host identity in shipped tree =="
# The public repo must not carry usernames, home paths, emails or private IPs.
if grep -rnE '/Users/[a-z]|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|192\.168\.|10\.[0-9]+\.[0-9]+\.[0-9]+|100\.[0-9]+\.[0-9]+\.[0-9]+' \
     --include='*.js' --include='*.jsx' --include='*.mjs' --include='*.json' \
     --include='*.md' --include='*.html' --include='*.css' \
     src server.mjs README.md 2>/dev/null; then
  echo "FAIL: host identity leaked into the shipped tree"
  exit 1
fi

echo "CI OK"
