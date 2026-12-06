# Installing Cap. Nemo (instructions for a Claude Code instance)

## What this is

Cap. Nemo is a Claude Code mod: plan-first behaviour, small atomic commits, readable shell commands,
reversible changes and one pane for the file tree, change history, inventory, agents, notes and guards.
The installer registers this repository as a local marketplace, installs the plugin at user scope, seats it
in the outer (`prepend`) mod tier and sets plan mode and `opusplan` as defaults.

**Do not:** edit managed or policy settings, run anything with `sudo`, skip or delete the settings backup,
or run the test suite or the development phases (`.draft/`, `docs/`): this file is only for installing.

## Steps

1. `git clone <repository URL> cap-nemo && cd cap-nemo` (skip if you are already in the repository).
2. `./scripts/install.sh --dry-run`
3. Show the user the planned changes exactly as printed, and ask the questions below that apply.
4. Only after the user agreed: `./scripts/install.sh --yes` plus the flags their answers call for.

### Questions you may ask the user (nothing else)

1. If the dry run lists plugins Cap. Nemo replaces: disable them? They stay installed. (`--yes` disables them.)
2. If the dry run says `model` or `permissions.defaultMode` is "kept": overwrite with `opusplan` / `plan`?
   Default: keep the user's value. Yes → add `--force-defaults`.
3. Create the optional launcher wrapper (an alias the user adds to their shell rc themselves)? Default: no.
   Yes → add `--wrapper`.
4. Scan past Claude Code sessions for corrections to turn into rules (runs at the next session start; every
   rule needs the user's approval)? No default. Yes → `--scan-history`; no → `--no-scan-history`.

## If a step fails

| Exit | Meaning | Fix |
|---|---|---|
| 2 | Preflight failed: `claude` missing or older than 2.1.306, no `git`, Node older than 18, `~/.claude` not writable | Install or update what the message names (`claude update` for Claude Code), then rerun |
| 3 | `~/.claude/settings.json` is not valid JSON; nothing was changed | Ask the user to fix the file (or restore a `settings.json.cap-nemo.bak.*`), then rerun |
| 4 | `claude plugin marketplace add` / `install` failed | Run the command the message prints; if it still fails, report its output |
| 5 | Verification failed | Report the FAIL lines; undo with `./scripts/install.sh --uninstall` |

The `prependPlugins` entry is the string `"cap-nemo@cap-nemo"` in user settings (verified on 2.1.332:
the debug log reads `tier prepend`). On a Team or Enterprise plan, or with a managed MCP server file,
Claude Code sets that list aside: the plugin then loads in the normal `user` tier, which works the same
except that other mods may run before it. Say so in the report if the user is on such a plan.

## Verify

`./scripts/install.sh --check` (add `--smoke` for one `claude -p "/nemo status"` call, which costs no model
tokens). Then tell the user to start a new Claude Code session and look for 🎣 above the prompt, and to run
`/nemo status` and `/nemo doctor`.

## Report back in this form

```
Cap. Nemo <version from .claude-plugin/plugin.json> installed
Changes made: <the lines the installer printed with "->">
Left unchanged: <the "kept" lines, and anything the user declined>
Backup: <path the installer printed>
Checks: <pass/FAIL lines of --check>
History scan: <yes|no>, runs at the next session start
```

## Uninstall

`./scripts/install.sh --uninstall` removes the plugin, its settings entries and the defaults it set (only if
they still have the installer's values), re-enables plugins it disabled, and keeps the backups.
