// Derived from JohnnyVizz/claude-kit@c871c153ead5 plugins/savvy-progress/hooks/register.tsx (MIT), modified.
// Modifications: the bar tracks the approved Cap. Nemo plan (and the `progress`
// tool), not savvy-flow; the panel becomes the Agents tab of the one pane; the
// price table is shared with the meter; one walking crab instead of per-tier
// props (the tiers belong to savvy-flow); English and German only.
//
// progress: a plan progress row above the prompt, the Agents tab (running,
// finished, planned subagents with model, effort, steps, context, cost, time),
// and the tools `progress` (main session only) and `step` (a worker's own steps).
import { atom, read, update } from 'claude-code'
import type { RenderElement, RenderInput, ToolCallInput } from 'claude-code'

import { cfg, s } from '../../core/context'
import { showPane } from '../../core/pane'
import type { $, CoreEvents, RowView } from '../../core/types'
import type { NemoAgentRun } from '../../../types'

export type Phase = 'plan' | 'design' | 'delegate' | 'review' | 'close'
export const PHASES: readonly Phase[] = ['plan', 'design', 'delegate', 'review', 'close']
export type Flow = { title: string; total: number; done: number; phase: Phase; finished: boolean; tasks: { title: string; after: number[] }[] }

const flowAtom = atom({ plugin: 'cap-nemo', key: 'flow' } as const, null as Flow | null, { shape: 'flow-1' })
const agentsAtom = atom({ plugin: 'cap-nemo', key: 'agents' } as const, [] as NemoAgentRun[], { shape: 'agents-2' })
const nowAtom = atom({ plugin: 'cap-nemo', key: 'now' } as const, 0)
const planAtom = atom(
  { plugin: 'cap-nemo', key: 'plan' } as const,
  null as { id: string; title: string; steps: string[]; files: string[]; done: number; approvedAt: number } | null,
  { shape: 'plan-1' },
)

export const STEP_BRIEF =
  '\n\nReport progress with the `mcp__cap-nemo__step` tool: right after reading this brief, call it with `total` (your plan in 3-8 steps) and `done: 0`, then again as each step finishes.'

// ---- prices (shared with the meter's estimates) ----------------------------------

type Price = [input: number, output: number, cacheRead: number, cacheWrite: number]
const PRICES: [RegExp, Price][] = [
  [/(fable|mythos)-5-1/, [10, 50, 0.25, 20]],
  [/fable|mythos/, [10, 50, 1, 20]],
  [/opus-5-5/, [4, 20, 0.2, 8]],
  [/opus/, [5, 25, 0.5, 10]],
  [/sonnet-5-5/, [2, 10, 0.1, 4]],
  [/sonnet-5/, [2, 10, 0.2, 4]],
  [/sonnet/, [3, 15, 0.3, 6]],
  [/haiku-5-5/, [0.1, 0.5, 0.01, 0.2]],
  [/haiku/, [1, 5, 0.1, 2]],
]
const HAIKU_LONG: Price = [0.5, 2.5, 0.05, 1]
type Usage = CoreEvents['agent.step']['usage']

/** An estimate from list prices (USD per million tokens), not a bill. */
export function costOf(model: string, u: Usage): number {
  const prompt = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
  const id = model.toLowerCase()
  const p = /haiku-5-5/.test(id) && prompt > 100_000 ? HAIKU_LONG : (PRICES.find(([re]) => re.test(id))?.[1] ?? [4, 20, 0.2, 8])
  return (u.input_tokens * p[0] + u.output_tokens * p[1] + u.cache_read_input_tokens * p[2] + u.cache_creation_input_tokens * p[3]) / 1_000_000
}

export const windowOf = (model: string) => (/\[1m\]|-1m/.test(model) ? 1_000_000 : 200_000)
const norm = (x: string) => x.trim().toLowerCase()

// ---- tools -------------------------------------------------------------------------

export async function registerProgressTools($: $): Promise<void> {
  await $.tool.register({
    name: 'progress',
    description:
      'Report progress of the approved plan to the progress row above the prompt and the Agents tab. Call it when the plan is set (title, total, tasks, phase), each time a step is accepted (done), when switching phase or re-planning, and once at the end with finished: true. Fields left out keep their value. Main session only.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        total: { type: 'integer', minimum: 0 },
        done: { type: 'integer', minimum: 0 },
        phase: { type: 'string', enum: [...PHASES] },
        finished: { type: 'boolean' },
        tasks: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, after: { type: 'array', items: { type: 'integer' } } }, required: ['title'] } },
      },
    },
  })
  await $.tool.register({
    name: 'step',
    description: 'For subagents: report progress on your own task to the Agents tab. Call it with `total` (3-8 steps) and `done: 0` after reading the brief, then as each step finishes. Cheap and silent.',
    inputSchema: { type: 'object', properties: { done: { type: 'integer', minimum: 0 }, total: { type: 'integer', minimum: 1 }, note: { type: 'string' } }, required: ['done'] },
    isDeferred: false,
  })
}

