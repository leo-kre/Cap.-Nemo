// The only tool.call hook (DRAFT.md 2.2, Phase 2 step 1).
// Order: gates in declared order (first deny wins), then rewriters, then
// recorders (`before` runs before the tool: history snapshots there), the tool,
// recorders' `after`, and the passive `tool.done` event.
// Fail-closed: a gate that throws denies; the hook's .catch denies when the hook
// itself crashed before calling next (F4).
import type { On, ToolCallInput } from 'claude-code'

import { answer, gates, outputs, recorders, rewriters } from '../wiring'
import { isOn, s } from './context'
import { emit } from './events'
import type { GateEntry } from './types'

export type TraceEntry = { at: number; tool: string; gate: string; verdict: 'pass' | 'deny' | 'error'; reason?: string }

const TRACE_MAX = 40
const trace: TraceEntry[] = []

export function lastDecisions(): readonly TraceEntry[] {
  return trace
}

/** Runs the gates in order. Pure apart from the gates, so it is unit-tested directly. */
export async function runGates(
  tool: string,
  list: readonly GateEntry[],
  on: (module: GateEntry['module']) => boolean,
  errorText: (gate: string) => string,
): Promise<{ deny?: string; trace: TraceEntry[] }> {
  const out: TraceEntry[] = []
  const at = Date.now()
  for (const gate of [...list].sort((a, b) => a.order - b.order)) {
    if (!on(gate.module)) continue
    try {
      const verdict = await gate.run()
      if (verdict !== undefined) {
        out.push({ at, tool, gate: gate.id, verdict: 'deny', reason: verdict.deny })
        return { deny: verdict.deny, trace: out }
      }
      out.push({ at, tool, gate: gate.id, verdict: 'pass' })
    } catch (error) {
      const reason = errorText(gate.id)
      out.push({ at, tool, gate: gate.id, verdict: 'error', reason: `${reason} (${String(error).slice(0, 200)})` })
      return { deny: reason, trace: out }
    }
  }
  return { trace: out }
}

export function installPipeline(on: On): void {
  on('tool.call', async ($, e, next) => {
    const own = answer($, e)
    if (own) return (await own()) as never
    const verdict = await runGates(String(e.tool), gates($, e, next.signal), isOn, gate => s()('gate.error', { gate }))
    trace.push(...verdict.trace)
    trace.splice(0, Math.max(0, trace.length - TRACE_MAX))
    if (verdict.deny !== undefined) return { deny: verdict.deny }

    let input: ToolCallInput = e
    const notes: string[] = []
    for (const r of rewriters($)) {
      if (!isOn(r.module)) continue
      const changed = await r.run(input).catch(() => undefined)
      if (changed?.input) input = changed.input
      if (changed?.note) notes.push(changed.note)
    }
    const recs = recorders($, input).filter(r => isOn(r.module))
    for (const r of recs) if (r.before) await r.before().catch(() => undefined)

    let result = await next(input)
    for (const o of outputs($, input)) {
      if (isOn(o.module)) result = (await o.run(result).catch(() => undefined)) ?? result
    }
    if (notes.length > 0 && result.deny === undefined) result = { ...result, context: [...(result.context ?? []), ...notes] }

    for (const r of recs) if (r.after) await r.after(result).catch(() => undefined)
    await emit($, 'tool.done', { e: input, result }).catch(() => undefined)
    return result
  }).catch(($, e, next) =>
    next.called ? next(e) : { deny: 'Cap. Nemo: its tool check crashed, so this call was refused to stay safe. Tell the user; they can run /nemo doctor.' },
  )
}
