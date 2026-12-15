#!/usr/bin/env bash
# Build the shipped UI and Playwright Chromium; prepare People for the org preset.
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

# source (not bash): PEOPLE_* exports must stay in this setup shell for the tests below.
# shellcheck source=ci/fetch_people.sh
source ci/fetch_people.sh
test -n "${PEOPLE_SHA:-}"
test -d people-source
if [ -f people-source/scripts/registry-prepare.sh ]; then
  (cd people-source && bash scripts/registry-prepare.sh)
  test -x people-source/dist/people
fi
printf 'PEOPLE_SOURCE=%s\n' "$(cd people-source && pwd)" >>"${GITHUB_ENV:?}"

npx --yes playwright@1.65.2 install chromium