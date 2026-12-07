// history: every Claude change is snapshotted first, so any entry can be
// reverted without touching the person's own work (EXPLANATION-1 as a mod,
// plus DRAFT.md 6.3). Data lives in <root>/.claude-history (gitignored):
// history.log (human readable), entries.json (for the Changes tab),
// snapshots/NNNN (before entry N) and snapshots/NNNN.post (after it).
import { atom, read, update } from 'claude-code'
import type { RenderElement, RenderInput } from 'claude-code'

import { cfg, s } from '../../core/context'
import { changes, git, repoRoot } from '../../core/git'
import type { $ } from '../../core/types'
import { ACTIVITY } from '../../core/ui/palette'
import { isReadOnly } from '../bash/rules'
import { DIR, describeCall, fileSummary, formatLine, type Entry, type Kind } from './log'
import { apply, preview, type FilePlan } from './revert'
import { cloneSnapshot, diff, diskMB, postName, preName, removeSnapshot, snapshot } from './snapshot'

const historyAtom = atom({ plugin: 'cap-nemo', key: 'history' } as const, [] as Entry[], { shape: 'history-2' })
const turnAtom = atom({ plugin: 'cap-nemo', key: 'turn' } as const, 0)
const selectedAtom = atom({ plugin: 'cap-nemo', key: 'historySelected' } as const, 0)
const previewAtom = atom({ plugin: 'cap-nemo', key: 'historyPreview' } as const, null as { id: number; plan: FilePlan[]; take: string[] } | null, { shape: 'preview-1' })
const uncommittedAtom = atom({ plugin: 'cap-nemo', key: 'uncommitted' } as const, 0)

export const RECORDED_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash']

// One change at a time: begin/end of overlapping calls run in order.
let chain: Promise<unknown> = Promise.resolve()
function serial<T>(work: () => Promise<T>): Promise<T> {
  const run = chain.then(work, work)
  chain = run.catch(() => undefined)
  return run
}

async function rootOf($: $): Promise<string> {
  return (await repoRoot($)) ?? (await $.session.cwd())
}

async function load($: $, root: string): Promise<Entry[]> {
  const path = `${root}/${DIR}/entries.json`
  if (!(await $.fs.exists(path).catch(() => false))) return []
  try {
    const value: unknown = JSON.parse(await $.fs.read(path))
    return Array.isArray(value) ? (value as Entry[]) : []
  } catch {
    return []
  }
}

async function save($: $, root: string, entries: Entry[]): Promise<void> {
  await $.fs.write(`${root}/${DIR}/entries.json`, JSON.stringify(entries))
  await $.fs.write(`${root}/${DIR}/history.log`, entries.map(formatLine).join('\n') + '\n')
  await update($, historyAtom, () => entries)
}

async function ensureIgnored($: $, root: string): Promise<void> {
  const path = `${root}/.gitignore`
  const text = (await $.fs.exists(path).catch(() => false)) ? await $.fs.read(path) : ''
  if (!text.split('\n').some(l => l.trim() === `${DIR}/` || l.trim() === DIR)) {
    await $.fs.write(path, `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${DIR}/\n`)
  }
}

async function branchHead($: $, root: string): Promise<{ branch: string; head: string }> {
  const b = await git($, ['rev-parse', '--abbrev-ref', 'HEAD'], root)
  const h = await git($, ['rev-parse', '--short', 'HEAD'], root)
  return { branch: b.ok ? b.out.trim() : '', head: h.ok ? h.out.trim() : '' }
}

function inside(root: string, path: string): boolean {
  return path === '' || ((path.startsWith(`${root}/`) || !path.startsWith('/')) && !path.includes(`/${DIR}/`) && !path.startsWith(`${DIR}/`))
}

/** Whether this call is recorded: a file tool inside the root, or a Bash command that is not read-only. */
export function shouldRecord(tool: string, input: Record<string, unknown>, root: string): boolean {
  if (!RECORDED_TOOLS.includes(tool)) return false
  if (tool === 'Bash') return !isReadOnly(typeof input.command === 'string' ? input.command : '')
  const path = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : ''
  return inside(root, path)
}

async function prune($: $, root: string, entries: Entry[]): Promise<Entry[]> {
  const keep = Math.max(1, cfg().num('history_keep', 50))
  const maxMB = Math.max(10, cfg().num('history_maxDiskMB', 1024))
  const live = entries.filter(e => !e.pruned)
  let excess = live.length - keep
  for (const e of live) {
    if (excess <= 0 && (await diskMB($, root)) <= maxMB) break
    await removeSnapshot($, root, preName(e.id))
    await removeSnapshot($, root, postName(e.id))
    e.pruned = true
    excess -= 1
  }
  return entries
}

