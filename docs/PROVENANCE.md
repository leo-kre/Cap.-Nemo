# Provenance

Upstream sources Cap. Nemo ports from (DRAFT.md F8, F12, D1). Reference clones live outside the plugin folder in `../cap-nemo-reference/<name>/` (claude plugin test and validate scan the whole plugin folder)
(gitignored, never imported). `scripts/upstream-changes.sh` (Phase 11) lists upstream commits since these SHAs
for the files absorbed below.

| Name | Repository | Path | SHA | SPDX |
|---|---|---|---|---|
| ponytail | https://github.com/dietrichgebert/ponytail | `/` | `ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10` | MIT |
| savvy-progress | https://github.com/JohnnyVizz/claude-kit | `plugins/savvy-progress` | `c871c153ead54ad9547cc717d0f3e5a676c73986` | MIT |
| filetree | https://github.com/data-goblin/claude-code-filetree | `/` | `ed9ef590ccbeda26515eafa2309ab036dc971a7b` | MIT |
| blast-radius | https://github.com/anthropics/claude-code-playground | `claude-code/mods/blast-radius` | `569c5283d9a0a7ee7938df85bb32e4f48cbb8c86` | Apache-2.0 |
| reflect-mod / claude-reflect | https://github.com/BayramAnnakov/claude-reflect | `mod/`, `scripts/` | `b6c42326903af3dd2bf3772b979730a44d8548ca` | MIT |
| ctx-handoff | https://github.com/cablate/ctx-handoff-mod | `/` | `5a55084bd53374d0eeba4872bdba90aad24db4ce` | MIT |
| i-have-adhd | https://github.com/ayghri/i-have-adhd | `skills/i-have-adhd` | `cac5dd3efd9edbc241056c5059e0d7cf6da89311` | MIT |

Note: the repositories were cloned under the casing in DRAFT.md; GitHub URLs are case-insensitive.

## File map

