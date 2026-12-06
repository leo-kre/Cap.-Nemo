# Verified assumptions

Answers to DRAFT.md 0.3 and 15.5. Build used: **Claude Code 2.1.332**, macOS (Darwin 27), git 2.50.1, Node 26.
Method: the API declaration file this build writes (`claude-code.d.ts`, 29 564 lines), `claude plugin validate`,
`claude plugin test`, and a throwaway spike mod run headless with `claude -p "/nemospike" --plugin-dir <spike>`.
The slash command is answered by the mod itself, so the spike made **no model call**.

| # | Question | Answer | Evidence | Consequence |
|---|---|---|---|---|
| 1 | Can a mod set the default permission mode and model (G5)? | **Partly.** `/config` has rows `model` (options include `opusplan`) and `permissionMode` ("Default permission mode": default, plan, acceptEdits, auto, dontAsk). `$.config.set({ key, value })` changes them, but that writes the user's settings, the same as the installer would. No API sets the *current* session's permission mode. A `settings.read` hook answering `model: 'opusplan'` / `permissions.defaultMode: 'plan'` did **not** change the starting model of a headless run (`$.session.model()` stayed `claude-opus-5-5`); not yet tried interactively. A user's switch is visible: `classic.PostModelSwitch` (with `source`), `$.session.model()`, and `permission_mode` on every classic hook input. | spike output; types `ConfigRow`, `PostModelSwitch`, `BaseHookInput.permission_mode` | **Fallback applies** (as DRAFT.md says): `scripts/install.sh` writes `model: "opusplan"` and `permissions.defaultMode: "plan"` (only if unset, or with `--force-defaults`). At `session.start` the mod compares `$.session.model()` and `permission_mode` with the defaults and shows the recommendation row. **[Back to plan mode]** runs `/model opusplan` through `$.command.run`; the permission mode cannot be switched by a mod, so the row tells the user to press Shift+Tab. Phase 2 re-tests the `settings.read` hook in an interactive session; if it works there, it replaces the settings write. |
| 2 | One `Pane` with tabs and keyboard per tab? | **Yes.** One `ui.render` hook on `{ component: 'Pane' }` draws tab buttons (`hotkey: '1'..'6'`) and the active tab from `$.state`; pressing a tab button redraws. Tested on `terminal` and `desktop` with `claude plugin test`. Per-tab key handling beyond button hotkeys (j/k etc.) is filetree's own key code, ported in Phase 2b. | spike `tests/tabs.test.ts`: 1 pass | **One pane with tabs** (DRAFT.md 2.3 as written). |
| 3 | Do `/chum`, `/history`, `/nemo` register without command files? Subcommands, completion? | **Yes** for registration and arguments: `$.command.register({ name, description, argumentHint, aliases, immediate, isHidden })` plus a `command.run` hook; `e.args` is everything after the name (`"hello world"` arrived intact). **No** per-argument completion: only `argumentHint` (dim text after the name). | spike output; types `CommandSpec`, `CommandRunInput` | Subcommands are parsed from `e.args` by `core/commands.ts`; `argumentHint` lists them. |
| 4 | Can `$.process.run` run `git` and `diff` without a shell? | **Yes.** `$.process.run(['git','--version'])`, `['diff','--version']` and `['git','merge-file','-h']` all ran. Argv only, no shell; default timeout 30 s (max 10 min); stdout capped at 4 MiB; "git runs with repo hooks off". | spike output; types `process.run` | `core/git.ts` and the history 3-way revert (`git merge-file`) are feasible as designed. |
| 5 | What do `session.measure` / `$.session.usage()` give? | `{ startedAt, context: { window, ...fill once a response reported one }, rateLimits[], cost?: { usd } }`. `session.measure` is an observe-only event raised when context fill, a rate-limit window or cost moves, with `changed: ('context'|'rateLimits'|'cost')[]`. `$.session.usage({ breakdown })` adds a /context-style breakdown. | spike output (`window: 1000000`, `cost.usd: 0` before any turn); types `SessionUsage`, `SessionMeasureInput` | The `meter` module listens to `session.measure`; bloat signals read context fill from it. |
| 6 | Can `prompt.compose` append a session-scoped section? Replace a skill file? | **Yes.** A hook answers `next(e)`'s `{ sections }` with one more `{ id: 'cap-nemo:<name>', text, scope: 'session' }`; sections can also be replaced or dropped. | types `PromptComposeResult`, `PromptComposeSection` | Ponytail's `SKILL.md` text becomes the thrift fragment of the one Cap. Nemo section; no skill file needed. `skills/` stays empty. Subagents: `agent.spawn` / `classic.SubagentStart` carry the same text (replaces `ponytail-subagent.js`). |
| 7 | Can `$.tool.register` expose `progress` / `step` without an MCP server? | **Yes.** Registered at `session.start`, listed as `mcp__<plugin>__<name>` (`mcp__nemo-spike__step` in the spike), served by a `tool.call` or `tool.run` hook. | spike output (`toolreg`, `tools`) | No separate MCP server; tools are `mcp__cap-nemo__progress` and `mcp__cap-nemo__step`. |

