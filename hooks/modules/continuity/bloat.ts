// The fresh-start tip (Section 9, PLAN 6.1): when the current change grows large,
// a calm row offers to start fresh with the context kept. A tip, never a
// warning: nothing is refused, typing goes on, and it can be ignored forever.
import { atom, read, update } from 'claude-code'

import { cfg, s } from '../../core/context'
import { changes, parseAreas, repoRoot } from '../../core/git'
import type { $, RowView } from '../../core/types'
import { countedAreas } from '../commits/analyze'
import { areaOf } from '../../core/git'
import type { Entry } from '../history/log'
import { present } from './handoff'

const bloatAtom = atom(
  { plugin: 'cap-nemo', key: 'bloat' } as const,
  { taskStartTurn: 0, prompts: 0, snoozedUntilTurn: 0, suppressed: false, taskStartEntry: 0, reason: '' },
  { shape: 'bloat-2' },
)
const historyAtom = atom({ plugin: 'cap-nemo', key: 'history' } as const, [] as Entry[], { shape: 'history-2' })
const turnAtom = atom({ plugin: 'cap-nemo', key: 'turn' } as const, 0)

export type Signals = { contextPercent: number; files: number; lines: number; areas: number; prompts: number }

/** Pure: the reason for the tip, or null. Any two signals, or context alone at 70 %. */
export function bloatReason(x: Signals, limits: { contextPercent: number; files: number; lines: number }): string | null {
  const hits: string[] = []
  if (x.contextPercent >= limits.contextPercent) hits.push(`context ${Math.round(x.contextPercent)}%`)
  if (x.files >= limits.files) hits.push(`${x.files} files changed`)
  if (x.lines >= limits.lines) hits.push(`${x.lines} lines changed`)
  if (x.areas >= 3) hits.push(`${x.areas} areas`)
  if (x.prompts >= 12) hits.push(`${x.prompts} prompts`)
  if (x.contextPercent >= 70 || hits.length >= 2) return hits.join(', ')
  return null
}

export async function onBloatSession($: $): Promise<void> {
  const entries = await read($, historyAtom)
  await update($, bloatAtom, () => ({ taskStartTurn: 0, prompts: 0, snoozedUntilTurn: 0, suppressed: false, taskStartEntry: entries.at(-1)?.id ?? 0, reason: '' }))
}

export async function onBloatPrompt($: $): Promise<void> {
  await update($, bloatAtom, b => ({ ...b, prompts: b.prompts + 1 }))
}

export async function onBloatTurn($: $): Promise<void> {
  if (!cfg().bool('bloat_enabled', true)) return
  const b = await read($, bloatAtom)
  if (b.suppressed) return
  const usage = await $.session.usage().catch(() => undefined)
  const contextPercent = usage?.context.percent ?? (usage?.context.tokens && usage.context.window ? (100 * usage.context.tokens) / usage.context.window : 0)
  const entries = (await read($, historyAtom)).filter(e => e.id > b.taskStartEntry && e.kind === 'claude')
  const files = new Set(entries.flatMap(e => e.files.map(f => f.path))).size
  const root = await repoRoot($)
  const list = root ? ((await changes($, root)) ?? []) : []
  const lines = list.reduce((n, c) => n + c.added + c.removed, 0)
  const areas = countedAreas(list.map(c => areaOf(c.path, parseAreas(cfg().str('commit_areas', ''))))).length
  const reason = bloatReason({ contextPercent, files, lines, areas, prompts: b.prompts }, { contextPercent: cfg().num('bloat_contextPercent', 55), files: cfg().num('bloat_turnFiles', 10), lines: cfg().num('bloat_turnLines', 600) })
  await update($, bloatAtom, x => ({ ...x, reason: reason ?? '' }))
}

export async function bloatRow($: $): Promise<RowView | null> {
  const b = await read($, bloatAtom)
  const turn = await read($, turnAtom)
  if (!b.reason || b.suppressed || b.snoozedUntilTurn > turn) return null
  const t = s()
  const cooldown = Math.max(1, cfg().num('bloat_cooldownTurns', 6))
  return {
    text: t('bloat.tip', { reason: b.reason }),
    buttons: [
      { key: 'bloat-fresh', label: t('bloat.fresh'), onPress: () => freshChange($) },
      { key: 'bloat-later', label: t('bloat.later'), onPress: () => update($, bloatAtom, x => ({ ...x, snoozedUntilTurn: turn + cooldown })) },
      { key: 'bloat-never', label: t('bloat.never'), onPress: () => update($, bloatAtom, x => ({ ...x, suppressed: true })) },
    ],
  }
}

/** [Fresh change]: mark where this task's history ends, suggest a commit, hand off and continue fresh. */
export async function freshChange($: $): Promise<void> {
  const root = (await repoRoot($)) ?? (await $.session.cwd())
  const last = (await read($, historyAtom)).at(-1)?.id ?? 0
  const key = `history:boundaries:${root}`
  const marks = ((await $.store.get(key).catch(() => undefined)) as number[] | undefined) ?? []
  if (last > 0) await $.store.set(key, [...marks, last].slice(-20))
  const dirty = root ? ((await changes($, root)) ?? []).length : 0
  if (dirty > 0) $.ui.toast(s()('bloat.commitFirst', { n: dirty }))
  present($, 'fresh')
}
