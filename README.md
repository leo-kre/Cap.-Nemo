<div align="center">

<img src="docs/images/cap-nemo.png" alt="Cap. Nemo: a pixel-art captain at the helm" width="220">

# Cap. Nemo

**A Claude Code mod that keeps you in control.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Version 0.9.1](https://img.shields.io/badge/version-0.9.1-informational)
![Claude Code 2.1.306+](https://img.shields.io/badge/Claude%20Code-2.1.306%2B-orange)

[Install](#install) · [What it does](#what-it-does) · [Commands](#commands) · [Settings](#settings) · [Develop](#develop)

</div>

Claude analyzes, plans and waits for your approval before it
writes whole systems; changes stay small, atomic and reversible; shell commands stay readable; `CLAUDE.md`
stays current; one pane shows the file tree, Claude's change history, the chat inventory, agents, notes and
guards. 🎣 above the prompt means the limits are on; `/chum` lifts them (🐟) until you turn it off.

Cap. Nemo is a safety net, not a security boundary: its gates read command text and can be wrong. Hard
blocks belong in permission rules.

## Install

For another Claude Code instance: hand it this repository and the sentence "install this"; it follows
[INSTALL.md](INSTALL.md). By hand:

```sh
./scripts/install.sh --dry-run     # shows every planned change
./scripts/install.sh --yes         # installs; --check verifies, --uninstall undoes
```

Manual fallback (this repository is its own marketplace): `/plugin marketplace add leo-kre/Cap.-Nemo`, then `/plugin install cap-nemo@cap-nemo`.
Cap. Nemo is a mod: it runs code inside Claude Code and installs its npm dependencies, so it is not in the official plugin directory.
Requires Claude Code 2.1.306 or newer, git, and Node 18+ for the installer.

To update an installed copy, then restart Claude Code:

```sh
claude plugin marketplace update cap-nemo
claude plugin update cap-nemo@cap-nemo
```

## What it does

| Guideline | Behaviour |
|---|---|
| Assistant, not developer | A one-paragraph contract in the system prompt: plan before building a whole component, never write more than asked; "build me a server"-style prompts, and requests to add a feature or rework a subsystem, get a hidden note to plan first. Judged by meaning, with no line or file counts. `/chum` turns this off for the session. |
| Small, atomic commits | A rule in the system prompt: one concern per commit; when the work moves to an unrelated concern, Claude suggests committing first and groups proposed commits by concern. Each prompt carries a hidden note of uncommitted files and unpushed commits; Claude never pushes. No counts and no holds, except one: a `git commit` carrying an AI attribution (`Co-Authored-By` and the like) is refused. |
| ADHD-friendly output | A rule block in the system prompt (condensed from [i-have-adhd](https://github.com/ayghri/i-have-adhd)): next action first, numbered steps, state restated each turn, no preamble or closers, lists capped at 5. Always on, no skill or command; `/nemo off adhd` turns it off. |
| Readable Bash | Hard-to-read shapes (redirect tricks, `bash -c`, `eval`, `find -exec`, backticks, nested or process substitution, `perl -e`, multi-line commands) are refused with the reason; after 2 refusals in a turn the next one runs. Length and chaining are left to the prompt rule, not counted. |
| Destructive commands | Destructive shell commands are held until you press Proceed or Cancel; runs after the readable-Bash gate. |
| Guards | Paths you mark (`x` in the Tree) refuse Edit/Write, and a Bash command naming them is held; Claude-drafted rules (`/nemo guards suggest`) apply only after you approve them. |
| Learned rules | Corrections, `remember: <rule>` and session scans go into a queue; the band offers Save / Skip / Edit. |
| Cost meter | The cost row, past sessions, an optional webhook and the board page. |
| Always-current CLAUDE.md | Drafted when missing (with your approval), kept in `.gitignore`, a Cap. Nemo block with undo instructions, and the architecture section updated after architecture-relevant changes (revertable). |
| Plan mode and opusplan | The installer sets both as defaults; a calm row recommends switching back when you leave them by hand. |
| Reversible changes | Every Claude change is snapshotted; revert any entry in the Changes tab with a 3-way merge that keeps your own edits. Edits outside Claude show as their own rows. |
| Visibility | Tree, Changes, Inventory, Agents, Notes and Guards panes (`/nemo`, `/tree`, `/history`, `/inventory`). |
| Fewer tokens | Smallest-change rules (levels lite/full/ultra) that also cover reading only what is needed, no re-reads, Edit over whole-file rewrites and narrow commands; a codebase map. Guidance only: no capped reads, refusals or trimmed output. |
| Long sessions | Optional auto handoff, cache warming while you are away, project notes, resume hints, nudges, and a fresh-start tip when a change grows large. |

## Data

Cap. Nemo runs inside Claude Code and sends nothing anywhere on its own. Change snapshots, the cost ledger (`~/.config/cap-nemo/meter/`), project notes and CLAUDE.md edits stay on your machine. The prompt classifier, the learned-rules check, notes and summaries, and the optional cache keep-warm request use Claude Code's own model access, so they go to Anthropic like any other Claude Code request; each can be turned off in its setting. Data leaves your machine elsewhere only if you set `meter_webhookUrl`, which is empty by default. It then receives each task's cost row as JSON, with the task name only while `meter_sendNames` is on.

## Commands

| Command | |
|---|---|
| `/nemo` | open or close the Tree pane |
| `/nemo status`, `doctor [trace]`, `help`, `on|off <module>`, `selftest` | modules, checks, gate decisions; `selftest` runs only in a `cap-nemo-selftest-*` scratch repo |
| `/chum [on|off|status]` | assistant limits off / on |
| `/tree [path|open|keys]` | open or close the Tree pane (docks in the fullscreen layout) |
| `/history [N|--files]` | open or close the Changes pane (review, revert); with N or `--files`, print the list |
| `/inventory [plugins|mcp|web|skills|agents|all]` | open or close the Inventory pane; with a part, print it |
| `/handoff [now|dry|resume|continue|resend|away pause|resume|refresh on|off|distill [on|off]|review]` | continuity |
| `/nemo thrift [lite|full|ultra|off]` | token-thrift level |
| `/nemo review [target]`, `audit`, `debt [word]`, `gain` | reviews (sent to Claude as prompts) |
| `/nemo meter [on|off|import|board]` | the cost row, past sessions, the board page |
| `/nemo agents` | open or close the Agents pane |
| `/nemo guards [list|add <path>|rm|suggest|on|off|mode …]` | guards |
| `/nemo rules [queue|pause|resume|scan|dedupe|skills|targets|skip-all]` | learned rules |

Tools for Claude: `mcp__cap-nemo__progress` (plan progress) and `mcp__cap-nemo__step` (a subagent's steps).

### Panes

Tree, Changes, Inventory, Agents, Notes and Guards are separate panes; Claude Code draws its own tabs
between the ones that are open. Each command opens its pane (`/tree`, `/history`, `/inventory`,
`/nemo agents`; `/nemo` opens the Tree) and closes it when it is already the one shown. In Claude Code's
fullscreen layout (`/tui fullscreen`, 110+ columns) a pane docks beside the chat as a vertical split; on
the main screen it opens inline above the prompt (the Tree needs the dock). The Tree opens at session start
unless `tree_start` is off; a pane you closed by hand stays closed until you open it again. Colours are
Claude Code's theme colours, so the panes follow `/theme`. Where no pane can show (a `-p` run), the command
prints its text instead. Pane keys: [docs/keys.md](docs/keys.md).

## Settings

Every setting is a `/config` row named `cap-nemo.<module>_<option>` (88 in all; descriptions in
`.claude-plugin/plugin.json`). Each module can be switched off with its `<module>_enabled` setting or
`/nemo off <module>`. Language: English and German (`language`: auto, en, de).

## Limitations

- Mods are early access; the API declaration file is the authority. Re-run `claude plugin validate .` after
  Claude Code updates.
- A mod cannot switch the current session's permission mode: plan mode comes from the installer's default
  and Shift+Tab.
- The readability, destructive-command and plan-scope gates are heuristics and read command text only;
  scripts that run dangerous commands are not caught. Each gate has a bypass or a refusal cap.
- History snapshots contain whatever the tree holds (except `.env*`, `*.pem`, `*.key`); they stay local in
  `.claude-history/` (gitignored).
- In a narrow terminal the pane is not placed; holds then draw in the band above the prompt.
- No free upstream updates: `scripts/upstream-changes.sh` lists what changed in the sources Cap. Nemo ports.

## Develop

```sh
npm install                       # TypeScript, dev only
./scripts/sync-engine-types.sh    # the mod API types into .claude-plugin/types/
npx tsc -p . && claude plugin validate . && claude plugin test .
./scripts/selftest.sh             # end-to-end in a scratch repo, no model calls
```

Reference sources (study only) live next to the repo in `../cap-nemo-reference/`. Composition and API
findings: [docs/FEATURES.md](docs/FEATURES.md), [docs/VERIFIED.md](docs/VERIFIED.md). What came from where:
[docs/CAPABILITIES.md](docs/CAPABILITIES.md), [docs/PROVENANCE.md](docs/PROVENANCE.md).

MIT licensed. Contains code derived from MIT and Apache-2.0 projects; see [NOTICE](NOTICE).
