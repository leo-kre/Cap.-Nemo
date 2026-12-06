// Shared colours (Cap. Nemo's one palette). Tones: info is quiet, tip calm,
// warn amber, danger bright red (the commit-hygiene hold is the brightest thing on screen).
import type { Tone } from '../types'

// Claude Code's theme keys, so every colour follows the person's /theme.
export const TONE_COLOR: Record<Tone, string> = {
  info: 'inactive',
  tip: 'suggestion',
  warn: 'warning',
  danger: 'error',
}

/** Activity colours shared by the Tree and Changes tabs. */
export const ACTIVITY = { read: '#a855f7', write: '#f97316', commit: '#22c55e', external: 'inactive' } as const
