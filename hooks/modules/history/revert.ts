// Reverting one entry without touching anyone else's work (DRAFT.md 6.3):
// per file, a 3-way merge that applies the inverse of the entry's change onto
// the file as it is now (git merge-file with base = after, theirs = before).
// Clean → apply; conflict → write nothing for that file unless the person picks
// "take snapshot". Files the entry created are deleted only when unchanged since.
import type { $ } from '../../core/types'
import type { Entry } from './log'
import { postName, preName, snapDir } from './snapshot'

export type FilePlan = {
  path: string
  action: 'restore' | 'delete' | 'merge'
  status: 'clean' | 'conflict' | 'kept'
  /** The person changed this file after the entry. */
  userEdited: boolean
  note: string
  merged?: string
}

async function same($: $, a: string, b: string): Promise<boolean> {
  const r = await $.process.run(['cmp', '-s', '--', a, b], { timeoutMs: 15000 })
  return r.exitCode === 0
}

async function exists($: $, path: string): Promise<boolean> {
  return $.fs.exists(path).catch(() => false)
}

export async function preview($: $, root: string, entry: Entry): Promise<FilePlan[]> {
  const out: FilePlan[] = []
  for (const f of entry.files) {
    const cur = `${root}/${f.path}`
    const pre = `${snapDir(root, preName(entry.id))}/${f.path}`
    const post = `${snapDir(root, postName(entry.id))}/${f.path}`
    const hasCur = await exists($, cur)
    if (f.change === 'A') {
      if (!hasCur) out.push({ path: f.path, action: 'delete', status: 'clean', userEdited: false, note: 'already gone' })
      else if (await same($, cur, post)) out.push({ path: f.path, action: 'delete', status: 'clean', userEdited: false, note: 'created by this entry: delete' })
      else out.push({ path: f.path, action: 'delete', status: 'kept', userEdited: true, note: 'created by this entry, changed since: kept' })
      continue
    }
    if (f.change === 'D') {
      if (hasCur) out.push({ path: f.path, action: 'restore', status: 'conflict', userEdited: true, note: 'deleted by this entry, created again since' })
      else out.push({ path: f.path, action: 'restore', status: 'clean', userEdited: false, note: 'deleted by this entry: restore' })
      continue
    }
    if (!hasCur) {
      out.push({ path: f.path, action: 'restore', status: 'conflict', userEdited: true, note: 'deleted since this entry' })
      continue
    }
    if (await same($, cur, post)) {
      out.push({ path: f.path, action: 'restore', status: 'clean', userEdited: false, note: 'unchanged since: restore' })
      continue
    }
    const merge = await $.process.run(['git', 'merge-file', '-p', cur, post, pre], { timeoutMs: 15000 })
    out.push(
      merge.exitCode === 0
        ? { path: f.path, action: 'merge', status: 'clean', userEdited: true, note: 'your edits kept', merged: merge.stdout }
        : { path: f.path, action: 'merge', status: 'conflict', userEdited: true, note: merge.exitCode > 0 ? `${merge.exitCode} conflicting hunk(s)` : 'could not merge (binary?)' },
    )
  }
  return out
}

/** Applies a preview. `take` names conflicting files the person chose to set to the snapshot. */
export async function apply($: $, root: string, entry: Entry, plan: readonly FilePlan[], take: ReadonlySet<string>): Promise<{ done: string[]; skipped: string[] }> {
  const done: string[] = []
  const skipped: string[] = []
  for (const f of plan) {
    const cur = `${root}/${f.path}`
    const pre = `${snapDir(root, preName(entry.id))}/${f.path}`
    const ok = f.status === 'clean' || (f.status === 'conflict' && take.has(f.path))
    if (!ok) {
      skipped.push(f.path)
      continue
    }
    if (f.action === 'delete') await $.process.run(['rm', '-f', '--', cur], { timeoutMs: 15000 })
    else if (f.action === 'merge' && f.status === 'clean' && f.merged !== undefined) await $.fs.write(cur, f.merged)
    else {
      await $.process.run(['mkdir', '-p', '--', cur.slice(0, cur.lastIndexOf('/'))], { timeoutMs: 15000 })
      await $.process.run(['cp', '-p', '--', pre, cur], { timeoutMs: 15000 })
    }
    done.push(f.path)
  }
  return { done, skipped }
}
