// Derived from cablate/ctx-handoff-mod@5a55084bd533 hooks/handoff.ts and hooks/register.ts (MIT), modified.
// Modifications: English prompt (translated), rebuilt on the Cap. Nemo core; the
// handoff serves both the optional auto handoff and the fresh-start tip.
//
// Handoff: a summary of verified work, failed attempts, the person's limits and
// the next step, written by a fork of this conversation (cache-friendly), then
// /clear and the summary as the first message of the fresh conversation.
// Cache warming: after idle minutes a tiny fork keeps the prompt cache warm, up
// to N times; then an away summary is saved (resume fresh, or continue).
import { atom, read, update } from 'claude-code'

import { cfg, s } from '../../core/context'
import { repoRoot } from '../../core/git'
import type { $ } from '../../core/types'

export const HANDOFF_PROMPT = [
  'Write a handoff for a fresh conversation that will continue this work. It sees only what you write: it must be able to go on without the user repeating background, without re-checking what you already know, and without doing anything wrong.',
  'Start the first line with "HANDOFF:" and a one-sentence goal. Length follows content: include every fact the next conversation will need; no greetings, no repetition.',
  'Write in this order; write "none" for an empty item:',
  '1. Goal and scope: what to do, and what the user ruled out.',
  '2. The user\'s limits, preferences and way of working: requests and corrections from this conversation (what must not change, what to ask first, tone and format), quoting the user where possible; copy forbidden operations, approvals needed and rules for keys and sensitive data word for word. This is where a handoff most often goes wrong.',
  '3. Where it stopped: the last step finished and the state then.',
  '4. Verified: checks actually run with results seen (tests, builds, command output), with the results.',
  '5. Done but not verified; discussed but not done (separately).',
  '6. Tried and failed, or dropped after discussion, and why (the next conversation must not retry them).',
  '7. Facts found: file locations, counts, names, ids, root causes and current state the next conversation will need. Copy numbers, names and ids as found; mark anything unsure "unconfirmed". Refer to documents by title or a unique phrase, not line numbers.',
  '8. Tools and environment: how to run things (full commands with entry point, working directory, environment variables), versions or logins needed, hooks or guards that block operations and the right way around them.',
  '9. Still running or unfinished: background processes, dev servers, uncommitted or unsaved changes, temporary files.',
  '10. Decisions made and why.',
  '11. Next step: one concrete action that follows the user\'s most recent explicit request. Quote that request word for word, then say where you stopped; if it is done, write "wait for the user", do not extend it on your own.',
  '12. Open questions for the user: each in its own paragraph with background, options, their effects and your recommendation.',
  'Only messages the user typed count as the user\'s words. Hook feedback, plugin or system messages (for example Cap. Nemo notes or system reminders) and your own text are not the user\'s requests or approvals; something you proposed that the user only answered "ok" to is a decision made, not a user request.',
  'Keep the user\'s words where possible; keep only conclusions of your own reasoning.',
  'Write in the language the user uses; keep code, commands, paths and error messages as they are.',
].join('\n')

type Saved = { at: number; sessionId: string; kind: 'manual' | 'auto' | 'away' | 'fresh'; text: string; tokens: number | null }

const awayAtom = atom({ plugin: 'cap-nemo', key: 'awayPaused' } as const, false)
const awayReadyAtom = atom({ plugin: 'cap-nemo', key: 'awayReady' } as const, '')

const KEEP = 5
// Runtime: reset by a reload, which only restarts the idle timer.
const rt = { refreshes: 0, activity: 0, idle: undefined as { cancel: () => void } | undefined, busy: false, failures: [] as string[] }

async function projectKey($: $): Promise<string> {
  return (await repoRoot($)) ?? (await $.session.cwd())
}

export async function contextTokens($: $): Promise<{ tokens: number; window: number }> {
  const { context } = await $.session.usage()
  return { tokens: context.tokens ?? 0, window: context.window }
}

