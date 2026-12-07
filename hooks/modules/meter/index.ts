// Derived from dietrichgebert/ponytail@ebd8654c2c62 hooks/band/register.tsx (MIT), modified.
// Modifications: the band's hooks become meter functions the Cap. Nemo core calls
// (session start, prompt, tool calls, turn end, band row); the row is drawn by
// core/band; the level is Cap. Nemo's thrift level; files live in
// ~/.config/cap-nemo/meter; strings translated.
//
// meter: what the current task costs, its tokens and agent time, how often it
// reused existing code, open callers of removed definitions, and whether the
// tests passed after the last change. Ledger CSV per project, a board page and
// an optional webhook.
import { atom, read, update } from 'claude-code'

import { cfg, s } from '../../core/context'
import type { $, CoreEvents, RowView } from '../../core/types'
import type { NemoMeter } from '../../../types'
import { osName } from '../tree/util'
import { boardHtml, tasksFrom } from './board'
import {
  addTokens, addedLines, callsIn, defsIn, elapsed, fmtTokens, GREP_DEFS, hits, inProject, isCode, isSource, isTestCommand,
  mainModel, markdown, MODEL_PATTERN, NO_TOKENS, parseDefs, percent, resume, sessionTitle, snapshot, taskKey, testCounts,
  testsLabel, TITLE_RECORD, totalTokens, upsertCsv, webhookRequest,
} from './metrics'

const meterAtom = atom({ plugin: 'cap-nemo', key: 'meter' } as const, null as NemoMeter | null, { shape: 'meter-2' })
const levelAtom = atom({ plugin: 'cap-nemo', key: 'thriftLevel' } as const, '' as '' | 'off' | 'lite' | 'full' | 'ultra')

export const EMPTY: NemoMeter = {
  level: 'off', model: '', cost: 0, spent: 0, turns: 0, turnCosts: [], tokens: NO_TOKENS, busyMs: 0, name: '', project: '',
  session: '', transcript: '', reused: [], created: [], removed: [], openCallers: [], tests: { state: 'none' }, details: false,
}
const TASK = { turns: 0, turnCosts: [], tokens: NO_TOKENS, busyMs: 0, name: '', reused: [], created: [], removed: [], openCallers: [], tests: { state: 'none' as const } }

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])]
const base = (path: string) => path.replace(/\/+$/, '').split('/').pop() ?? path

// Definitions that existed when the session started: what new code can reuse.
let known = new Map<string, string>()
let lastSession = ''

async function load($: $): Promise<NemoMeter> {
  return { ...EMPTY, ...((await read($, meterAtom)) ?? {}) }
}

async function level($: $): Promise<string> {
  return (await read($, levelAtom)) || cfg().str('thrift_level', 'ultra')
}

async function home($: $): Promise<string> {
  return (await $.env.get('HOME')) ?? ''
}