| Upstream | Upstream file(s) | Cap. Nemo file | SPDX |
|---|---|---|---|
| anthropics/claude-code-playground | `claude-code/mods/blast-radius/hooks/blast-radius.mjs` | `hooks/core/hold.ts` | Apache-2.0 |
| cablate/ctx-handoff-mod | `hooks/handoff.ts and hooks/register.ts` | `hooks/modules/continuity/handoff.ts` | MIT |
| cablate/ctx-handoff-mod | `hooks/distill.ts, notes.ts, promote.ts, tombstones.ts` | `hooks/modules/continuity/notes.ts` | MIT |
| anthropics/claude-code-playground | `claude-code/mods/blast-radius/hooks/blast-radius.mjs` | `hooks/modules/danger/classify.ts` | Apache-2.0 |
| anthropics/claude-code-playground | `claude-code/mods/blast-radius/hooks/blast-radius.mjs` | `hooks/modules/danger/measure.ts` | Apache-2.0 |
| dietrichgebert/ponytail | `hooks/band/board.ts` | `hooks/modules/meter/board.ts` | MIT |
| dietrichgebert/ponytail | `hooks/band/register.tsx` | `hooks/modules/meter/index.ts` | MIT |
| dietrichgebert/ponytail | `hooks/band/metrics.ts` | `hooks/modules/meter/metrics.ts` | MIT |
| JohnnyVizz/claude-kit | `plugins/savvy-progress/hooks/register.tsx` | `hooks/modules/progress/index.tsx` | MIT |
| dietrichgebert/ponytail | `skills/ponytail-{review,audit,debt,gain}/SKILL.md` | `hooks/modules/review/prompts.ts` | MIT |
| BayramAnnakov/claude-reflect | `mod/hooks/register.tsx` | `hooks/modules/rules/check.ts` | MIT |
| BayramAnnakov/claude-reflect | `scripts/ and commands/` | `hooks/modules/rules/scan.ts` | MIT |
| dietrichgebert/ponytail | `skills/ponytail/SKILL.md` | `hooks/modules/thrift/index.ts` | MIT |
| dietrichgebert/ponytail | `hooks/ponytail-map.js` | `hooks/modules/thrift/map.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/activity.ts` | `hooks/modules/tree/activity.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/branch.tsx` | `hooks/modules/tree/branch.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/button.tsx` | `hooks/modules/tree/button.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/buttons.ts` | `hooks/modules/tree/buttons.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/cells.ts` | `hooks/modules/tree/cells.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/columns.tsx` | `hooks/modules/tree/columns.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/consts.ts` | `hooks/modules/tree/consts.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/deskrows.tsx` | `hooks/modules/tree/deskrows.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/diff.ts` | `hooks/modules/tree/diff.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/editor.ts` | `hooks/modules/tree/editor.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/font.ts` | `hooks/modules/tree/font.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/footer.tsx` | `hooks/modules/tree/footer.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/git.ts` | `hooks/modules/tree/git.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/gitstate.ts` | `hooks/modules/tree/gitstate.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/grep.ts` | `hooks/modules/tree/grep.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/guard.ts` | `hooks/modules/tree/guard.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/hit.tsx` | `hooks/modules/tree/hit.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/icons.ts` | `hooks/modules/tree/icons.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/register.tsx` | `hooks/modules/tree/index.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/jump.ts` | `hooks/modules/tree/jump.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/keybind.ts` | `hooks/modules/tree/keybind.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/keys.ts` | `hooks/modules/tree/keys.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/layout.ts` | `hooks/modules/tree/layout.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/links.ts` | `hooks/modules/tree/links.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/listing.ts` | `hooks/modules/tree/listing.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/loc.ts` | `hooks/modules/tree/loc.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/look.tsx` | `hooks/modules/tree/look.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/mappane.tsx` | `hooks/modules/tree/mappane.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/messages.ts` | `hooks/modules/tree/messages.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/nav.ts` | `hooks/modules/tree/nav.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/open.ts` | `hooks/modules/tree/open.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/options.ts` | `hooks/modules/tree/options.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/order.ts` | `hooks/modules/tree/order.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/palette.ts` | `hooks/modules/tree/palette.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/pane.tsx` | `hooks/modules/tree/pane.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/peek.ts` | `hooks/modules/tree/peek.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/peekpane.tsx` | `hooks/modules/tree/peekpane.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/pixmap.ts` | `hooks/modules/tree/pixmap.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/preview.ts` | `hooks/modules/tree/preview.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/previewpane.tsx` | `hooks/modules/tree/previewpane.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/refs.ts` | `hooks/modules/tree/refs.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/regex.ts` | `hooks/modules/tree/regex.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/root.ts` | `hooks/modules/tree/root.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/rows.tsx` | `hooks/modules/tree/rows.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/scans.ts` | `hooks/modules/tree/scans.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/search.ts` | `hooks/modules/tree/search.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/searchbar.tsx` | `hooks/modules/tree/searchbar.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/select.ts` | `hooks/modules/tree/select.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/sizes.ts` | `hooks/modules/tree/sizes.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/specs.ts` | `hooks/modules/tree/specs.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/state.ts` | `hooks/modules/tree/state.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/store.ts` | `hooks/modules/tree/store.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/svg.ts` | `hooks/modules/tree/svg.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/term.ts` | `hooks/modules/tree/term.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/toolbar.tsx` | `hooks/modules/tree/toolbar.tsx` | MIT |
| data-goblin/claude-code-filetree | `hooks/tree.ts` | `hooks/modules/tree/tree.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/treemap.ts` | `hooks/modules/tree/treemap.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/util.ts` | `hooks/modules/tree/util.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/work.ts` | `hooks/modules/tree/work.ts` | MIT |
| data-goblin/claude-code-filetree | `hooks/zone.tsx` | `hooks/modules/tree/zone.tsx` | MIT |
| data-goblin/claude-code-filetree | `types/base64.d.ts` | `types/base64.d.ts` | MIT |
| ayghri/i-have-adhd | `skills/i-have-adhd/SKILL.md` | `hooks/modules/adhd/index.ts` | MIT |