/** Pure: a flow with a progress report merged in. */
export function merge(prev: Flow | null, input: Partial<Flow>): Flow {
  const base: Flow = prev && !prev.finished ? prev : { title: '', total: 0, done: 0, phase: 'plan', finished: false, tasks: [] }
  const tasks = input.tasks ?? base.tasks
  return {
    title: input.title ?? base.title,
    total: input.total ?? (input.tasks ? input.tasks.length : base.total),
    done: input.done ?? base.done,
    phase: input.phase && PHASES.includes(input.phase) ? input.phase : base.phase,
    finished: input.finished ?? false,
    tasks,
  }
}

async function autoOpen($: $, reason: 'plan' | 'agent'): Promise<void> {
  const mode = cfg().str('progress_autoOpen', 'plan')
  if (reason === 'agent' && mode !== 'any') return
  const key = `progress:opened:${await $.session.id()}:${reason}`
  if ((await $.store.get(key).catch(() => undefined)) === true) return
  await $.store.set(key, true)
  await showPane($, { tab: 'agents' }).catch(() => undefined)
}

export async function progressAnswer($: $, e: ToolCallInput): Promise<{ result: unknown }> {
  if (e.agentId) return { result: 'ignored: only the main session reports progress' }
  const input = e as unknown as Partial<Flow>
  const next = await update($, flowAtom, prev => merge(prev, input))
  if (input.tasks?.length) await autoOpen($, 'plan')
  return { result: `ok: ${next?.title ?? ''} ${next?.done ?? 0}/${next?.total ?? 0} (${next?.phase ?? 'plan'})` }
}

export async function stepAnswer($: $, e: ToolCallInput): Promise<{ result: unknown }> {
  const agentId = e.agentId
  if (!agentId) return { result: 'ignored: only subagents report steps' }
  const input = e as unknown as { done?: number; total?: number; note?: string }
  let matched = false
  await update($, agentsAtom, list =>
    list.map(a => {
      if (a.agentId !== agentId) return a
      matched = true
      const total = Math.max(0, Math.round(input.total ?? a.stepTotal ?? 0))
      const done = Math.max(0, Math.round(input.done ?? a.stepDone ?? 0))
      return { ...a, stepTotal: total, stepDone: total ? Math.min(total, done) : done, stepNote: input.note?.trim() || undefined }
    }),
  )
  return { result: matched ? 'ok' : `ignored: no Agents row for agent ${agentId}` }
}

// ---- events ------------------------------------------------------------------------

/** An approved plan (ExitPlanMode passed) becomes the flow the row tracks. */
export async function onPlanFlow($: $, e: ToolCallInput, ok: boolean): Promise<void> {
  if (String(e.tool) !== 'ExitPlanMode' || !ok) return
  const plan = await read($, planAtom)
  if (!plan || plan.steps.length === 0) return
  await update($, flowAtom, () => ({ title: plan.title, total: plan.steps.length, done: 0, phase: 'delegate' as const, finished: false, tasks: plan.steps.map(x => ({ title: x.slice(0, 60), after: [] })) }))
  await autoOpen($, 'plan')
}

export async function agentBrief($: $): Promise<string | undefined> {
  const f = await read($, flowAtom)
  return f && !f.finished ? STEP_BRIEF : undefined
}

export async function onAgentStarted($: $, a: CoreEvents['agent.started']): Promise<void> {
  const at = await $.clock.now()
  await update($, agentsAtom, list => {
    const round = 1 + list.filter(x => a.description && norm(x.description) === norm(a.description)).length
    const run: NemoAgentRun = { id: a.id, agentId: a.agentId, type: a.type, description: a.description, model: a.model, status: 'running', startedAt: at, contextTokens: 0, contextMax: windowOf(a.model), tokens: 0, costUsd: 0 }
    void round
    return [...list.filter(x => x.id !== run.id), run].slice(-200)
  })
  await update($, nowAtom, () => at)
  await autoOpen($, 'agent')
}

export async function onAgentStep($: $, st: CoreEvents['agent.step']): Promise<void> {
  const u = st.usage
  await update($, agentsAtom, list =>
    list.map(a =>
      a.agentId !== st.agentId
        ? a
        : {
            ...a,
            model: st.model,
            effort: st.effort ?? a.effort,
            status: 'running',
            endedAt: undefined,
            contextTokens: u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens,
            contextMax: windowOf(st.model),
            tokens: a.tokens + u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens,
            costUsd: a.costUsd + costOf(st.model, u),
          },
    ),
  )
  const at = await $.clock.now()
  await update($, nowAtom, () => at)
}