async function claudeDir($: $): Promise<string> {
  return (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await home($)}/.claude`
}

export async function meterDir($: $): Promise<string> {
  return `${(await $.env.get('XDG_CONFIG_HOME')) ?? `${await home($)}/.config`}/cap-nemo/meter`
}

const ledgerFile = (dir: string, project: string) => `${dir}/${project.replace(/[^\w.-]/g, '_')}.csv`

async function readTitle($: $, transcript: string): Promise<string | undefined> {
  if (transcript === '') return undefined
  const grep = await $.process.run(['grep', '-F', TITLE_RECORD, transcript]).catch(() => undefined)
  const text = grep !== undefined && grep.exitCode <= 1 ? grep.stdout : await $.fs.read(transcript).catch(() => '')
  return sessionTitle(text)
}

async function readModel($: $, transcript: string): Promise<string> {
  if (transcript === '') return ''
  const grep = await $.process.run(['grep', '-o', MODEL_PATTERN, transcript]).catch(() => undefined)
  return grep?.exitCode === 0 ? mainModel(grep.stdout) : ''
}

export async function findTranscript($: $, session: string): Promise<string> {
  const projects = `${await claudeDir($)}/projects`
  const exists = (file: string) => $.fs.exists(file).catch(() => false)
  const root = await $.session.root().catch(() => '')
  const named = `${projects}/${root.replace(/[^a-zA-Z0-9]/g, '-')}/${session}.jsonl`
  if (root !== '' && (await exists(named))) return named
  const dirs = (await $.fs.list(projects).catch(() => [])).filter(d => d.kind === 'dir')
  for (const dir of dirs) {
    const file = `${projects}/${dir.name}/${session}.jsonl`
    if (await exists(file)) return file
  }
  return ''
}

async function writeBoard($: $, dir: string): Promise<string> {
  const entries = await $.fs.list(dir).catch(() => [])
  const texts = await Promise.all(entries.filter(f => f.kind === 'file' && f.name.endsWith('.csv')).map(f => $.fs.read(`${dir}/${f.name}`).catch(() => '')))
  const file = `${dir}/board.html`
  await $.fs.write(file, boardHtml(texts.flatMap(tasksFrom), await $.clock.now()))
  return file
}

export async function openBoard($: $): Promise<string> {
  const file = await writeBoard($, await meterDir($))
  const mac = (await osName($)) === 'darwin'
  await $.process.run([mac ? 'open' : 'xdg-open', file])
  return file
}

async function record($: $, b: NemoMeter): Promise<void> {
  const startedAt = (await $.session.usage()).startedAt
  const row = snapshot(b, startedAt)
  if (cfg().bool('meter_ledger', true) && b.project !== '') {
    const dir = await meterDir($)
    const file = ledgerFile(dir, b.project)
    await $.fs.write(file, upsertCsv(await $.fs.read(file).catch(() => ''), row))
    await writeBoard($, dir)
  }
  const url = cfg().str('meter_webhookUrl', '').trim()
  if (url !== '') {
    const request = webhookRequest(url, cfg().str('meter_webhookToken', '').trim(), cfg().bool('meter_sendNames', true), row)
    if ('refused' in request) {
      $.ui.toast(`Cap. Nemo meter: ${request.refused}`)
      return
    }
    void $.http
      .fetch(request.url, request.init)
      .then(r => (r.ok ? undefined : $.ui.toast(`Cap. Nemo meter: webhook answered ${r.status}`)))
      .catch(() => $.ui.toast('Cap. Nemo meter: webhook unreachable'))
  }
}

/** Sets the meter up for a session: level, project, task row, cost baseline, known definitions. */
export async function onMeterSession($: $): Promise<void> {
  const grep = await $.process.run(['git', 'grep', '--untracked', '-nE', GREP_DEFS]).catch(() => undefined)
  known = grep?.exitCode === 0 ? parseDefs(grep.stdout) : new Map()
  const details = (await $.store.get('meterDetails').catch(() => undefined)) === true
  const repo = await $.session.repo().catch(() => null)
  const project = base(repo?.root ?? (await $.session.cwd()))
  const session = await $.session.id()
  lastSession = session
  const usage = await $.session.usage().catch(() => undefined)
  const csv = usage ? await $.fs.read(ledgerFile(await meterDir($), project)).catch(() => '') : ''
  const key = usage ? taskKey(session, usage.startedAt) : ''
  const lvl = await level($)
  await update($, meterAtom, b => resume({ ...EMPTY, ...(b ?? {}), level: lvl, details, project, session, cost: usage?.cost?.usd ?? b?.cost ?? 0 }, csv, key))
}

export async function onMeterSessionEnd($: $, reason: string): Promise<void> {
  if (reason === 'clear') await update($, meterAtom, b => ({ ...EMPTY, ...(b ?? {}), ...TASK }))
}

export async function onMeterPrompt($: $, text: string): Promise<void> {
  const name = (text.trim().split('\n')[0] ?? '').slice(0, 60)
  if (name !== '') await update($, meterAtom, b => (b && b.name !== '' ? b : { ...EMPTY, ...(b ?? {}), name }))
}

// What an Edit/Write replaced, captured before the tool ran.
const before = new WeakMap<object, string>()

export async function meterBefore($: $, tool: string, input: Record<string, unknown>): Promise<void> {
  if (tool !== 'Edit' && tool !== 'Write') return
  const file = String(input.file_path ?? '')
  before.set(input, tool === 'Write' ? await $.fs.read(file).catch(() => '') : String(input.old_string ?? ''))
}

export async function meterAfter($: $, tool: string, input: Record<string, unknown>, result: CoreEvents['tool.done']['result']): Promise<void> {
  if (tool === 'Bash') {
    const command = String(input.command ?? '')
    if (result.deny === undefined && isTestCommand(command)) {
      const tests = { state: result.isError ? ('fail' as const) : ('pass' as const), ...testCounts(result.text ?? '') }
      await update($, meterAtom, b => ({ ...EMPTY, ...(b ?? {}), tests }))
    }
    return
  }
  if (tool !== 'Edit' && tool !== 'Write') return
  const old = before.get(input)
  before.delete(input)
  if (old === undefined || result.deny !== undefined || result.isError) return
  const file = String(input.file_path ?? '')
  const repo = await $.session.repo().catch(() => null)
  if (!inProject(file, repo?.root ?? (await $.session.cwd()))) return
  const after = tool === 'Write' ? String(input.content ?? '') : String(input.new_string ?? '')
  const oldDefs = defsIn(file, old)
  const newDefs = defsIn(file, after)
  const created = isSource(file) ? newDefs.filter(n => !oldDefs.includes(n)) : []
  const removed = oldDefs.filter(n => !newDefs.includes(n))
  const reused = isSource(file) ? callsIn(addedLines(old, after), known, newDefs) : []
  await update($, meterAtom, x => {
    const b = { ...EMPTY, ...(x ?? {}) }
    return {
      ...b,
      reused: union(b.reused, reused),
      created: union(b.created, created),
      removed: union(b.removed, removed),
      tests: isCode(file) && b.tests.state !== 'none' ? { ...b.tests, state: 'stale' as const } : b.tests,
    }
  })
}

export async function onMeterTurn($: $, data: CoreEvents['turn.complete']): Promise<void> {
  const used = data.usage
  if (data.agentId !== undefined) {
    // A subagent's tokens count; its cost is already in the session cost.
    if (used) await update($, meterAtom, b => ({ ...EMPTY, ...(b ?? {}), tokens: addTokens((b ?? EMPTY).tokens, used as never) }))
    return
  }
  const session = await $.session.id()
  if (session !== lastSession) await onMeterSession($) // /resume, /branch moved the session
  const usage = await $.session.usage()
  const turns = await $.session.turns()
  const lvl = await level($)
  const current = await load($)
  const kept = base(current.transcript) === `${session}.jsonl` && (await $.fs.exists(current.transcript).catch(() => false))
  const transcript = kept ? current.transcript : await findTranscript($, session)
  const title = await readTitle($, transcript)
  const model = await readModel($, transcript)
  const stillRemoved: string[] = []
  const open: string[] = []
  for (const name of current.removed) {
    const grep = await $.process.run(['git', 'grep', '--untracked', '-nw', '-e', name]).catch(() => undefined)
    const rows = hits(grep?.stdout ?? '')
    if (rows.some(r => defsIn(r.file, r.text.trimStart()).includes(name))) continue
    const call = new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}\\s*\\(`)
    const refs = rows.filter(r => call.test(r.text)).map(r => `${r.file}:${r.line}`)
    if (refs.length > 0) {
      stillRemoved.push(name)
      open.push(...refs)
    }
  }
  const b = await update($, meterAtom, x => {
    const m = { ...EMPTY, ...(x ?? {}) }
    const cost = usage.cost?.usd ?? m.cost
    const turn = cost >= m.cost ? cost - m.cost : cost
    return {
      ...m, level: lvl, transcript, cost, spent: usage.cost?.usd ?? m.spent + turn, turns,
      turnCosts: [...m.turnCosts, turn].slice(-20), busyMs: m.busyMs + data.durationMs, tokens: used ? addTokens(m.tokens, used as never) : m.tokens,
      name: title ?? m.name, model: model || m.model, removed: stillRemoved, openCallers: open,
    }
  })
  if (b) await record($, b).catch(() => $.ui.toast(s()('meter.ledgerFailed')))
}

