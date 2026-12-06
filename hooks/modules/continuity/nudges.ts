// Derived from cablate/ctx-handoff-mod@5a55084bd533 hooks/loops.ts, lang.ts and the Stop check in register.ts (MIT), modified.
// Modifications: English messages, English/German language detection only, rebuilt on the core.
//
// Nudges (no model calls): the same failure twice, "done" without a check, and
// a reply that drifts out of the person's language.
import type { ToolCallInput, ToolCallResult } from 'claude-code'

import { cfg } from '../../core/context'

// ---- repeated failure ---------------------------------------------------------------

const TRANSIENT = /\b(timed? ?out|ETIMEDOUT|ECONNRESET|503|502|429|rate limit|temporarily|still loading|try again later)\b/i
let lastFailure = { key: '', count: 0 }

/** Pure: the same failure, with numbers and paths blurred. */
export function failureKey(tool: string, text: string): string {
  return `${tool}:${text.replace(/\d+/g, 'N').replace(/\/[\w./-]+/g, '<path>').slice(0, 200)}`
}

/** Pure: the nudge for the n-th identical failure in a row, if any. */
export function retryNudge(tool: string, text: string, count: number): string | undefined {
  if (count !== 2 && count !== 4) return undefined
  if (TRANSIENT.test(text)) return 'Cap. Nemo: this looks temporary. Wait a moment and try once more; if it fails again, change approach.'
  const advice =
    tool === 'Edit' || tool === 'MultiEdit' ? ' Check the exact text with Grep or Read first, and make one change per Edit.'
    : tool === 'Read' ? ' Check the path with Glob first.'
    : ''
  return `Cap. Nemo: the same call failed ${count} times in a row for the same reason. Find the cause and change approach instead of retrying as is.${advice}`
}

export async function retryOutput(e: ToolCallInput, result: ToolCallResult): Promise<ToolCallResult | undefined> {
  if (!cfg().bool('continuity_retryNudge', true) || result.deny !== undefined) return undefined
  if (!result.isError) {
    lastFailure = { key: '', count: 0 }
    return undefined
  }
  const tool = String(e.tool)
  const key = failureKey(tool, String(result.text ?? ''))
  lastFailure = key === lastFailure.key ? { key, count: lastFailure.count + 1 } : { key, count: 1 }
  const nudge = retryNudge(tool, String(result.text ?? ''), lastFailure.count)
  return nudge ? { ...result, context: [...(result.context ?? []), nudge] } : undefined
}

// ---- "done" without a check ---------------------------------------------------------

const CHECK = /\b(test|tests|pytest|jest|vitest|mocha|cargo (test|build|check)|go (test|build|vet)|npm (run )?(test|build|lint|typecheck)|pnpm (test|build|lint)|yarn (test|build|lint)|tsc|make( test| check)?|ruff|mypy|eslint|gradle (test|build)|mvn (test|verify))\b/
const DONE = /\b(done|finished|complete[d]?|fixed|implemented|all set|ready|erledigt|fertig|behoben|umgesetzt)\b/i
const DOC = /\.(md|txt|rst|adoc)$|(^|\/)(docs?|\.claude|tmp)\//

let edited = false
let checkedAfterEdit = true
let askedThisTurn = false

export function onNudgeToolDone(e: ToolCallInput, result: ToolCallResult): void {
  const tool = String(e.tool)
  const ok = result.deny === undefined && !result.isError
  const input = e as unknown as Record<string, unknown>
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool) && ok) {
    const path = String(input.file_path ?? input.notebook_path ?? '')
    if (!DOC.test(path)) {
      edited = true
      checkedAfterEdit = false
    }
  }
  if (tool === 'Bash' && CHECK.test(String(input.command ?? ''))) checkedAfterEdit = ok
}

export function onNudgePrompt(): void {
  edited = false
  checkedAfterEdit = true
  askedThisTurn = false
}

/** Pure: the Stop re-prompt, when Claude says done after unchecked code edits. */
export function doneCheck(answer: string, state: { edited: boolean; checked: boolean; asked: boolean; stopHookActive: boolean }): string | undefined {
  if (!state.edited || state.checked || state.asked || state.stopHookActive || !DONE.test(answer)) return undefined
  return 'Cap. Nemo: you edited code this turn and no test, build or check passed since. Verify it now and show the result, or say plainly what failed or could not be verified. End with one of: done and tested · changed but not tested (why) · waiting for your decision.'
}

export function stopReason(answer: string, stopHookActive: boolean): string | undefined {
  if (!cfg().bool('continuity_doneCheck', true)) return undefined
  const reason = doneCheck(answer, { edited, checked: checkedAfterEdit, asked: askedThisTurn, stopHookActive })
  if (reason) askedThisTurn = true
  return reason
}

// ---- reply language -----------------------------------------------------------------

const GERMAN = /\b(und|der|die|das|nicht|ist|ich|du|wir|bitte|mit|auch|auf|für|wie|kannst|soll|eine?n?|dem|den|warum|wieso)\b/gi
const ENGLISH = /\b(the|and|is|are|not|you|with|please|this|that|what|why|should|can|for|it)\b/gi

/** Pure: 'de', 'en' or null (too short or code). */
export function languageOf(text: string): 'de' | 'en' | null {
  const prose = text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/[\w./-]+\/[\w./-]+/g, ' ')
  const de = (prose.match(GERMAN) ?? []).length
  const en = (prose.match(ENGLISH) ?? []).length
  if (de + en < 4) return null
  return de > en ? 'de' : 'en'
}

let userLang: 'de' | 'en' | null = null
let pendingNudge = ''

export function onLanguagePrompt(text: string): void {
  const l = languageOf(text)
  if (l) userLang = l
}

export function onLanguageAnswer(answer: string): void {
  const setting = cfg().str('continuity_replyLanguage', 'auto')
  if (setting === 'off') return
  const want = setting === 'en' || setting === 'de' ? setting : userLang
  const got = languageOf(answer)
  if (want && got && got !== want) pendingNudge = want === 'de' ? 'Cap. Nemo: the user writes German; reply in German (code, commands and paths stay as they are).' : 'Cap. Nemo: the user writes English; reply in English.'
}

/** The language nudge, once, with the next prompt. */
export async function languageContext(): Promise<string | undefined> {
  const n = pendingNudge
  pendingNudge = ''
  return n || undefined
}