export async function onAgentDone($: $, t: CoreEvents['turn.complete']): Promise<void> {
  if (!t.agentId) return
  const at = await $.clock.now()
  await update($, agentsAtom, list => list.map(a => (a.agentId !== t.agentId ? a : { ...a, status: t.reason === 'answer' ? 'done' : 'failed', endedAt: at })))
  await update($, nowAtom, () => at)
}

export async function onProgressSession($: $): Promise<void> {
  await registerProgressTools($)
  // Ticks running agents' clocks; quiet when nothing runs.
  $.clock.every(1000, () => {
    void (async () => {
      const list = await read($, agentsAtom)
      if (!list.some(a => a.status === 'running')) return
      const at = await $.clock.now()
      await update($, nowAtom, () => at)
    })()
  })
}

// ---- drawing -----------------------------------------------------------------------

const bar = (done: number, total: number, width = 12) => {
  const n = total > 0 ? Math.round((done / total) * width) : 0
  return `${'▓'.repeat(n)}${'░'.repeat(Math.max(0, width - n))}`
}
const fmtTime = (ms: number) => {
  const sec = Math.max(0, Math.round(ms / 1000))
  return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`
}
const fmtK = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

export async function progressRow($: $): Promise<RowView | null> {
  const f = await read($, flowAtom)
  if (!f || f.finished || f.total === 0) return null
  const crew = (await read($, agentsAtom)).filter(a => a.status === 'running').length
  const t = s()
  return {
    text: `${bar(f.done, f.total)} ${f.done}/${f.total} · ${f.title} · ${f.phase}`,
    buttons: [{ key: 'progress-crew', label: t('progress.crew', { n: crew }), onPress: () => showPane($, { tab: 'agents', focus: true }) }],
  }
}

export async function agentsTab($: $, e: RenderInput<'Pane'>): Promise<RenderElement> {
  const { Box, Text, Button } = $.ui.resolve(e)
  const t = s()
  const list = await read($, agentsAtom)
  const f = await read($, flowAtom)
  const now = (await read($, nowAtom)) || (await $.clock.now())
  const compact = (await $.store.get('progress:compact').catch(() => undefined)) === true
  const hideDone = (await $.store.get('progress:hideDone').catch(() => undefined)) === true
  const running = list.filter(a => a.status === 'running')
  const finished = list.filter(a => a.status !== 'running')
  const planned = (f?.tasks ?? []).filter(task => !list.some(a => norm(a.description) === norm(task.title)))
  const frame = Math.floor(now / 1000) % 4
  const line = (a: NemoAgentRun) => {
    const crab = a.status === 'running' ? `${' '.repeat(frame)}🦀${' '.repeat(3 - frame)}` : a.status === 'done' ? '✓   ' : '✗   '
    const steps = a.stepTotal ? ` ${bar(a.stepDone ?? 0, a.stepTotal, 6)} ${a.stepDone ?? 0}/${a.stepTotal}${a.stepNote ? ` ${a.stepNote}` : ''}` : ''
    const ctx = a.contextMax ? ` ctx ${Math.round((100 * a.contextTokens) / a.contextMax)}%` : ''
    const extra = compact ? '' : ` · ${a.model}${a.effort ? ` ${a.effort}` : ''}${ctx} · ${fmtK(a.tokens)} tok · $${a.costUsd.toFixed(2)}`
    return `${crab} ${a.description || a.type}${steps}${extra} · ${fmtTime((a.endedAt ?? now) - a.startedAt)}`
  }
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" gap={2}>
        <Text bold>{f ? `${f.title} · ${f.done}/${f.total} · ${f.phase}` : t('progress.noPlan')}</Text>
        <Button key="agents-compact" label={compact ? t('progress.full') : t('progress.compact')} plain onPress={() => $.store.set('progress:compact', !compact).then(() => update($, nowAtom, n => n + 1))} />
        <Button key="agents-done" label={hideDone ? t('progress.showDone') : t('progress.hideDone')} plain onPress={() => $.store.set('progress:hideDone', !hideDone).then(() => update($, nowAtom, n => n + 1))} />
      </Box>
      {running.length > 0 ? <Text dimColor>{t('progress.running', { n: running.length })}</Text> : null}
      {running.map(a => <Text key={`a-${a.id}`} wrap="truncate-end">{line(a)}</Text>)}
      {planned.length > 0 ? <Text dimColor>{t('progress.planned', { n: planned.length })}</Text> : null}
      {planned.map((task, i) => <Text key={`p-${i}`} dimColor wrap="truncate-end">{`·    ${task.title}`}</Text>)}
      {!hideDone && finished.length > 0 ? <Text dimColor>{t('progress.finished', { n: finished.length })}</Text> : null}
      {!hideDone ? finished.slice(-15).map(a => <Text key={`f-${a.id}`} dimColor={a.status === 'done'} color={a.status === 'failed' ? 'error' : undefined} wrap="truncate-end">{line(a)}</Text>) : null}
      {list.length === 0 && !f ? <Text dimColor>{t('progress.empty')}</Text> : null}
    </Box>
  )
}