## Findings beyond 0.3

- **`userConfig` field names cannot contain dots** (`userConfig.plan.maxNewFileLines: Invalid key in record`). The DRAFT's `capnemo.<feature>.<option>` names become fields `<feature>_<option>` (for example `plan_maxNewFileLines`), which `/config` and `$.config` show as `cap-nemo.plan_maxNewFileLines`. The `cap-nemo.` prefix comes from the plugin name. Every field is in `.claude-plugin/plugin.json`.
- **The band is one row per plugin.** The current reference says an `AbovePrompt` hook answers its own plugin's row and another mod's answer no longer blanks it; `AbovePromptList` hides or reorders rows. F6's collision is therefore smaller than Blast Radius's README says, but Cap. Nemo still draws one row and stacks its own sub-rows inside it (DRAFT.md 2.3 unchanged).
- **Engine types are 1.1 MB**, over the 1 MB that `claude plugin validate` reads for type-checking when the file sits in the plugin's own tree. They live in `.claude-plugin/types/` (gitignored, the folder the engine writes itself); `scripts/sync-engine-types.sh` fills it on a fresh clone so `tsc -p .` works. TypeScript is a dev dependency only.
- **`$` must be used statically** (found in Phase 2, `claude plugin validate` refuses otherwise). The engine reads every use of `$` from source. `$` may be passed to a function it can resolve: a top-level function of the file or a **named** import. It may be captured by a closure created inside the hook, and that closure may be called from anywhere. It may **not** be passed through a dynamic call (`deps.fn($)`, `table[i]($)`) or a namespace member (`mod.fn($)`). Consequence: modules cannot register callbacks that take `$`. `hooks/wiring.ts` builds, inside each core hook, closures over `$` that call module functions by name; the core runs those. Modules still never call `on(...)`.
- **State atoms must be declared in the file that reads or writes them.** `read`/`update` accept only an atom built with `atom(...)` from a literal `{ plugin, key }` in a `const` of the same file. Each file declares the atoms it uses (the contract in `types/index.d.ts` stays the single list of keys).
- **`claude plugin test` and `validate` scan the whole plugin folder**, so the reference clones moved out of the repo to `../cap-nemo-reference/` (they used to be in `reference/`, which also made their own test suites run).
- **A test's `$` is not the plugin's engine** (type `Engine`, not `EngineInterface`): plugin functions that take `$` are tested through the plugin's hooks (`$.command.run`, `$.ui.mount`, `$.tool.call`), not by calling them with the test's `$`.
- **Band buttons need hotkeys in a terminal** (found in the first interactive try): a click reaches a band button only in the fullscreen layout, and a `plain` Button without a hotkey draws as its bare label, indistinguishable from text. `core/band` now gives every shown button a digit (`withHotkeys`), pressable while the prompt is empty, and draws the band in a bordered box.
- **Holds use Claude Code's own modal dialog** (`$.ui.ask`, an AskUserQuestion call): it waits inside a `$` call (outside the 10 s budget), rejects when dismissed and when nobody can be asked (`-p`). A `ui.render` hook on `AskUserQuestion` draws the red details box above it. This replaces the pane/band drawing and the `sleep` loop.
- `settings.read` is hookable: a plugin's answer is what every reader of the merged settings reads. Not used yet (see row 1).

