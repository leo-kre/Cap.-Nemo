// Change log format (EXPLANATION-1, extended; DRAFT.md 6.3):
//   ID | DATE | TIME | DESCRIPTION | KIND | FILES(+a ~m -d) | TURN
// Older tools still read the first four columns. Snapshot N is the state
// before entry N; N.post is the state right after it.

export type Kind = 'claude' | 'external' | 'revert'
export type FileChange = { path: string; change: 'A' | 'M' | 'D' }
export type Entry = {
  id: number
  at: number
  description: string
  kind: Kind
  files: FileChange[]
  turn: number
  branch: string
  head: string
  pruned: boolean
}

export const DIR = '.claude-history'
export const EXCLUDES = ['.git', DIR, 'node_modules', '.venv', 'venv', '__pycache__', '.mypy_cache', '.pytest_cache', '.next', 'dist', 'build', 'target', 'coverage', '.cache', '.DS_Store']

export const pad = (id: number) => String(id).padStart(4, '0')

export function fileSummary(files: readonly FileChange[]): string {
  const n = (c: FileChange['change']) => files.filter(f => f.change === c).length
  return `+${n('A')} ~${n('M')} -${n('D')}`
}

export function formatLine(e: Entry): string {
  const d = new Date(e.at)
  const date = d.toISOString().slice(0, 10)
  const time = d.toISOString().slice(11, 19)
  const desc = e.description.replace(/[|\n]/g, ' ').slice(0, 120)
  return `${pad(e.id)} | ${date} | ${time} | ${desc} | ${e.kind}${e.pruned ? ' (pruned)' : ''} | ${fileSummary(e.files)} | ${e.turn}`
}

/** Parses `rsync --itemize-changes --delete` output (src = tree, dest = snapshot) into changes tree-vs-snapshot. */
export function parseItemize(out: string): FileChange[] {
  const files: FileChange[] = []
  for (const line of out.split('\n')) {
    const m = /^(\S{9,11})\s+(.+)$/.exec(line.trimEnd())
    if (m) {
      const [, code = '', path = ''] = m
      if (path.endsWith('/')) continue
      if (code.startsWith('*deleting')) continue
      if (code[1] !== 'f' && code[1] !== 'L') continue
      files.push({ path, change: code.includes('+++++') ? 'A' : 'M' })
      continue
    }
    const del = /^\*deleting\s+(.+)$/.exec(line.trim()) ?? /^deleting\s+(.+)$/.exec(line.trim())
    if (del && !del[1]!.endsWith('/')) files.push({ path: del[1]!, change: 'D' })
  }
  return files
}

export function describeCall(tool: string, input: Record<string, unknown>): string {
  const str = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '')
  if (tool === 'Bash') return `Bash: ${(str('description') || str('command')).replace(/\s+/g, ' ').slice(0, 100)}`
  const path = str('file_path') || str('notebook_path')
  return `${tool}: ${path.split('/').slice(-2).join('/')}`
}
