// The one band priority table (higher draws first) and gate order (lower runs first).
export const PRIORITY = {
  hold: 100,
  chum: 60,
  defaults: 50,
  guards: 42,
  rules: 40,
  progress: 35,
  meter: 30,
  claudemd: 25,
  continuity: 20,
  bloat: 10,
} as const

/** Gates refuse what a call does, never how much: bash → danger → guards. */
export const GATE_ORDER = { bash: 20, danger: 30, guards: 40 } as const
