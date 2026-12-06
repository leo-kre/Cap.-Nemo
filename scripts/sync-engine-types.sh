#!/usr/bin/env bash
# Copies the Claude Code mod API declarations into .claude-plugin/types/ (gitignored),
# the folder the engine itself writes when it hot-loads this mod, so `tsc -p .` works
# on a fresh clone without a session. Pass the path of a claude-code.d.ts written by
# the plugin-authoring skill, or let the script find the newest one.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
src="${1:-}"
if [ -z "$src" ]; then
  src="$(ls -t /private/tmp/claude-*/bundled-skills/*/*/plugin-authoring/types/claude-code.d.ts 2>/dev/null | head -n 1 || true)"
fi
if [ -z "$src" ] || [ ! -f "$src" ]; then
  echo "No claude-code.d.ts found. Load the plugin-authoring skill in a Claude Code session, or pass the path." >&2
  exit 1
fi
mkdir -p "$here/.claude-plugin/types/claude-code"
cp "$src" "$here/.claude-plugin/types/claude-code/index.d.ts"
echo "Copied $(head -n 1 "$src") to .claude-plugin/types/claude-code/index.d.ts"
