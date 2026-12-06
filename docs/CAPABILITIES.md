# Capability map

The contract for DRAFT.md D3: every user-visible capability, command, setting, tool and stored file of every
reference, one row each. **kept** = own Cap. Nemo implementation of that capability; **merged** = folded into
one implementation shared with an overlapping capability (partner named); **dropped** = not carried over, with the user's approval (2026-12-06: other hosts; languages other than English and German).

`Done` is ticked with a one-line evidence note when the port lands (Phase 2b and later).

Sources at the SHAs in `PROVENANCE.md`. Module names refer to `hooks/modules/<name>/` and `hooks/core/`.
Settings are `userConfig` fields of `cap-nemo` (shown in `/config` as `cap-nemo.<field>`).

## Ponytail → `thrift`, `review`, `meter`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| Always-on rules prompt (`skills/ponytail/SKILL.md`): read first, smallest complete change ladder, never-cut list, end-of-reply risks line | thrift | merged | thrift fragment of the one prompt section | merged with plan contract (modes) and bash/thrift rules into one de-duplicated section (2.3 "Always-on prompt rules") | code: hooks/modules/thrift |
| Levels lite / full / ultra / off | thrift | kept | `/nemo thrift lite\|full\|ultra\|off`, `thrift_level` | default `full` | code: hooks/modules/thrift |
| No-arg `/ponytail`: switch on at default, else report level | thrift | kept | `/nemo thrift` | | code: hooks/modules/thrift |
| "stop ponytail" / "normal mode" phrases switch off | thrift | kept | "stop thrift" / "normal mode" | prompt.submit check, same as upstream mode tracker | code: hooks/modules/thrift |
| Default level via `~/.config/ponytail/config.json` or `PONYTAIL_DEFAULT_MODE` | thrift | merged | `thrift_level` userConfig | one config schema (F3); no second config file | code: hooks/modules/thrift |
| SessionStart activation (rules + flag file `~/.claude/.ponytail-active`) | thrift | merged | `prompt.compose` fragment + `$.state` level | partner: core/prompt; no flag file needed in a mod | code: hooks/modules/thrift |
| Startup / mode-change notice text | thrift | kept | toast on level change | `PONYTAIL_QUIET_STARTUP` → covered by toasts being one-line | code: hooks/modules/thrift |
| `PONYTAIL_HIDE_STATUS` | meter | merged | `meter_enabled` | one switch for the row/status | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Subagent injection (`ponytail-subagent.js`) | thrift | kept | `agent.spawn` adds the fragment | | code: hooks/modules/thrift |
| `PONYTAIL_SUBAGENT_MATCHER` (scope subagents by type regex) | thrift | kept | `thrift_subagents` | | code: hooks/modules/thrift |
| `shortcut:` comment convention | thrift | kept | same text in the fragment | | code: hooks/modules/thrift |
| `/ponytail-debt` (harvest `shortcut:` into a ledger; custom word) | review | kept | `/nemo debt [word]` | | code: hooks/modules/review (prompt test in tests/thrift.test.ts) |
| Codebase map (`ponytail-map.js`): top-level defs per folder within a char budget, shared code first | thrift | kept | code map in the session prompt, `thrift_codeMap`, `thrift_mapChars` | `PONYTAIL_MAP=0` → `thrift_codeMap=false`; `PONYTAIL_MAP_CHARS` → `thrift_mapChars` | code: hooks/modules/thrift |
| `/ponytail-review` (diff review: bugs, security, load, missing tests, speed, cuts) | review | kept | `/nemo review [target]` | prompt text ported from the skill | code: hooks/modules/review (prompt test in tests/thrift.test.ts) |
| `/ponytail-audit` (whole-repo ranked audit) | review | kept | `/nemo audit` | | code: hooks/modules/review (prompt test in tests/thrift.test.ts) |
| `/ponytail-gain` (benchmark scoreboard) | review | kept | `/nemo gain` | labelled as Ponytail's upstream benchmark in PROVENANCE wording | code: hooks/modules/review (prompt test in tests/thrift.test.ts) |
| `/ponytail-help` | core | merged | `/nemo help` | one help for all commands | tests/core.test.ts |
| Band: cost, last turn, average per turn | meter | merged | meter sub-row of the one band | partner: core/band, one cost source (2.3 "Cost/usage") | code: meter row via core/band |
| Band: tokens (in/out/cache), turns | meter | kept | meter sub-row | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Band: agent time (busy ms) | meter | kept | meter sub-row | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Band: reuse % (used vs new definitions via `git grep` defs) | meter | kept | meter sub-row | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Band: removed definitions still called (open callers) | meter | kept | meter sub-row warning | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Band: tests passed/failed/stale after last change | meter | kept | meter sub-row | test command detection ported | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Band detail / compact mode | meter | kept | `[details]` toggle | stored in `$.store` | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Band buttons: level, review, audit, copy Markdown, fold | meter | kept | same buttons on the meter sub-row | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| `/ponytail band [on\|off]` | meter | kept | `/nemo meter on\|off` | | code |
| `/ponytail band import` (past sessions into the board) | meter | kept | `/nemo meter import` | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Board page (local HTML: 30 days, agent time per project, sessions, streak) | meter | kept | `/nemo meter board` → `~/.config/cap-nemo/meter/board.html` | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Ledger CSV per project (`ledger` option) | meter | kept | `meter_ledger`, `~/.config/cap-nemo/meter/<project>.csv` | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Webhook (`webhookUrl`, `webhookToken` sensitive, `sendNames`) | meter | kept | `meter_webhookUrl`, `meter_webhookToken`, `meter_sendNames` | default empty, as upstream | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Task name from sidebar title or first prompt | meter | kept | | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| /clear, /resume, /branch reset the task counters | meter | kept | | | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Statusline script `[PONYTAIL:LEVEL]` + setup nudge | meter | merged | `$.ui.status` / `StatusLine` render: `🎣 · thrift full` | partner: core status; a mod draws the status line itself, no script or settings nudge | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Hosts other than Claude Code (Codex, Cursor, Copilot, Gemini, OpenCode, pi, Qoder, Grok, Hermes, Kimi, OpenClaw; `AGENTS.md`) | — | dropped | — | approved 2026-12-06: Cap. Nemo is a Claude Code mod | dropped (approved 2026-12-06) |
| Translated READMEs (es/ja/ko/zh-CN) | — | not a capability | — | docs only | - |

