// Derived from anthropics/claude-code-playground@569c5283d9a0 claude-code/mods/blast-radius/hooks/blast-radius.mjs (Apache-2.0), modified.
// Modifications: the single-call hold is generalised into a queue shared by every
// Cap. Nemo dialog (destructive commands, commit hygiene, guarded paths); instead
// of a pane with Proceed/Cancel and a sleep loop, it opens Claude Code's own modal
// dialog ($.ui.ask) and draws the red details box above it (core/pane, ui.render
// on AskUserQuestion); strings are translated.
//
// "Hold until the user answers": $.ui.ask waits inside a `$` call, which does not
// count against the hook's 10 s budget. Cancel is the first option; Esc (dismiss),
// an interrupted turn, 10 minutes without an answer, or nobody to ask (a `-p`
// run) all refuse.
import { atom, update } from 'claude-code'

import { s } from './context'
import type { $, Tone } from './types'

const holdTickAtom = atom({ plugin: 'cap-nemo', key: 'holdTick' } as const, 0)

export type Hold = {
  owner: string
  title: string
  /** One line: what would happen. */
  summary: string
  lines: readonly string[]
  more?: number
  note?: string
  tone: Extract<Tone, 'warn' | 'danger'>
  proceedLabel?: string
  cancelLabel?: string
}
export type HoldAnswer = 'proceed' | 'cancel' | 'timeout' | 'interrupted' | 'nobody' | 'error'
/** A hold in the queue; `question` is the dialog's text, how the details box finds its dialog. */
export type Held = Hold & { id: number; startedAt: number; question: string }

export const HOLD_LIMIT_MS = 10 * 60 * 1000

// The holds waiting now, oldest first; the first one's dialog is open.
const queue: Held[] = []
let nextId = 1

export function currentHold(): Held | undefined {
  return queue[0]
}

export function waitingCount(): number {
  return Math.max(0, queue.length - 1)
}

async function changed($: $): Promise<void> {
  await update($, holdTickAtom, n => n + 1)
}

/** Resolves when `signal` aborts (never otherwise). */
function aborted(signal: AbortSignal): Promise<'interrupted'> {
  return new Promise(resolve => {
    if (signal.aborted) resolve('interrupted')
    else signal.addEventListener('abort', () => resolve('interrupted'), { once: true })
  })
}

/** Pure: the dialog's question (it must end in a question mark) and its two options, Cancel first. */
export function dialogOf(hold: Hold): { question: string; options: [string, string] } {
  const t = s()
  const cancel = hold.cancelLabel ?? t('hold.cancel')
  const proceed = hold.proceedLabel ?? t('hold.proceed')
  return { question: `${hold.title}: ${hold.summary}. ${t('hold.question')}`, options: [cancel, proceed] }
}

// One dialog at a time: each hold waits for the ones before it.
let chain: Promise<unknown> = Promise.resolve()

/** Holds until the person answers; the caller refuses unless the answer is 'proceed'. */
export async function ask($: $, signal: AbortSignal, hold: Hold): Promise<HoldAnswer> {
  const mine: Held = { ...hold, id: nextId++, startedAt: await $.clock.now(), question: dialogOf(hold).question }
  queue.push(mine)
  await changed($)
  const turn = chain.then(async (): Promise<HoldAnswer> => {
    if (signal.aborted) return 'interrupted'
    if ((await $.session.surfaces().catch(() => [])).length === 0) return 'nobody'
    const { options } = dialogOf(hold)
    const question = mine.question
    await changed($) // the details box above the dialog draws this hold now
    let timer: { cancel: () => void } | undefined
    const timeout = new Promise<'timeout'>(resolve => {
      timer = $.clock.after(HOLD_LIMIT_MS, () => resolve('timeout'))
    })
    const answered = $.ui
      .ask(question, { header: 'Cap. Nemo', options })
      .then(label => (label === options[1] ? ('proceed' as const) : ('cancel' as const)), () => 'cancel' as const)
    try {
      return await Promise.race([answered, timeout, aborted(signal)])
    } finally {
      timer?.cancel()
    }
  })
  chain = turn.catch(() => undefined)
  try {
    return await turn
  } catch {
    return 'error' // anything unexpected refuses
  } finally {
    const at = queue.indexOf(mine)
    if (at >= 0) queue.splice(at, 1)
    await changed($).catch(() => undefined)
  }
}

export type HoldRow = { kind: 'title' | 'summary' | 'line' | 'dim'; text: string }

/** Rows a text costs above the dialog: one, and one more for each 40 columns (Claude Code's count). */
export function rowCost(text: string): number {
  return 1 + Math.floor(Math.max(0, [...text].length - 1) / 40)
}

/**
 * Pure: the details box's rows within `budget` rows (12 on the terminal, 48
 * elsewhere), its two border rows included. A tree past the budget is skipped
 * by Claude Code, so lines that do not fit become a "+ N more" row. The title
 * and summary always show, cut to two rows each.
 */
export function fitHold(hold: Pick<Hold, 'title' | 'summary' | 'lines' | 'more' | 'note'>, queued: string | undefined, budget: number): HoldRow[] {
  const cut = (text: string, rows: number) => {
    const max = rows * 40
    const chars = [...text]
    return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`
  }
  const head: HoldRow[] = [
    { kind: 'title', text: cut(`⚠ ${hold.title}`, 1) },
    { kind: 'summary', text: cut(hold.summary, 2) },
  ]
  const tail: HoldRow[] = []
  if (hold.note) tail.push({ kind: 'dim', text: cut(hold.note, 2) })
  if (queued) tail.push({ kind: 'dim', text: cut(queued, 1) })
  let left = budget - 2 - [...head, ...tail].reduce((n, r) => n + rowCost(r.text), 0)
  const lines: HoldRow[] = []
  const all = hold.lines.map(l => `  ${cut(l, 1).trimEnd()}`)
  let more = hold.more ?? 0
  for (let i = 0; i < all.length; i++) {
    const text = all[i]!
    const remaining = all.length - i - 1 + more
    // keep one row for the "+ N more" line while anything would be left out
    if (rowCost(text) <= left - (remaining > 0 ? 1 : 0)) {
      lines.push({ kind: 'line', text })
      left -= rowCost(text)
    } else {
      more += all.length - i
      break
    }
  }
  if (more > 0 && left >= 1) lines.push({ kind: 'dim', text: `  + ${more}` })
  return [...head, ...lines, ...tail]
}

/** The deny text for an answer other than proceed. */
export function refusal(answer: HoldAnswer, what: string): string {
  const why = answer === 'proceed' ? '' : s()(`hold.why.${answer}`)
  return `Cap. Nemo held this and did not run it: ${why}. It would have: ${what}. Do not retry it unless the user asks you to.`
}