export async function meterRow($: $): Promise<RowView | null> {
  if ((await $.store.get('meterHidden').catch(() => undefined)) === true) return null
  const b = await load($)
  // Nothing to report before the first turn: the band stays empty.
  if (b.turns === 0 && b.spent === 0 && !b.details) return null
  const t = s()
  const reuse = percent(b.reused.length, b.created.length)
  const avg = b.turns > 0 ? b.spent / b.turns : 0
  const last = b.turnCosts.at(-1)
  const testsText = b.tests.state === 'pass' ? `✓ ${b.tests.passed ?? ''} tests` : b.tests.state === 'fail' ? `✗ ${b.tests.failed ?? ''} failed` : b.tests.state === 'stale' ? t('meter.noTest') : ''
  const parts = [`$${b.spent.toFixed(2)}`, elapsed(b.busyMs), reuse !== undefined ? `${reuse}% reuse` : '', b.openCallers.length > 0 ? `⚠ ${b.openCallers.length} callers open` : '', testsText]
  const toggle = async () => {
    const details = !b.details
    await update($, meterAtom, x => ({ ...EMPTY, ...(x ?? {}), details }))
    await $.store.set('meterDetails', details)
  }
  const copy = async () => {
    const startedAt = (await $.session.usage()).startedAt
    const done = await $.ui.copy({ text: markdown(snapshot(await load($), startedAt)) })
    $.ui.toast(done.isCopied ? t('meter.copied') : `${t('meter.copyFailed')} ${done.reason ?? ''}`)
  }
  // Compact: one button. Details adds Copy and Board; review, audit and the thrift
  // level stay commands (/nemo review, /nemo audit, /nemo thrift).
  const buttons = [
    { key: 'meter-details', label: b.details ? t('meter.compact') : t('meter.details'), onPress: () => toggle() },
    ...(b.details ? [{ key: 'meter-copy', label: t('meter.copy'), onPress: () => copy() }] : []),
    ...(b.details ? [{ key: 'meter-board', label: t('meter.board'), onPress: () => openBoard($).then(f => $.ui.toast(`${t('meter.boardOpened')} ${f}`), () => $.ui.toast(t('meter.boardFailed'))) }] : []),
  ]
  const detail = b.details
    ? [
        `thrift ${b.level} · cost $${b.spent.toFixed(2)}${last === undefined ? '' : ` · last $${last.toFixed(2)} · ⌀ $${avg.toFixed(2)}`}`,
        `tokens ${fmtTokens(totalTokens(b.tokens))} · ${b.turns} ${b.turns === 1 ? 'turn' : 'turns'}`,
        `agent time ${elapsed(b.busyMs)}${b.turns > 0 ? ` · ⌀ ${elapsed(b.busyMs / b.turns)} / turn` : ''}`,
        ...(reuse !== undefined ? [`reuse ${reuse}% · ${b.reused.length} used, ${b.created.length} new`] : []),
        ...(b.openCallers.length > 0 ? [`callers ${b.openCallers.length} open: ${b.openCallers.slice(0, 2).join(', ')}`] : []),
        ...(b.tests.state !== 'none' ? [`tests ${testsLabel(b.tests)}`] : []),
      ]
    : undefined
  return { text: parts.filter(Boolean).join('  '), detail, buttons }
}

