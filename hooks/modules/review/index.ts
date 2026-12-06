// review: /nemo review, audit, debt, gain. Each sends its prompt to Claude as the
// next turn (the prompts are Ponytail's skills, adapted; see prompts.ts).
import { s } from '../../core/context'
import type { $ } from '../../core/types'
import { AUDIT_PROMPT, DEBT_PROMPT, GAIN_PROMPT, REVIEW_PROMPT } from './prompts'

const PROMPTS = { review: REVIEW_PROMPT, audit: AUDIT_PROMPT, debt: DEBT_PROMPT, gain: GAIN_PROMPT } as const
export type ReviewKind = keyof typeof PROMPTS

/** Pure: the prompt text for a review command and its arguments. */
export function reviewPrompt(kind: ReviewKind, args: readonly string[]): string {
  const target = args.join(' ').trim()
  const label = kind === 'debt' ? 'Marker word' : 'Target'
  return target ? `${PROMPTS[kind]}\n\n${label}: ${target}` : PROMPTS[kind]
}

export async function reviewCommand($: $, kind: ReviewKind, args: readonly string[]): Promise<string> {
  // Sent once the command (or the band button's dispatch) is done, never from inside it.
  const text = reviewPrompt(kind, args)
  $.clock.after(0, () => void $.prompt.submit({ text }).catch(() => $.ui.toast(s()('review.failed'))))
  return s()('review.started', { kind })
}
