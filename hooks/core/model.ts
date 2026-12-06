// One place for cheap model calls (DRAFT.md 2.3 "Cheap model calls"): the plan
// classifier, the rules check, the commit reason and CLAUDE.md patches all go
// through here, so /nemo doctor can show how many were made this session.
import type { $ } from './types'

const counts = new Map<string, number>()

export function modelCalls(): ReadonlyMap<string, number> {
  return counts
}

export type Ask = { purpose: string; model: string; system?: string; prompt: string; maxTokens?: number }

/** One completion; resolves the reply text, or null when the model did not answer. */
export async function complete($: $, ask: Ask): Promise<string | null> {
  counts.set(ask.purpose, (counts.get(ask.purpose) ?? 0) + 1)
  try {
    const r = await $.model.complete({
      model: ask.model,
      prompt: ask.prompt,
      ...(ask.system ? { system: ask.system } : {}),
      maxTokens: ask.maxTokens ?? 400,
      effort: 'low',
    })
    return r.isAnswered ? r.text : null
  } catch {
    return null
  }
}

/** Parses the first JSON object in a reply; null when there is none or it does not parse. */
export function firstJson(text: string | null): Record<string, unknown> | null {
  if (!text) return null
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1))
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}
