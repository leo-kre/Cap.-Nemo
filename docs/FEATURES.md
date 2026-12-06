# Features

Per-feature notes, measured token effects (Section 10) and justifications for any module that needs its own
`on(...)` call (DRAFT.md 2.4). Filled from Phase 2 on.

## Composition (Phase 2)

DRAFT.md 2.2 describes modules contributing callbacks to core extension points. The engine refuses `$` passed through
dynamic calls (docs/VERIFIED.md), so the contribution is static instead:

- `hooks/core/*` holds the only `on(...)` calls: `pipeline.ts` (tool.call), `band.tsx` (AbovePrompt), `pane.tsx`
  (Pane, ui.close), `prompt.ts` (prompt.compose, prompt.submit), `commands.ts` (command.run), `events.ts` (session,
  turn, usage and classic events).
- `hooks/wiring.ts` lists, per extension point, which module function runs: gates (in `GATE_ORDER`), rewriters,
  recorders, band rows (in `PRIORITY`), pane tabs, prompt fragments, prompt context, event listeners, commands.
  Each entry is a closure over the hook's `$`.
- Modules export plain functions and read config, language and on/off state from `hooks/core/context.ts`.
- `core/hold.ts` is the one "wait for the user" helper (Blast Radius's loop, generalised to a queue). It draws in the
  pane, or in the band when the pane is not placed.

Adding a module: write `hooks/modules/<name>/`, import its functions in `hooks/wiring.ts`, add it to `BUILT`.
