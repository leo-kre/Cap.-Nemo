// rules: learning from corrections (reflect-mod, rebuilt on the core).
// One queue, several origins: a short prompt the check finds a rule in
// (`prompt`), `remember: <rule>` (`remember`), a scan of past sessions (`scan`)
// and continuity's project notes, a rule said 3 times (`notes`). The band offers
// Save / Skip / Edit (the band shows three); saving writes a bullet into the `rules`
// section of ./CLAUDE.md or ~/.claude/CLAUDE.md through core/claudemd (and into
// AGENTS.md when the project has one). Nothing is saved without a press.
import { atom, read, update } from 'claude-code'

import { readSection, writeSection } from '../../core/claudemd'
import { cfg, s } from '../../core/context'
import { complete } from '../../core/model'
import type { $, RowView } from '../../core/types'
import type { NemoRule } from '../../../types'
import { dedupe, runScan, skills, targets } from './scan'
import { checkPrompt, cleanRule, isTrivial, looksSecret, parseVerdict, remembered, SAME, similarity, SYSTEM } from './check'

const rulesAtom = atom({ plugin: 'cap-nemo', key: 'rules' } as const, [] as NemoRule[], { shape: 'rules-2' })
const pausedAtom = atom({ plugin: 'cap-nemo', key: 'rulesPaused' } as const, false)

const MAX_ITEMS = 300
const MAX_QUEUE = 20
const queue: string[] = []
let draining = false
let writing: Promise<unknown> = Promise.resolve()
// Rules saved this session (the prompt carries them until CLAUDE.md is read again).
const savedThisSession: { rule: string; scope: 'global' | 'project'; project: string }[] = []

async function items($: $): Promise<NemoRule[]> {
  const got = await $.store.get('rules:items').catch(() => undefined)
  return Array.isArray(got) ? (got as NemoRule[]) : []
}

async function saveItems($: $, list: NemoRule[]): Promise<void> {
  let kept = list
  if (kept.length > MAX_ITEMS) {
    const decided = kept.filter(l => l.status !== 'pending').sort((a, b) => a.lastAt - b.lastAt)
    const drop = new Set(decided.slice(0, kept.length - MAX_ITEMS).map(l => l.id))
    kept = kept.filter(l => !drop.has(l.id)).slice(-MAX_ITEMS)
  }
  await $.store.set('rules:items', kept)
}

export async function refreshRules($: $): Promise<void> {
  const root = await $.session.root()
  const mine = (await items($)).filter(l => l.status === 'pending' && (l.scope === 'global' || l.project === root)).sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
  await update($, rulesAtom, () => mine)
}

async function home($: $): Promise<string> {
  return (await $.env.get('HOME')) ?? ''
}

export async function fileFor($: $, scope: 'global' | 'project', root: string): Promise<string> {
  return scope === 'global' ? `${await home($)}/.claude/CLAUDE.md` : `${root}/CLAUDE.md`
}

async function text($: $, path: string): Promise<string> {
  return (await $.fs.exists(path).catch(() => false)) ? await $.fs.read(path) : ''
}

/** Pure: the bullets of a rules section body. */
export function bullets(body: string | null): string[] {
  return (body ?? '').split('\n').filter(l => /^\s*[-*] /.test(l)).map(l => l.replace(/^\s*[-*]\s+(\(×\d+\)\s*)?/, '').trim())
}

/** Pure: a rules section body with `rule` added, or null when a similar bullet is there. */
export function withRule(body: string | null, rule: string): string | null {
  const have = bullets(body)
  if (have.some(b => similarity(b, rule) >= 0.8)) return null
  return ['## Learned rules', ...have.map(b => `- ${b}`), `- ${rule}`].join('\n')
}

/** Adds a finding, counts a repeat, or skips one already in the target file. */
export async function record($: $, rule: string, scope: 'global' | 'project', confidence: number, origin: NemoRule['origin'], project?: string): Promise<void> {
  const root = project ?? (await $.session.root())
  const now = await $.clock.now()
  const list = await items($)
  const same = list.find(l => (l.scope === 'global' || l.project === root) && (l.status !== 'skipped' || origin === 'remember') && similarity(l.rule, rule) >= SAME)
  if (same) {
    same.count += 1
    same.lastAt = now
    await saveItems($, list)
    return
  }
  const known = bullets(readSection(await text($, await fileFor($, scope, root)), 'rules')).some(b => similarity(b, rule) >= SAME)
  list.push({ id: `r${now.toString(36)}${list.length}`, rule, scope, project: root, count: 1, firstAt: now, lastAt: now, status: known ? 'saved' : 'pending', confidence, origin })
  await saveItems($, list)
}