export function threshold(window: number): number {
  const t = cfg().num('continuity_threshold', 600000)
  const ratio = cfg().num('continuity_windowRatio', 0.8)
  return Math.min(t, Math.floor(window * ratio))
}

async function fork($: $, prompt: string): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const r = await $.model.fork({ prompt }).catch(error => ({ isAnswered: false as const, reason: String(error) }))
  return r.isAnswered ? { ok: true, text: r.text } : { ok: false, reason: String((r as { reason?: unknown }).reason ?? 'no answer') }
}

export async function makeHandoff($: $, kind: Saved['kind']): Promise<string | undefined> {
  rt.busy = true
  try {
    const { tokens } = await contextTokens($).catch(() => ({ tokens: 0 }))
    const r = await fork($, HANDOFF_PROMPT)
    if (!r.ok) {
      rt.failures = [...rt.failures, `${kind} handoff: ${r.reason}`].slice(-5)
      $.ui.toast(s()('handoff.failed', { reason: r.reason }))
      return undefined
    }
    const key = `handoffs:${await projectKey($)}`
    const list = ((await $.store.get(key).catch(() => undefined)) as Saved[] | undefined) ?? []
    await $.store.set(key, [...list, { at: await $.clock.now(), sessionId: await $.session.id(), kind, text: r.text, tokens }].slice(-KEEP))
    return r.text
  } finally {
    rt.busy = false
  }
}

async function submitText($: $, text: string): Promise<void> {
  const r = await $.prompt.submit({ text })
  if (r.drop !== undefined) throw new Error(`dropped: ${r.drop}`)
}

/** /clear, then the summary as the fresh conversation's first message. The text is kept until it is sent, for /handoff resend. */
export async function clearAndSubmit($: $, text: string): Promise<boolean> {
  const sid = await $.session.id()
  await $.store.set(`handoffPending:${sid}`, text)
  try {
    await $.command.run({ command: 'clear' })
  } catch (error) {
    await $.store.delete(`handoffPending:${sid}`)
    $.ui.toast(s()('handoff.clearFailed', { reason: String(error) }))
    return false
  }
  try {
    await submitText($, text)
  } catch (error) {
    $.ui.toast(s()('handoff.submitFailed', { reason: String(error) }))
    return false
  }
  await $.store.delete(`handoffPending:${sid}`)
  return true
}

/** Writes a handoff and continues in a fresh conversation (after the turn, never inside a hook the turn waits on). */
export function present($: $, kind: Saved['kind']): void {
  $.clock.after(0, () => {
    void (async () => {
      const text = await makeHandoff($, kind)
      if (text) await clearAndSubmit($, text)
    })()
  })
}

// ---- idle: cache warming, then the away summary --------------------------------

export async function schedule($: $): Promise<void> {
  rt.idle?.cancel()
  rt.idle = undefined
  const nothingToDo = !cfg().bool('continuity_keepWarm', true) && !cfg().bool('continuity_awayHandoff', true)
  if ((await read($, awayAtom)) || nothingToDo) return
  const minutes = Math.min(59, Math.max(5, cfg().num('continuity_idleMinutes', 50)))
  rt.idle = $.clock.after(minutes * 60000, () => void onIdle($))
}

/** Anything the person or Claude did: the idle period starts over. */
export async function onActivity($: $): Promise<void> {
  rt.activity += 1
  rt.refreshes = 0
  await schedule($)
}

async function onIdle($: $): Promise<void> {
  const activity = rt.activity
  rt.idle = undefined
  if (rt.busy || (await read($, awayAtom))) return
  const { tokens } = await contextTokens($).catch(() => ({ tokens: 0 }))
  if (tokens < cfg().num('continuity_minTokens', 30000)) return
  if (cfg().bool('continuity_keepWarm', true) && rt.refreshes < cfg().num('continuity_maxRefresh', 3)) {
    const r = await fork($, 'Reply only OK.')
    if (rt.activity !== activity) return
    rt.refreshes += 1
    $.ui.log(r.ok ? s()('handoff.refreshed', { n: rt.refreshes, max: cfg().num('continuity_maxRefresh', 3) }) : s()('handoff.refreshFailed', { reason: r.reason }))
    await schedule($)
    return
  }
  if (cfg().bool('continuity_awayHandoff', true)) {
    const text = await makeHandoff($, 'away')
    if (text && rt.activity === activity) await update($, awayReadyAtom, () => text)
  }
}

