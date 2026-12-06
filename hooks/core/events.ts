// One observer bus (DRAFT.md 2.3 "Activity tracking"): the core's hooks on
// session, turn, usage and classic events feed it; hooks/wiring.ts says which
// module functions listen. Listeners never refuse anything.
import { atom, update } from 'claude-code'
import type { On } from 'claude-code'

import { agentPrompts, listeners, stops } from '../wiring'
import { isOn, setDisabled, setLanguage } from './context'
import { registerCommands } from './commands'
import type { $, CoreEvents, EventName } from './types'

// State this file reads or writes (types/index.d.ts is the contract; the scan needs atoms declared in the file that uses them).
const turnAtom = atom({ plugin: 'cap-nemo', key: 'turn' } as const, 0)

export async function emit<N extends EventName>($: $, name: N, data: CoreEvents[N]): Promise<void> {
  for (const l of listeners($, name, data)) {
    if (!isOn(l.module)) continue
    try {
      await l.run()
    } catch {
      // a passive listener never breaks the event
    }
  }
}

export function installEvents(on: On): void {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const stored = await $.store.get('disabled').catch(() => undefined)
    setDisabled(Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : [])
    const claudeLanguage = await $.settings.read({ key: 'language' }).catch(() => undefined)
    setLanguage(claudeLanguage, await $.env.get('LANG'))
    await registerCommands($)
    await emit($, 'session.start', { cwd: e.cwd })
    return started
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    await emit($, 'turn.start', { agentId: e.agentId })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('config.set', async ($, e, next) => {
    const result = await next(e)
    await emit($, 'config', { key: e.key })
    return result
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    await emit($, 'session.end', { reason: e.reason })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) await update($, turnAtom, n => n + 1)
    await emit($, 'turn.complete', { answer: e.answer, durationMs: e.durationMs, agentId: e.agentId, isAborted: e.isAborted, usage: e.usage, reason: e.reason })
    return done
  }).catch(($, e, next) => next(e))

  on('session.measure', async ($, e, next) => {
    const done = await next(e)
    const ctx = e.context
    const contextPercent = ctx.percent ?? (ctx.tokens !== undefined && ctx.window > 0 ? (100 * ctx.tokens) / ctx.window : undefined)
    await emit($, 'measure', { contextPercent, costUsd: e.cost?.usd })
    return done
  }).catch(($, e, next) => next(e))

  on('classic.PostModelSwitch', async ($, e, next) => {
    await emit($, 'model.switch', { to: e.to_model, requested: e.requested_model, source: e.source })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.UserPromptSubmit', async ($, e, next) => {
    if (e.permission_mode) await emit($, 'permission.mode', { mode: e.permission_mode })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('plugin.register', async ($, e, next) => {
    const admitted = await next(e)
    await emit($, 'plugin', { name: e.name, version: e.version })
    return admitted
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const extra: string[] = []
    for (const a of agentPrompts($, e.subagentType)) {
      if (!isOn(a.module)) continue
      const text = await a.text().catch(() => undefined)
      if (text) extra.push(text)
    }
    const started = await next(extra.length === 0 ? e : { ...e, prompt: `${e.prompt}\n\n${extra.join('\n\n')}` })
    if (started.deny === undefined) {
      await emit($, 'agent.started', { id: started.agentId ?? e.tool_use_id, agentId: started.agentId, type: e.subagentType, description: e.description, model: started.model ?? e.model ?? '' })
    }
    return started
  }).catch(($, e, next) => next(e))

  on('turn.step', async function* ($, e, next) {
    const result = yield* next(e)
    const usage = result.usage
    if (e.agentId && usage) {
      await emit($, 'agent.step', {
        agentId: e.agentId,
        model: usage.model || e.model,
        effort: typeof e.effort === 'string' ? e.effort : undefined,
        usage: { input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0, cache_read_input_tokens: usage.cache_read_input_tokens || 0, cache_creation_input_tokens: usage.cache_creation_input_tokens || 0 },
      })
    }
    return result
  })

  on('classic.Stop', async ($, e, next) => {
    if (e.agent_id) return next(e)
    const answer = e.last_assistant_message ?? ''
    await emit($, 'stop', { answer })
    for (const c of stops($, answer, e.stop_hook_active)) {
      if (!isOn(c.module)) continue
      const reason = await c.reason().catch(() => undefined)
      if (reason) return { block: reason }
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.PostCompact', async ($, e, next) => {
    await emit($, 'compact', {})
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.SessionStart', async ($, e, next) => {
    if (e.permission_mode) await emit($, 'permission.mode', { mode: e.permission_mode })
    return next(e)
  }).catch(($, e, next) => next(e))
}