async function lastReply($: $): Promise<string> {
  const got = await $.session.messages({ last: 6 }).catch(() => [])
  const rows = Array.isArray(got) ? got : []
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i]
    if (row?.role === 'assistant' && row.text.trim() !== '') return row.text
  }
  return ''
}

/** One prompt, end to end; runs on a timer, outside the prompt's own dispatch. */
async function checkOne($: $, prompt: string): Promise<void> {
  const told = remembered(prompt)
  if (told !== undefined) {
    const rule = cleanRule(told)
    if (rule === undefined) $.ui.toast(s()('rules.notKept'))
    else await record($, rule, 'global', 1, 'remember')
    return
  }
  const reply = await complete($, { purpose: 'rules check', model: cfg().str('rules_model', 'haiku'), system: SYSTEM, prompt: checkPrompt(prompt, await lastReply($), await $.session.root()), maxTokens: 300 })
  const v = reply ? parseVerdict(reply) : undefined
  if (!v || !v.isRule || v.confidence < cfg().num('rules_minConfidence', 0.7)) return
  await record($, v.rule, v.scope, v.confidence, 'prompt')
}

async function drain($: $): Promise<void> {
  if (draining) return
  draining = true
  try {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      await checkOne($, next).catch(() => undefined)
      await refreshRules($).catch(() => undefined)
    }
  } finally {
    draining = false
  }
}

/** Pure: is a prompt worth the check (cheap filters only)? */
export function isCandidate(prompt: string, maxChars: number): boolean {
  const t = prompt.trim()
  return t !== '' && !t.startsWith('/') && !isTrivial(t) && (t.length <= maxChars || remembered(t) !== undefined) && !looksSecret(t)
}

export async function onRulesPrompt($: $, prompt: string): Promise<void> {
  if ((await read($, pausedAtom)) || (await $.store.get('rules:paused').catch(() => false)) === true) return
  if (!isCandidate(prompt, cfg().num('rules_maxPromptChars', 500)) || queue.length >= MAX_QUEUE) return
  queue.push(prompt.trim())
  $.clock.after(0, () => void drain($).catch(() => undefined))
}

async function decide($: $, id: string, status: NemoRule['status'], scope?: NemoRule['scope']): Promise<void> {
  const list = await items($)
  const one = list.find(l => l.id === id)
  if (one && one.status === 'pending') {
    one.status = status
    if (scope) one.scope = scope
  }
  await saveItems($, list)
  await refreshRules($)
}

/** Writes the rule to the CLAUDE.md of the scope (and AGENTS.md for a project rule, when it exists). */
export async function saveRule($: $, l: NemoRule, scope: 'global' | 'project'): Promise<void> {
  const job = writing.then(async () => {
    const root = await $.session.root()
    const targets = [await fileFor($, scope, root), ...(scope === 'project' && (await $.fs.exists(`${root}/AGENTS.md`).catch(() => false)) ? [`${root}/AGENTS.md`] : [])]
    for (const path of targets) {
      const body = withRule(readSection(await text($, path), 'rules'), l.rule)
      if (body === null) continue
      const result = await writeSection($, path, 'rules', body)
      if (!result.ok) {
        $.ui.toast(result.reason)
        return
      }
    }
    savedThisSession.push({ rule: l.rule, scope, project: root })
    await decide($, l.id, 'saved', scope)
    $.ui.toast(s()('rules.saved', { path: targets[0] ?? '' }))
  })
  writing = job.catch(() => undefined)
  await job
}