## 15.5 install items

| # | Item | Status |
|---|---|---|
| 1 | Exact JSON shape of `prependPlugins` | **Verified:** a string `"cap-nemo@cap-nemo"` in user settings; the debug log reads `prependPlugins from user settings: cap-nemo@cap-nemo` and `hooks module cap-nemo@cap-nemo loaded (… tier prepend)`. Earlier note: The types name `prependPlugins` / `appendPlugins` in user settings (without managed settings, a person's own plugins listed there load in that tier, unless a Team/Enterprise plan, a managed MCP server file or the HIPAA mod sets the list aside) but give no entry shape. Verified in Phase 11 when the installer is built, with a temp `HOME`. |
| 2 | Local folder marketplace enough for the prepend tier? | **Yes** (same run as row 1: installed from `claude plugin marketplace add <repo folder>`, read from the folder, tier prepend). Known: a folder marketplace whose entry is a relative path is read from the folder itself (edits apply after `/reload-plugins`). |
| 3 | `copyHash` | `claude plugin list --json` shows `readFromFolder: <repo>`: the installed plugin is read from the repo folder itself; edit the repo and run `/reload-plugins`. From types: applies to copies written from a remote origin; a folder marketplace is read in place, so the repo is the place to change code either way. To be confirmed in Phase 11. |
| 4 | `claude plugin list --json` | **Yes**, the flag exists on 2.1.332. |

## Acceptance check for Phase 1 (DRAFT.md)

- `claude plugin validate .`: passes (warnings only: no icon; directory-profile notes).
- `tsc -p .`: clean.
- `claude --plugin-dir .` starts with the empty core: `claude -p "/nemo status" --plugin-dir .` prints the module list (all "not built").
- This file answers all 0.3 items; fallback for item 1 noted.
- `docs/CAPABILITIES.md` lists every upstream capability; merged rows and the four decisions approved 2026-12-06.

## Acceptance check for Phase 2 (DRAFT.md)

- Band rules (danger alone, ≤ 3 rows, +N): `tests/core.test.ts` "band layout", pass.
- Gate order, first deny wins, a throwing gate denies, an off module is skipped: "pipeline", pass.
- Two tabs share the pane without key conflicts; conflicts are found: "pane keymap", pass (tab rendering itself: Phase 1 spike).
- `/nemo status` lists all modules: "commands", pass (through the plugin's own command.run hook).
- 🎣 marker in the band; the defaults row after a manual model switch, and Keep hides it: `tests/ui.test.tsx`, pass.
- "A fresh session starts in plan mode on opusplan": **not a mod capability** (row 1 above). It holds once the
  installer (Phase 11) writes the two settings; until then the defaults row recommends switching back.
- Not yet covered by a test: the hold loop end to end (needs a gate that holds; covered with the `danger` module in Phase 2b).
- `claude plugin validate .` passes; `tsc -p .` clean; 31 tests pass.

## Phase 11 (installer) acceptance, temp HOME on macOS

1. `--dry-run` changed no file and printed the planned diff.
2. `--yes` twice: the second run printed no change lines.
3. A settings file with unrelated hooks, theme, another plugin and `model: "opus"`: unrelated keys unchanged, `model` kept (`--force-defaults` would set opusplan), a conflicting `ponytail@ponytail` disabled.
4. A corrupt settings file: exit 3, file byte-identical.
5. Real install (no `--dev`) into a clean HOME: `claude plugin list --json` shows `cap-nemo@cap-nemo` enabled at user scope; `claude -p "/nemo status"` in a fresh project answers from the installed mod, tier prepend.
6. `--uninstall`: settings byte-identical to the pre-install file (entries removed, defaults restored, disabled plugin re-enabled).
7. Not done: handing the repository to a fresh Claude instance with only INSTALL.md (needs a published URL), and a Linux account.

## End-to-end (scripts/selftest.sh, all modules loaded)

14/14 pass: dirty-branch revert keeps the user's hunk, revert of entry 1, conflicting later edit writes nothing, external edits logged as an EXT row, a created file is deleted on revert only while unchanged, /history, .gitignore entries, the CLAUDE.md block added once with the user's text kept.