/** Snapshots the tree before a change; logs edits made outside Claude since the last entry as `external`. */
export async function begin($: $, description: string, kind: Kind): Promise<{ root: string; id: number } | null> {
  return serial(async () => {
    const root = await rootOf($)
    await ensureIgnored($, root)
    const entries = await load($, root)
    const last = [...entries].reverse().find(e => !e.pruned)
    const meta = await branchHead($, root)
    const turn = await read($, turnAtom)
    let id = (entries.at(-1)?.id ?? 0) + 1
    let linkTo: string | null = last ? postName(last.id) : null
    if (last) {
      const external = await diff($, root, postName(last.id), null)
      if (external.length > 0) {
        await cloneSnapshot($, root, postName(last.id), preName(id))
        await snapshot($, root, postName(id), preName(id))
        entries.push({ id, at: Date.now(), description: 'Edits outside Claude', kind: 'external', files: external, turn, ...meta, pruned: false })
        linkTo = postName(id)
        id += 1
      }
    }
    if (!(await snapshot($, root, preName(id), linkTo))) return null
    entries.push({ id, at: Date.now(), description, kind, files: [], turn, ...meta, pruned: false })
    await save($, root, entries)
    return { root, id }
  })
}

/** Snapshots the tree after the change and fills in which files it changed. */
export async function end($: $, root: string, id: number): Promise<void> {
  await serial(async () => {
    await snapshot($, root, postName(id), preName(id))
    const entries = await load($, root)
    const entry = entries.find(e => e.id === id)
    if (!entry) return
    entry.files = await diff($, root, preName(id), postName(id))
    if (entry.files.length === 0 && entry.kind === 'claude') {
      // nothing changed (a refused or read-only call): drop the entry and its snapshots
      await removeSnapshot($, root, preName(id))
      await removeSnapshot($, root, postName(id))
      entries.splice(entries.indexOf(entry), 1)
    }
    await save($, root, await prune($, root, entries))
    const list = await changes($, root)
    await update($, uncommittedAtom, () => list?.length ?? 0)
  })
}

// The entry the current tool call opened, keyed by the call's input object.
const open = new WeakMap<object, { root: string; id: number }>()

/** What Claude said it was about to do: the first line of its latest text, or '' when there is none. */
async function intent($: $): Promise<string> {
  const got = await $.session.messages({ last: 4 }).catch(() => [])
  const rows = Array.isArray(got) ? got : []
  const row = [...rows].reverse().find(r => r?.role === 'assistant' && r.text.trim() !== '')
  return (row?.text.trim().split('\n')[0] ?? '').replace(/\s+/g, ' ').slice(0, 100)
}

export async function recordBefore($: $, tool: string, input: Record<string, unknown>): Promise<void> {
  if (!cfg().bool('history_enabled', true)) return
  const root = await rootOf($)
  if (!shouldRecord(tool, input, root)) return
  const started = await begin($, (await intent($)) || describeCall(tool, input), 'claude')
  if (started) open.set(input, started)
}

export async function recordAfter($: $, input: Record<string, unknown>): Promise<void> {
  const started = open.get(input)
  if (!started) return
  open.delete(input)
  await end($, started.root, started.id)
}

// ---- /history ---------------------------------------------------------------------

export async function historyCommand($: $, args: readonly string[]): Promise<string> {
  const t = s()
  const root = await rootOf($)
  const entries = await load($, root)
  await update($, historyAtom, () => entries)
  if (entries.length === 0) return t('history.empty')
  const n = Number(args.find(a => /^\d+$/.test(a)) ?? 20)
  const withFiles = args.includes('--files')
  const lines = [`${DIR}/history.log (${entries.length})`, 'ID   | DATE       | TIME     | DESCRIPTION | KIND | FILES | TURN']
  for (const e of entries.slice(-n).reverse()) {
    lines.push(formatLine(e))
    if (withFiles) for (const f of e.files) lines.push(`       ${f.change} ${f.path}`)
  }
  lines.push(t('history.undoHint'))
  return lines.join('\n')
}

// ---- Changes tab ------------------------------------------------------------------

async function runPreview($: $, id: number): Promise<void> {
  const root = await rootOf($)
  const entry = (await load($, root)).find(e => e.id === id)
  if (!entry || entry.pruned || entry.kind === 'external') return
  const plan = await preview($, root, entry)
  await update($, previewAtom, () => ({ id, plan, take: [] }))
}