export async function rulesRow($: $): Promise<RowView | null> {
  const list = await read($, rulesAtom)
  const l = list[0]
  if (!l) return firstRunRow($)
  const t = s()
  const other = l.scope === 'global' ? 'project' : 'global'
  return {
    text: `${t('rules.found')}${l.count > 1 ? ` ×${l.count}` : ''}: ${l.rule}`,
    detail: list.length > 1 ? [t('rules.more', { n: list.length - 1 })] : undefined,
    buttons: [
      { key: `rule-save-${l.id}`, label: l.scope === 'global' ? t('rules.saveGlobal') : t('rules.saveRepo'), onPress: () => saveRule($, l, l.scope) },
      { key: `rule-skip-${l.id}`, label: t('rules.skip'), onPress: () => decide($, l.id, 'skipped') },
      { key: `rule-edit-${l.id}`, label: t('rules.edit'), onPress: () => $.prompt.fill({ text: `remember: ${l.rule}` }).then(() => decide($, l.id, 'skipped')) },
      { key: `rule-other-${l.id}`, label: other === 'global' ? t('rules.globalInstead') : t('rules.repoInstead'), onPress: () => saveRule($, l, other) },
    ],
  }
}

/** Rules saved this session, for the one prompt section (project-scoped). */
export async function savedFragment($: $): Promise<string | undefined> {
  const root = await $.session.root()
  const mine = savedThisSession.filter(r => r.scope === 'global' || r.project === root)
  if (mine.length === 0) return undefined
  return ['Rules the user saved this session (also in CLAUDE.md; follow them):', ...mine.map(r => `- ${r.rule}`)].join('\n')
}

export async function onRulesSession($: $): Promise<void> {
  await update($, rulesAtom, () => [])
  await refreshRules($)
  const setting = cfg().str('rules_scanOnFirstRun', 'yes')
  if (setting === 'yes' && (await $.store.get('rules:scanned').catch(() => undefined)) !== true) {
    await $.store.set('rules:scanned', true)
    $.clock.after(0, () => void runScan($, []).catch(() => undefined))
  }
}

async function firstRunRow($: $): Promise<RowView | null> {
  if (cfg().str('rules_scanOnFirstRun', 'yes') !== 'ask' || (await $.store.get('rules:scanned').catch(() => undefined)) === true) return null
  const t = s()
  return {
    text: t('rules.scanOffer'),
    buttons: [
      { key: 'rules-scan-yes', label: t('rules.scanYes'), onPress: () => $.store.set('rules:scanned', true).then(() => runScan($, [])) },
      { key: 'rules-scan-no', label: t('rules.scanNo'), onPress: () => $.store.set('rules:scanned', true) },
    ],
  }
}


export async function rulesCommand($: $, args: readonly string[]): Promise<string> {
  const t = s()
  const [sub = 'queue', ...rest] = args
  if (sub === 'pause' || sub === 'resume') {
    const paused = sub === 'pause'
    await update($, pausedAtom, () => paused)
    await $.store.set('rules:paused', paused)
    if (paused) queue.length = 0
    return paused ? t('rules.paused') : t('rules.resumed')
  }
  if (sub === 'scan') return runScan($, rest)
  if (sub === 'dedupe') return dedupe($, rest)
  if (sub === 'skills') return skills($, rest)
  if (sub === 'targets') return targets($)
  if (sub === 'skip-all') {
    const list = await items($)
    for (const l of list) if (l.status === 'pending') l.status = 'skipped'
    await saveItems($, list)
    await refreshRules($)
    return t('rules.skippedAll')
  }
  const root = await $.session.root()
  const list = (await items($)).filter(l => l.scope === 'global' || l.project === root)
  if (list.length === 0) return t('rules.empty')
  const waiting = list.filter(l => l.status === 'pending')
  const review = rest.includes('--review')
  const lines = [...waiting, ...list.filter(l => l.status !== 'pending').sort((a, b) => b.lastAt - a.lastAt)]
    .slice(0, 40)
    .map(l => `${l.status.padEnd(7)} ×${l.count} ${l.scope.padEnd(7)}${review ? ` ${l.confidence.toFixed(2)} ${l.origin.padEnd(8)} ${Math.round((Date.now() - l.lastAt) / 86400000)}d` : ''} ${l.rule}`)
  return [t('rules.queueHeader', { waiting: waiting.length, all: list.length }), ...lines].join('\n')
}

/** Rules said again and again (for guard drafts): pending or saved, counted at least 3 times, plus CLAUDE.md's rules. */
export async function repeatedRules($: $): Promise<string[]> {
  const root = await $.session.root()
  const fromQueue = (await items($)).filter(l => l.count >= 3 && l.status !== 'skipped').map(l => l.rule)
  const fromFile = bullets(readSection(await text($, `${root}/CLAUDE.md`), 'rules'))
  return [...new Set([...fromQueue, ...fromFile])].slice(0, 30)
}

export { record as recordRule }