export async function awayReady($: $): Promise<string> {
  return read($, awayReadyAtom)
}

export async function clearAway($: $): Promise<void> {
  await update($, awayReadyAtom, () => '')
}

// ---- commands -----------------------------------------------------------------------

export async function status($: $): Promise<string> {
  const t = s()
  const { tokens, window } = await contextTokens($).catch(() => ({ tokens: 0, window: 0 }))
  const lines = [
    t('handoff.status', { tokens, threshold: threshold(window), window, auto: cfg().bool('continuity_autoHandoff', false) ? t('status.on') : t('status.off') }),
    t('handoff.refreshStatus', { state: cfg().bool('continuity_keepWarm', true) && !(await read($, awayAtom)) ? t('status.on') : t('status.off'), n: rt.refreshes, max: cfg().num('continuity_maxRefresh', 3), timer: rt.idle ? t('handoff.timerRunning') : t('handoff.timerIdle') }),
  ]
  if (rt.failures.length) lines.push(...rt.failures.map(f => `  ! ${f}`))
  return lines.join('\n')
}

export async function handoffNow($: $): Promise<string> {
  present($, 'manual')
  return s()('handoff.writing')
}

export async function handoffDry($: $): Promise<string> {
  const text = await makeHandoff($, 'manual')
  return text ?? s()('handoff.failed', { reason: rt.failures.at(-1) ?? '' })
}

export async function resend($: $, sid?: string): Promise<string> {
  const id = sid ?? (await $.session.id())
  const text = (await $.store.get(`handoffPending:${id}`).catch(() => undefined)) as string | undefined
  if (!text) {
    const saved = ((await $.store.get(`handoffs:${await projectKey($)}`).catch(() => undefined)) as Saved[] | undefined) ?? []
    const last = sid ? saved.find(x => x.sessionId === sid) : saved.at(-1)
    if (!last) return s()('handoff.nothingToSend')
    $.clock.after(0, () => void submitText($, last.text).catch(() => undefined))
    return s()('handoff.resent')
  }
  $.clock.after(0, () => void submitText($, text).then(() => $.store.delete(`handoffPending:${id}`)).catch(() => undefined))
  return s()('handoff.resent')
}

export async function setAway($: $, paused: boolean): Promise<string> {
  await update($, awayAtom, () => paused)
  if (paused) {
    rt.idle?.cancel()
    rt.idle = undefined
  } else await onActivity($)
  return paused ? s()('handoff.awayPaused') : s()('handoff.awayResumed')
}

export async function resumeAway($: $): Promise<string> {
  const text = await read($, awayReadyAtom)
  if (!text) return s()('handoff.noAway')
  await update($, awayReadyAtom, () => '')
  $.clock.after(0, () => void clearAndSubmit($, text))
  return s()('handoff.resuming')
}

export async function continueHere($: $): Promise<string> {
  await update($, awayReadyAtom, () => '')
  return s()('handoff.continuing')
}

/** classic.Stop: an auto handoff at the threshold (off by default; waits for running subagents). */
export async function maybeAutoHandoff($: $): Promise<void> {
  if (!cfg().bool('continuity_autoHandoff', false) || rt.busy) return
  const { tokens, window } = await contextTokens($).catch(() => ({ tokens: 0, window: 0 }))
  if (tokens < threshold(window)) return
  const agents = await $.agent.list().catch(() => [])
  if ((agents as { status?: string }[]).some(a => a.status === 'running')) return
  present($, 'auto')
}