/** One-line totals other modules (inventory, doctor) show; the meter is the one source. */
export async function meterTotals($: $): Promise<string> {
  const b = await load($)
  return `$${b.spent.toFixed(2)} · ${fmtTokens(totalTokens(b.tokens))} tokens · ${elapsed(b.busyMs)}`
}

export async function meterCommand($: $, args: readonly string[]): Promise<string> {
  const t = s()
  const sub = args[0] ?? ''
  if (sub === 'on' || sub === 'off') {
    await $.store.set('meterHidden', sub === 'off')
    return sub === 'off' ? t('meter.hidden') : t('meter.shown')
  }
  if (sub === 'board') return `${t('meter.boardOpened')} ${await openBoard($)}`
  if (sub === 'import') return importSessions($)
  const hidden = (await $.store.get('meterHidden').catch(() => undefined)) === true
  await $.store.set('meterHidden', !hidden)
  return hidden ? t('meter.shown') : t('meter.hidden')
}

/** Adds past Claude Code sessions to the board (cost, agent time, tokens from transcripts). */
export async function importSessions($: $): Promise<string> {
  const projects = `${await claudeDir($)}/projects`
  const dir = await meterDir($)
  const dirs = (await $.fs.list(projects).catch(() => [])).filter(d => d.kind === 'dir')
  let added = 0
  for (const d of dirs) {
    const files = (await $.fs.list(`${projects}/${d.name}`).catch(() => [])).filter(f => f.kind === 'file' && f.name.endsWith('.jsonl'))
    for (const f of files) {
      const path = `${projects}/${d.name}/${f.name}`
      const row = await sessionRow($, path)
      if (!row) continue
      const file = ledgerFile(dir, row.project)
      await $.fs.write(file, upsertCsv(await $.fs.read(file).catch(() => ''), snapshot(row.band, row.startedAt)))
      added += 1
    }
  }
  await writeBoard($, dir)
  return s()('meter.imported', { n: added })
}