## savvy-progress → `progress`, `meter`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| Progress bar: title, phase, accepted/planned, crew button | progress | merged | progress sub-row of the one band | partner: approved Cap. Nemo plan (2.3 "Progress"); the bar tracks the approved plan's steps | tests/progress.test.ts |
| Appears when progress is reported or a `savvy-*` worker starts | progress | merged | appears on plan approval or a `progress` report | savvy-flow is not part of Cap. Nemo; trigger becomes the approved plan | tests/progress.test.ts |
| Agents panel: running / finished / planned, model, effort, step progress, context, cost, time | progress | merged | **Agents** tab of the one pane | partner: core/pane | tests/progress.test.ts |
| `/agents-info` toggle, `/agents-info open` | progress | kept | `/nemo agents` | | tests/progress.test.ts |
| Compact view, collapse finished | progress | kept | Agents tab toggles | | tests/progress.test.ts |
| Tool `progress` (main session only; plan, phase, accepted tasks) | progress | kept | `mcp__cap-nemo__progress` | | tests/progress.test.ts |
| Tool `step` (worker's own done/total/note; not deferred) | progress | kept | `mcp__cap-nemo__step` | | tests/progress.test.ts |
| Brief line appended to workers asking for step reports | progress | kept | appended to subagents of an approved plan | | tests/progress.test.ts |
| Context fill in grey for workers that do not report | progress | kept | | | tests/progress.test.ts |
| Per-model price table (cost estimate, 1-hour cache-write rate) | meter | merged | one price table in meter | partner: meter's cost | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| `language` auto/en/ru/he (he right to left) | core/i18n | merged | `language` auto/en/de | one language setting; ru/he dropped (approved 2026-12-06: English and German only) | tests/core.test.ts |
| `autoOpen` savvy/any | progress | kept | `progress_autoOpen` plan/any | | tests/progress.test.ts |
| Animated crabs per tier (astronaut, detective, engineer, chef, racer), reduced-motion respected | progress | kept | Agents tab animation | | simplified: one walking crab (the tiers belong to savvy-flow) |

## filetree → `tree`, `guards`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| Tree of cwd or pinned folder; Git / size / loc / date / age / files columns; blank for too-big folders | tree | merged | **Tree** tab of the one pane | partner: core/pane | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| `/filetree [path\|open\|keys]` | tree | kept | `/tree [path\|open\|keys]` | `/tree keys` writes alt+l / alt+h bindings after asking | code |
| Collapse all / expand to 3 levels | tree | kept | | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Symlink arrows, brain icon on agent instruction files, Nerd/plain/text glyphs | tree | kept | `tree_glyphs` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Search by name, case / regex, scoped to a folder (`s`, `i`, `c`, `r`) | tree | kept | | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Content search via `git grep` / `grep -r`, open match at line (`q`) | tree | kept | | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| `z` zoxide-style jump, re-root + `/cd` | tree | kept | `tree_jump` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Git status per file/folder, line counts, branch ahead/behind, upstream | tree | kept | `tree_remote` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Git/GitHub commands Claude runs shown as a status line | tree | merged | status line via core | partner: core status line | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Activity shimmer (reads purple, writes orange, commits green) | tree | merged | fed by `core.events` | partner: one event bus (2.3 "Activity tracking"); same colours used by the Changes tab | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Shimmer on/off, Clawd button (desktop) | tree | kept | `tree_shimmer`, `tree_activity` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Auto-collapse after 10 s | tree | kept | `tree_collapse`, key `a` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| File references in replies become links to the line | tree | kept | `AssistantMessage` render | Cap. Nemo hooks `AssistantMessage` once (only tree uses it) | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Follow work (move session to repo Claude writes in) | tree | kept | `tree_work` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Follow (scroll to Claude's activity) | tree | kept | `tree_follow` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Multi-select, ≤ 100 rows go to Claude as context; click/shift/ctrl/alt semantics, `v`, `V`, shift+j/k | tree | kept | | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Copy path / name (`y`, `Y`, `u`, right-click) | tree | kept | `tree_copy` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Split preview: code, Markdown, images, video frames, PDF, Word pages; `f`/`b`, `[`/`]` | tree | kept | `tree_split` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Treemap by bytes or lines with activity lit (kitty image / cells) | tree | kept | `tree_treemap` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Diff of file / folder (pane or own tool), grouping | tree | kept | `tree_diff`, `tree_groups` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Open with default app / editor in tmux or herdr / any command; binaries rule | tree | kept | `tree_open`, `tree_binaries`, `tree_target` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| `e` edit at the shown line | tree | kept | `tree_edit` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| `t` shell in a tmux/herdr pane | tree | kept | | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Space: Quick Look on macOS | tree | kept | | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Shortcuts overlay `?` | tree | merged | one keymap overlay for all tabs (`docs/keys.md`) | partner: core/pane keymap | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Dotfiles show/hide (eye button) | tree | kept | `tree_hidden` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Ignore names | tree | kept | `tree_ignore` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Header row sort (name / git / value), spacing, hints | tree | kept | `tree_headers`, `tree_spacing`, `tree_hints` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Date/clock/long-file formats | tree | kept | `tree_dates`, `tree_clock`, `tree_long`, `tree_column` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Start / focus behaviour | tree | kept | `tree_start`, `tree_focus` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Transparent background, palette, Omarchy/light themes | tree | kept | `tree_transparent`, `tree_palette` | | ported: hooks/modules/tree (filetree code; its upstream test suite is not ported yet) |
| Guards `x` (red x; Edit/Write/NotebookEdit refused; Bash naming the path asks) | guards | merged | one guard store, origin `user-marked` | partner: ctx-handoff drafted guards (2.3 "Guards") | tests/guards-rules.test.ts |
| Guards kept per repo in the plugin's store | guards | kept | `$.store` | | tests/guards-rules.test.ts |
| Outside-repo write warning: badge, toast, `w` list | guards | kept | `guards_outsideWarning` | | tests/guards-rules.test.ts |

## Blast Radius → `danger`, `core/hold`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| Hold `rm -r`, `rm -f`, `rm -rf`: file list, count, size (globs, `~` expanded) | danger | kept | | | tests/gates.test.ts |
| Hold `git reset --hard`: uncommitted files + shortstat | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |
| Hold `git checkout -- .`, `git restore .`: unstaged files | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |
| Hold `git clean`: `git clean -n` with the same flags | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |
| Hold force pushes (`--force`, `-f`, `--force-with-lease`, `+ref`): commits dropped on the remote | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |
| Hold migrations (`manage.py migrate`, `db:migrate`, `alembic upgrade`, `prisma migrate`, other `migrate`): pending list | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |
| Follow `cd`, `pushd`, `popd`, `git -C`, subshell scoping | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |
| Pane when ≥ 144 cols, else band | danger | merged | via core/hold + core/pane/band | `danger_paneMinColumns` | tests/gates.test.ts (classifier table, hold timeout path) |
| Proceed (1) / Cancel (2), Cancel focused, Enter refuses | core/hold | merged | one hold helper for every dialog | partners: commit popup, guard approval (2.3 "Wait-for-user dialogs") | tests/gates.test.ts (hold through tool.call) |
| 10-minute timeout and Esc refuse | core/hold | merged | | | tests/gates.test.ts (hold through tool.call) |
| Queue of overlapping holds | core/hold | merged | | | tests/gates.test.ts (hold through tool.call) |
| `./`-prefixed paths for `find` (no option injection) | danger | kept | | | tests/gates.test.ts (classifier table, hold timeout path) |

## reflect-mod → `rules`, `core/claudemd`, `core/model`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| Short-prompt check (own prompt, not slash, not ack, ≤ 500 chars, no credential-shaped text) | rules | kept | `rules_maxPromptChars` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| One `haiku` model call: `{is_rule, rule, scope, confidence}`; drop < 0.7, multi-line, > 200 chars, secret-shaped | rules | merged | via core/model | partner: core/model (2.3 "Cheap model calls"); `rules_model`, `rules_minConfidence` | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Band: Save to ./CLAUDE.md or ~/.claude/CLAUDE.md, Global / This repo instead, Edit (`remember:` in prompt), Skip | rules | merged | rules sub-row of the one band | partner: core/band | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Repeat merge `×N` | rules | kept | | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Save inside marked section `Learned rules`, no duplicates, broken markers stop the write | core/claudemd | merged | `core/claudemd` section `rules` | partner: Cap. Nemo marker block, architecture section, ctx-handoff promote (2.3 "CLAUDE.md writes") | tests/core.test.ts + selftest |
| Saved rule enters this session's system prompt (project-scoped) | rules | merged | fragment in the one prompt section | partner: core/prompt | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `remember: <rule>` bypass | rules | kept | | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect-queue` | rules | kept | `/nemo rules queue` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect-pause` | rules | kept | `/nemo rules pause\|resume` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Pending learnings kept in the plugin store | rules | kept | `$.store` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |

## claude-reflect (Python plugin, ported to TypeScript) → `rules`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| `/reflect --scan-history` (all past sessions) | rules | kept | `/nemo rules scan`, offered at install (`rules_scanOnFirstRun`) | decision 14.11 | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect --include-tool-errors`, tool-rejection extraction | rules | kept | `/nemo rules scan --tool-errors` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect --dedupe` | rules | kept | `/nemo rules dedupe` (diff shown) | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect-skills` (`--days N`, `--project`, `--all-projects`, `--dry-run`) | rules | kept | `/nemo rules skills [...]` | drafts go to `.claude/skills/` for approval | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect` queue review (Apply / Edit / Skip), `--dry-run` | rules | merged | band rows + `/nemo rules queue` | partner: reflect-mod band (review happens in the band) | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect --review` (confidence, decay) | rules | kept | `/nemo rules queue --review` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/reflect --targets`, multi-target sync (CLAUDE.md, AGENTS.md, ...) | rules | kept | `/nemo rules targets` | writes still go through core/claudemd | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `/skip-reflect`, `/view-queue` | rules | merged | `/nemo rules skip-all`, `/nemo rules queue` | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Positive-feedback detection ("Perfect!", "Exactly right") | rules | kept | part of the model check policy | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Session-start reminder of pending learnings | rules | merged | band row | partner: core/band | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Pre-compaction queue backup | rules | kept | `$.store` is persistent; `classic.PreCompact` note | | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Post-commit reminder to review | rules | merged | band tip after `git commit` | partner: core/band | tests/guards-rules.test.ts (filters, merge, scan parsing) |

## ctx-handoff → `continuity`, `guards`

| Capability | Module | Status | Cap. Nemo name | Reason / note | Done |
|---|---|---|---|---|---|
| `/handoff` status (context, what's on, progress note, recent errors) | continuity | kept | `/handoff`, `/nemo handoff` | top-level kept (decision 14.7) | tests/continuity.test.ts |
| Auto handoff at threshold (waits for subagents, summary of verified / unverified / failed / limits / next step, clear, continue) | continuity | kept | `continuity_autoHandoff` (off), `continuity_threshold`, `continuity_windowRatio` | shares one signal set with the fresh-start tip (Section 9) | tests/continuity.test.ts |
| `/handoff now`, `/handoff dry` | continuity | kept | | | tests/continuity.test.ts |
| `/handoff resend [session]` | continuity | kept | | | tests/continuity.test.ts |
| Cache warming (≈ 50 min idle, up to 3), then away summary | continuity | kept | `continuity_keepWarm`, `continuity_idleMinutes`, `continuity_maxRefresh`, `continuity_awayHandoff` | | tests/continuity.test.ts |
| `/handoff resume` / `continue` after being away | continuity | kept | | | tests/continuity.test.ts |
| `/handoff away pause\|resume`, `/handoff refresh on\|off` | continuity | kept | | | code |
| Background token usage readout | meter | merged | meter figures | partner: meter (one cost source) | code: hooks/modules/meter (pure parts in tests/thrift.test.ts) |
| Project notes file per project in `~/.claude/projects/` (memories, rules with counts, procedures), Sonnet low effort, slice retry, tombstones (90 days), archive (30 days), home-folder exclusion | continuity | kept | `continuity_notes`, `continuity_distillEvery`, `continuity_minTokens`, `continuity_notesModel`, `/handoff distill [on\|off]` | | tests/continuity.test.ts |
| Notes rules seen 3× promoted to a CLAUDE.md line | rules | merged | one `rules` queue, origin `notes`; one band row; written to the `rules` section via `core/claudemd` | approved 2026-12-06 | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| Procedures → project skills | rules | merged | one skills-draft flow with `/nemo rules skills` | approved 2026-12-06 | tests/guards-rules.test.ts (filters, merge, scan parsing) |
| `inject_mode` full / inbox, `/ctx-handoff:review` skill (sort notes into tools/checks/rule files) | continuity | kept | `continuity_injectMode`, `/nemo handoff review` | skill text becomes a command prompt | tests/continuity.test.ts |
| Resume hint after `/clear` / reopen | continuity | kept | `continuity_resumeHint` | | tests/continuity.test.ts |
| Progress note (in the notes request) | continuity | merged | progress note + approved-plan progress | partner: progress module | tests/continuity.test.ts |
| Nudge: repeated failure (2×, 4×; Edit/Read specific advice; transient errors wait) | continuity | kept | `continuity_retryNudge` | | tests/continuity.test.ts |
| Nudge: "done" without a check, four end states | continuity | kept | `continuity_doneCheck` | | tests/continuity.test.ts |
| Nudge: reply language drift | continuity | kept | `continuity_replyLanguage` auto/off/en/de | zh/ja targets dropped with the language decision | tests/continuity.test.ts |
| Drafted guards (block / remind), asked in next conversation, nothing applies until yes; `/handoff guard [suggest\|on\|off\|drop N\|mode N deny\|remind]` | guards | merged | one guard store, origin `claude-drafted`; approval via core/hold; `/nemo guards ...` | partner: filetree `x` guards | code |
| Panel above the prompt with 5 tabs (guards, memories, rules+procedures, last update, settings), two-press delete, note backups | continuity | merged | **Notes** tab (memories, procedures, last update) + **Guards** tab; rules in the rules queue; settings → `/config` | approved 2026-12-06 | tests/continuity.test.ts |
| Settings tab with value source + reset (store-backed, overrides settings.json) | core/config | merged | `/config` rows (`userConfig`) | approved 2026-12-06; no separate settings tab | plugin.json userConfig |
| UI language auto / en / zh-TW | core/i18n | merged / dropped | `language` auto/en/de | zh-TW dropped (approved 2026-12-06) | tests/core.test.ts |
| `tools/notes.mjs`, `tools/status.mjs` CLI helpers | continuity | kept | `scripts/notes.mjs` | | tests/continuity.test.ts |

## EXPLANATION-1 (design, not a repo) → `history`

Carried by DRAFT.md Section 6 as written (storage layout, log format, snapshot semantics, undo flow, plus the
required improvements). Rows are ticked against Section 6.4's acceptance list.

## Decisions (2026-12-06)

All `merged` rows approved as listed. Specific decisions:

1. Ponytail's integrations for other hosts: dropped (Cap. Nemo is a Claude Code mod).
2. One `rules` queue with origins `prompt` (correction check), `notes` (ctx-handoff's 3× promotion) and `scan`; one band row, one CLAUDE.md section, one skills-draft flow. ctx-handoff's notes (memories, facts, procedures) stay in `continuity`.
3. ctx-handoff's settings tab: folded into `/config`.
4. Languages: English and German only. Savvy's ru/he and ctx-handoff's zh-TW strings and language targets are dropped.
