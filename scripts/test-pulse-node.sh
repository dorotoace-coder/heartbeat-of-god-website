#!/usr/bin/env bash
# One gate for every tracked Node test and each non-browser application check.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PGLITE_MODULE:?Provide the PGlite entry point so database cases cannot skip}"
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