// Usage per transcript, from its assistant rows (tokens) and timestamps (agent time ≈ first to last row).
// shortcut: cost from tokens is not computed for imported sessions (the board shows tokens and time).
async function sessionRow($: $, path: string): Promise<{ band: NemoMeter; startedAt: number; project: string } | null> {
  const grep = await $.process.run(['grep', '-E', '"(usage|cwd|timestamp)"', path], { timeoutMs: 30000 }).catch(() => undefined)
  if (!grep || grep.exitCode !== 0) return null
  let input = 0, output = 0, cacheRead = 0, cacheWrite = 0, first = 0, lastAt = 0, turns = 0
  let cwd = ''
  for (const line of grep.stdout.split('\n')) {
    try {
      const row = JSON.parse(line) as { cwd?: string; timestamp?: string; type?: string; message?: { usage?: Record<string, number> } }
      if (row.cwd && !cwd) cwd = row.cwd
      const at = row.timestamp ? Date.parse(row.timestamp) : 0
      if (at) {
        first = first || at
        lastAt = at
      }
      const u = row.message?.usage
      if (u) {
        turns += row.type === 'assistant' ? 1 : 0
        input += u.input_tokens ?? 0
        output += u.output_tokens ?? 0
        cacheRead += u.cache_read_input_tokens ?? 0
        cacheWrite += u.cache_creation_input_tokens ?? 0
      }
    } catch {
      // not a JSON row
    }
  }
  if (!first || !cwd) return null
  const project = base(cwd)
  const session = base(path).replace(/\.jsonl$/, '')
  const band: NemoMeter = { ...EMPTY, project, session, turns, busyMs: Math.max(0, lastAt - first), tokens: { input, output, cacheRead, cacheWrite }, name: (await readTitle($, path)) ?? '', model: await readModel($, path) }
  return { band, startedAt: first, project }
}