async function runRevert($: $, id: number): Promise<void> {
  const p = await read($, previewAtom)
  if (!p || p.id !== id) return
  const root = await rootOf($)
  const entry = (await load($, root)).find(e => e.id === id)
  if (!entry) return
  const started = await begin($, `Revert entry ${id}: ${entry.description}`, 'revert')
  const result = await apply($, root, entry, p.plan, new Set(p.take))
  if (started) await end($, started.root, started.id)
  await update($, previewAtom, () => null)
  $.ui.toast(s()('history.reverted', { id, done: result.done.length, skipped: result.skipped.length }))
}

export async function changesTab($: $, e: RenderInput<'Pane'>): Promise<RenderElement> {
  const { Box, Text, Button } = $.ui.resolve(e)
  const t = s()
  const entries = await read($, historyAtom)
  const uncommitted = await read($, uncommittedAtom)
  const selected = await read($, selectedAtom)
  const p = await read($, previewAtom)
  const current = entries.at(-1)?.branch ?? ''
  const claude = entries.filter(x => x.kind === 'claude').length
  const shown = [...entries].reverse().slice(0, Math.max(3, (e.viewport?.rows ?? 30) - 12))
  return (
    <Box flexDirection="column">
      <Text dimColor>{t('history.chip', { n: claude, m: uncommitted })}</Text>
      {shown.length === 0 ? <Text dimColor>{t('history.empty')}</Text> : null}
      {shown.map(x => {
        const color = x.kind === 'external' ? ACTIVITY.external : x.kind === 'revert' ? ACTIVITY.commit : ACTIVITY.write
        const other = x.branch !== '' && current !== '' && x.branch !== current
        const isSel = x.id === selected
        return (
          <Box key={`h-${x.id}`} flexDirection="column">
            <Box flexDirection="row" gap={1}>
              <Button key={`h-sel-${x.id}`} label={`${isSel ? '▾' : '▸'} ${String(x.id).padStart(3)}`} plain onPress={() => update($, selectedAtom, v => (v === x.id ? 0 : x.id))} />
              <Text color={other || x.pruned ? 'inactive' : color} wrap="truncate-end">{`${new Date(x.at).toLocaleString('sv-SE').slice(5, 16)} ${fileSummary(x.files)} ${x.description}${other ? ` (${x.branch})` : ''}${x.pruned ? ' (pruned)' : ''}`}</Text>
            </Box>
            {isSel ? (
              <Box flexDirection="column" paddingLeft={2}>
                {x.files.map(f => <Text key={`h-f-${x.id}-${f.path}`} wrap="truncate-end">{`${f.change} ${f.path}`}</Text>)}
                {x.kind !== 'external' && !x.pruned ? (
                  <Box flexDirection="row" gap={2}>
                    <Button key={`h-prev-${x.id}`} label={t('history.preview')} hotkey="r" plain onPress={() => runPreview($, x.id)} />
                    {p && p.id === x.id ? <Button key={`h-rev-${x.id}`} label={other ? t('history.revertOther') : t('history.revert')} plain onPress={() => runRevert($, x.id)} /> : null}
                  </Box>
                ) : null}
                {p && p.id === x.id
                  ? p.plan.map(f => (
                      <Box key={`h-p-${x.id}-${f.path}`} flexDirection="row" gap={1}>
                        <Text color={f.status === 'clean' ? 'success' : f.status === 'kept' ? 'inactive' : 'error'} wrap="truncate-end">{`${f.status.padEnd(8)} ${f.path} · ${f.note}`}</Text>
                        {f.status === 'conflict' && !p.take.includes(f.path) ? (
                          <Button key={`h-take-${x.id}-${f.path}`} label={t('history.take')} plain onPress={() => update($, previewAtom, v => (v ? { ...v, take: [...v.take, f.path] } : v))} />
                        ) : null}
                      </Box>
                    ))
                  : null}
              </Box>
            ) : null}
          </Box>
        )
      })}
    </Box>
  )
}

export async function onHistorySession($: $): Promise<void> {
  const root = await rootOf($)
  await update($, historyAtom, () => [])
  const entries = await load($, root)
  if (entries.length > 0) await update($, historyAtom, () => entries)
}

/** Files Claude changed (for the Tree tab's markers). */
export async function claudeFiles($: $): Promise<Set<string>> {
  const entries = await read($, historyAtom)
  return new Set(entries.filter(x => x.kind === 'claude').flatMap(x => x.files.map(f => f.path)))
}
