#!/usr/bin/env bash
# Lists upstream commits and changed files since the SHAs recorded in docs/PROVENANCE.md,
# for the upstream files Cap. Nemo absorbed (DRAFT.md D1). Porting stays manual.
#   ./scripts/upstream-changes.sh [reference dir]   (default: ../cap-nemo-reference)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
ref="${1:-$here/../cap-nemo-reference}"
while read -r name url path sha; do
  dir="$ref/$name"
  if [ ! -d "$dir/.git" ]; then git clone -q "$url" "$dir"; fi
  git -C "$dir" fetch -q origin
  head="$(git -C "$dir" rev-parse origin/HEAD 2>/dev/null || git -C "$dir" rev-parse origin/main)"
  count="$(git -C "$dir" rev-list --count "$sha..$head" -- "$path")"
  echo "== $name ($path): $count new commits since ${sha:0:12}"
  [ "$count" = 0 ] && continue
  git -C "$dir" log --oneline "$sha..$head" -- "$path" | head -n 20
  git -C "$dir" diff --stat "$sha" "$head" -- "$path" | tail -n 15
done <<'EOF'
ponytail https://github.com/dietrichgebert/ponytail . ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10
claude-kit https://github.com/JohnnyVizz/claude-kit plugins/savvy-progress c871c153ead54ad9547cc717d0f3e5a676c73986
filetree https://github.com/data-goblin/claude-code-filetree hooks ed9ef590ccbeda26515eafa2309ab036dc971a7b
claude-code-playground https://github.com/anthropics/claude-code-playground claude-code/mods/blast-radius 569c5283d9a0a7ee7938df85bb32e4f48cbb8c86
claude-reflect https://github.com/BayramAnnakov/claude-reflect mod b6c42326903af3dd2bf3772b979730a44d8548ca
ctx-handoff https://github.com/cablate/ctx-handoff-mod hooks 5a55084bd53374d0eeba4872bdba90aad24db4ce
EOF
