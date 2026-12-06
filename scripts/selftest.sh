#!/usr/bin/env bash
# Runs /nemo selftest in a throwaway git repo: real processes, real tool calls,
# no model call (the mod answers the command itself). Exits 1 on any FAIL.
set -euo pipefail
plugin="$(cd "$(dirname "$0")/.." && pwd)"
dir="$(mktemp -d "${TMPDIR:-/tmp}/cap-nemo-selftest-XXXXXX")"
trap 'rm -rf "$dir"' EXIT
cd "$dir"
git init -q
git config user.email selftest@example.invalid
git config user.name selftest
for i in $(seq 1 60); do echo "a line $i"; done > a.py
for i in $(seq 1 20); do echo "b line $i"; done > b.py
git add a.py b.py
git commit -qm init
out="$(claude -p "/nemo selftest" --plugin-dir "$plugin" < /dev/null 2>&1 | grep -v -e '^Warning: ' -e '^Language server')"
echo "$out"
if echo "$out" | grep -q 'FAIL'; then exit 1; fi
