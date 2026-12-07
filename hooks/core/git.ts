// Git helpers: argv only, never a shell string (DRAFT.md 2.4, D6).
// Without a repo every helper answers "no repo" and features degrade to off.
import type { $ } from './types'

export type Change = { path: string; status: string; added: number; removed: number }

export async function git($: $, args: readonly string[], cwd?: string): Promise<{ ok: boolean; out: string; err: string }> {
  try {
    const r = await $.process.run(['git', ...args], cwd ? { cwd, timeoutMs: 15000 } : { timeoutMs: 15000 })
    return { ok: r.exitCode === 0, out: r.stdout, err: r.stderr }
  } catch (error) {
    return { ok: false, out: '', err: String(error) }
  }
}

export async function repoRoot($: $, cwd?: string): Promise<string | null> {
  const r = await git($, ['rev-parse', '--show-toplevel'], cwd)
  return r.ok ? r.out.trim() : null
}

/** Parses `git status --porcelain=v1 -z`: status code and path (renames keep the new path). */
export function parsePorcelainZ(out: string): { path: string; status: string }[] {
  const parts = out.split('\0')
  const rows: { path: string; status: string }[] = []
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i] ?? ''
    if (entry.length < 4) continue
    const status = entry.slice(0, 2)
    rows.push({ path: entry.slice(3), status })
    if (status.startsWith('R') || status.startsWith('C')) i++ // the old path follows
  }
  return rows
}

/** Parses `git diff --numstat -z` (binary files count 0/0). */
export function parseNumstatZ(out: string): Map<string, { added: number; removed: number }> {
  const map = new Map<string, { added: number; removed: number }>()
  const parts = out.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const head = parts[i] ?? ''
    const m = /^(\d+|-)\t(\d+|-)\t(.*)$/.exec(head)
    if (!m) continue
    let path = m[3] ?? ''
    if (path === '') {
      i += 2 // rename: old and new path follow
      path = parts[i] ?? ''
    }
    map.set(path, { added: m[1] === '-' ? 0 : Number(m[1]), removed: m[2] === '-' ? 0 : Number(m[2]) })
  }
  return map
}

/** Uncommitted changes (staged + unstaged + untracked), with line counts. Null outside a repo. */
export async function changes($: $, cwd?: string): Promise<Change[] | null> {
  const status = await git($, ['status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd)
  if (!status.ok) return null
  const nums = await git($, ['diff', 'HEAD', '--numstat', '-z'], cwd)
  const counts = nums.ok ? parseNumstatZ(nums.out) : new Map<string, { added: number; removed: number }>()
  return parsePorcelainZ(status.out).map(r => ({ ...r, ...(counts.get(r.path) ?? { added: 0, removed: 0 }) }))
}

/** Commits not on the upstream branch. Null without an upstream or a repo. */
export async function unpushed($: $, cwd?: string): Promise<number | null> {
  const r = await git($, ['rev-list', '--count', '@{upstream}..HEAD'], cwd)
  return r.ok ? Number(r.out.trim()) : null
}

// ---- areas (Phase 5 classifier, configured by commit_areas) ----------------

export type AreaRule = { area: string; patterns: string[] }

/** Parses `area=folder,folder; area=...`. */
export function parseAreas(spec: string): AreaRule[] {
  return spec
    .split(';')
    .map(part => part.trim())
    .filter(part => part.includes('='))
    .map(part => {
      const [area, list] = part.split('=') as [string, string]
      return { area: area.trim(), patterns: list.split(',').map(p => p.trim()).filter(Boolean) }
    })
}

function matches(segment: string, pattern: string): boolean {
  if (!pattern.includes('*')) return segment === pattern
  const re = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)
  return re.test(segment)
}

/** The area a path belongs to: first rule with a matching path segment, else its top-level folder. */
export function areaOf(path: string, rules: readonly AreaRule[]): string {
  const segments = path.split('/').filter(Boolean)
  for (const rule of rules) {
    if (segments.some(seg => rule.patterns.some(p => matches(seg, p)))) return rule.area
  }
  return segments.length > 1 ? (segments[0] ?? '.') : '.'
}
