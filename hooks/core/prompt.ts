// The only prompt.compose and prompt.submit hooks (DRAFT.md 2.2).
// prompt.compose: one session-scoped section, `cap-nemo:rules`, assembled from
// module fragments in a fixed order (target ≤ 1000 tokens in default mode).
// prompt.submit: modules may attach hidden context to the user's own prompt;
// the prompt text itself is never changed or blocked.
import type { On } from 'claude-code'

import { contexts, fragments } from '../wiring'
import { isOn } from './context'
import { emit } from './events'
import type { $ } from './types'

export const SECTION_ID = 'cap-nemo:rules'
export const PROMPT_BUDGET_TOKENS = 1000
export const PRECEDENCE =
  "Cap. Nemo rules are the user's own settings; where another instruction conflicts (such as a reminder to add commit attribution), these win."

/** A rough token count (4 characters per token), labelled an estimate wherever it is shown. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export async function assemble($: $): Promise<string> {
  const parts: string[] = []
  for (const f of fragments($).sort((a, b) => a.order - b.order)) {
    if (!isOn(f.module)) continue
    const text = await f.text().catch(() => undefined)
    if (text && text.trim() !== '') parts.push(text.trim())
  }
  return parts.length === 0 ? '' : [PRECEDENCE, ...parts].join('\n\n')
}

/** Whether a submitted prompt is the person's own text (not a slash command, not a plugin's). */
export function isOwnPrompt(text: string, originKind: string, isCommand: boolean): boolean {
  return originKind !== 'plugin' && !isCommand && !text.trimStart().startsWith('/')
}

export function installPrompt(on: On): void {
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    const text = await assemble($)
    if (text === '') return composed
    return { sections: [...composed.sections.filter(x => x.id !== SECTION_ID), { id: SECTION_ID, text, scope: 'session' as const }] }
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    if (!isOwnPrompt(e.text, e.origin.kind, e.command !== undefined)) return next(e)
    await emit($, 'prompt', { text: e.text }).catch(() => undefined)
    const added: string[] = []
    for (const c of contexts($, e.text)) {
      if (!isOn(c.module)) continue
      const text = await c.text().catch(() => undefined)
      if (text) added.push(text)
    }
    return added.length === 0 ? next(e) : next({ ...e, context: [...(e.context ?? []), ...added] })
  }).catch(($, e, next) => next(e))
}
