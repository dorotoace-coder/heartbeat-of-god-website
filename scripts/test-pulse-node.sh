#!/usr/bin/env bash
# One gate for every tracked Node test and each non-browser application check.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGLITE_MODULE="${PGLITE_MODULE:-$PWD/node_modules/@electric-sql/pglite/dist/index.js}"
if [[ ! -f "$PGLITE_MODULE" ]]; then
  echo "PGlite is missing. Run npm ci before running the Pulse tests." >&2
  exit 1
fi
tests=()
while IFS= read -r -d '' file; do
  tests+=("$file")
done < <(git ls-files -z -- '*.test.mjs' '*.test.js' '*.test.cjs')
(( ${#tests[@]} > 0 ))
node --test --test-reporter=tap "${tests[@]}" | awk '
  /^# (tests|pass|fail|skipped|todo) [0-9]+$/ { print }
  /^# tests [1-9]/ { ran=1 }
  /^# skipped 0$/ { complete=1 }
  /^# todo 0$/ { implemented=1 }
  /^not ok / { print "Node test failed at TAP line " NR > "/dev/stderr" }
  END { if (!ran || !complete || !implemented) exit 1 }
'
for file in scripts/test-*.mjs; do
  case "$file" in *-browser.mjs) continue ;; esac
  echo "Checking $file"
  node "$file"
done
