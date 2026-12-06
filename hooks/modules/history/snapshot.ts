// Snapshots with openrsync/rsync: unchanged files are hardlinked to the
// previous snapshot (--link-dest), so N entries cost about one copy plus what
// changed. Secrets (history_skipContent) are never copied.
import { cfg } from '../../core/context'
import type { $ } from '../../core/types'
import { DIR, EXCLUDES, pad, parseItemize, type FileChange } from './log'

export function skipPatterns(): string[] {
  return cfg().str('history_skipContent', '.env*,*.pem,*.key').split(',').map(p => p.trim()).filter(Boolean)
}

function excludeArgs(): string[] {
  return [...EXCLUDES, ...skipPatterns()].flatMap(p => ['--exclude', p])
}

export function snapDir(root: string, name: string): string {
  return `${root}/${DIR}/snapshots/${name}`
}

/** Copies the tree into snapshots/<name>, linking unchanged files to `linkTo`. */
export async function snapshot($: $, root: string, name: string, linkTo: string | null): Promise<boolean> {
  const dest = snapDir(root, name)
  const link = linkTo ? [`--link-dest=${snapDir(root, linkTo)}`] : []
  const r = await $.process.run(['rsync', '-a', '--delete', ...link, ...excludeArgs(), './', `${dest}/`], { cwd: root, timeoutMs: 120000 })
  return r.exitCode === 0
}

/** Changes from snapshots/<from> to `to` (a snapshot name, or null for the tree now). */
export async function diff($: $, root: string, from: string, to: string | null): Promise<FileChange[]> {
  const src = to === null ? './' : `${snapDir(root, to)}/`
  const r = await $.process.run(['rsync', '-a', '--delete', '--dry-run', '--itemize-changes', ...excludeArgs(), src, `${snapDir(root, from)}/`], { cwd: root, timeoutMs: 120000 })
  return r.exitCode === 0 ? parseItemize(r.stdout) : []
}

/** Copies one snapshot to another name, every file a hardlink (no space used). */
export async function cloneSnapshot($: $, root: string, from: string, to: string): Promise<boolean> {
  const r = await $.process.run(['rsync', '-a', '--delete', `--link-dest=${snapDir(root, from)}`, `${snapDir(root, from)}/`, `${snapDir(root, to)}/`], { timeoutMs: 120000 })
  return r.exitCode === 0
}

export async function removeSnapshot($: $, root: string, name: string): Promise<void> {
  await $.process.run(['rm', '-rf', '--', snapDir(root, name)], { timeoutMs: 60000 })
}

export async function diskMB($: $, root: string): Promise<number> {
  const r = await $.process.run(['du', '-sk', `${root}/${DIR}`], { timeoutMs: 30000 })
  return Number((r.stdout.split('\t')[0] ?? '0').trim()) / 1024
}

export const preName = (id: number) => pad(id)
export const postName = (id: number) => `${pad(id)}.post`
