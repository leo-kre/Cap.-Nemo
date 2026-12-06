// Derived from anthropics/claude-code-playground@569c5283d9a0 claude-code/mods/blast-radius/hooks/blast-radius.mjs (Apache-2.0), modified.
// Modifications: ported to TypeScript; results feed core/hold's report shape.
// What a risky command would change. Paths go to bash as arguments, never as
// source; relative paths get ./ so find never reads a name like -delete as an action.
import type { $ } from '../../core/types'
import type { Risk } from './classify'

export type Report = { summary: string; lines: string[]; more?: number; note?: string }

export const LIST_MAX = 10

const RM_SCRIPT = `
shopt -s nullglob dotglob
paths=()
for p in "$@"; do
  case "$p" in "~"|"~/"*) p="$HOME\${p#\\~}";; esac
  if [[ "$p" == *[*?[]* ]]; then
    while IFS= read -r m; do paths+=("$m"); done < <(compgen -G "$p")
  elif [[ -e "$p" || -L "$p" ]]; then
    paths+=("$p")
  fi
done
if (( \${#paths[@]} == 0 )); then echo "0 0 0"; exit 0; fi
for i in "\${!paths[@]}"; do case "\${paths[$i]}" in /*) ;; *) paths[$i]="./\${paths[$i]}";; esac; done
files=$(find "\${paths[@]}" \\( -type f -o -type l \\) 2>/dev/null | wc -l | tr -d ' ')
kb=$(du -skc "\${paths[@]}" 2>/dev/null | tail -n1 | cut -f1)
echo "$files $(( \${kb:-0} * 1024 )) \${#paths[@]}"
find "\${paths[@]}" \\( -type f -o -type l \\) 2>/dev/null | head -n ${LIST_MAX}
`

const CD_SCRIPT = `unset CDPATH; d="$1"; case "$d" in "~") d="$HOME";; "~/"*) d="$HOME/\${d#\\~/}";; esac; cd -- "$d" 2>/dev/null && pwd -P`

export function size(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let n = bytes
  let i = -1
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i += 1
  }
  return `${n.toFixed(n < 10 ? 1 : 0)} ${units[i]}`
}

/** A `cd` target as an absolute folder, or null when it does not exist (or is `cd -`). */
export async function resolveDir($: $, sessionCwd: string, dir: string): Promise<string | null> {
  if (dir === '-') return null
  const run = await $.process.run(['bash', '-c', CD_SCRIPT, 'cap-nemo', dir], { cwd: sessionCwd, timeoutMs: 5000 })
  const out = run.stdout.trim()
  return run.exitCode === 0 && out !== '' ? out : null
}

async function sh($: $, argv: readonly string[], cwd: string, timeoutMs = 15000) {
  return $.process.run(argv, { cwd, timeoutMs })
}

export async function measure($: $, risk: Risk, cwd: string): Promise<Report> {
  try {
    if (risk.kind === 'rm') return await measureRm($, risk, cwd)
    if (risk.kind === 'migrate') return await measureMigrations($, risk, cwd)
    return await measureGit($, risk, cwd)
  } catch (error) {
    return { summary: `${risk.label} (could not measure it)`, lines: [], note: `Could not measure: ${String(error).slice(0, 200)}` }
  }
}

async function measureRm($: $, risk: Extract<Risk, { kind: 'rm' }>, cwd: string): Promise<Report> {
  if (risk.targets.length === 0) return { summary: 'rm with no paths', lines: [], note: 'No paths to expand.' }
  const run = await sh($, ['bash', '-c', RM_SCRIPT, 'cap-nemo', ...risk.targets], cwd)
  const [head, ...rest] = run.stdout.split('\n').filter(l => l !== '')
  const [files = 0, bytes = 0, found = 0] = (head ?? '0 0 0').split(' ').map(Number)
  if (!found) return { summary: `delete nothing: no file matches ${risk.targets.join(' ')}`, lines: [], note: "The paths don't exist, so rm has nothing to remove." }
  if (!files) return { summary: `delete ${found} ${found === 1 ? 'path' : 'paths'} with no files in ${found === 1 ? 'it' : 'them'}`, lines: [], note: `Paths: ${risk.targets.join(' ')}` }
  return {
    summary: `delete ${files} ${files === 1 ? 'file' : 'files'} (about ${size(bytes)})`,
    lines: rest.map(l => l.replace(/^\.\//, '')),
    more: Math.max(0, files - rest.length),
    note: `Paths: ${risk.targets.join(' ')}`,
  }
}

async function measureGit($: $, risk: Extract<Risk, { args: string[] }>, cwd: string): Promise<Report> {
  if (risk.kind === 'git-push-force') return measurePush($, risk, cwd)
  if (risk.kind === 'git-clean') {
    const flags: string[] = []
    const paths: string[] = []
    for (let i = 0; i < risk.args.length; i++) {
      const a = risk.args[i]!
      if (a === '--') {
        paths.push(...risk.args.slice(i + 1))
        break
      }
      if (a === '-e' || a === '--exclude') {
        flags.push(a, risk.args[i + 1] ?? '')
        i += 1
      } else if (a.startsWith('--exclude=') || /^-e./.test(a)) flags.push(a)
      else if (/^-[a-zA-Z]+$/.test(a)) {
        const kept = a.replace(/[finq]/g, '')
        if (kept !== '-') flags.push(kept)
      } else if (!a.startsWith('-')) paths.push(a)
    }
    const run = await sh($, ['git', 'clean', '-n', ...flags, '--', ...paths], cwd)
    if (run.exitCode !== 0) return { summary: 'git clean (could not dry-run it)', lines: [], note: run.stderr.trim().slice(0, 200) }
    const gone = run.stdout.split('\n').filter(l => l.startsWith('Would remove ')).map(l => l.slice(13))
    return {
      summary: gone.length === 0 ? 'remove nothing: no untracked files match' : `remove ${gone.length} untracked ${gone.length === 1 ? 'path' : 'paths'}`,
      lines: gone.slice(0, LIST_MAX),
      more: Math.max(0, gone.length - LIST_MAX),
      note: "From git clean -n. Untracked files are not in git, so they can't be recovered.",
    }
  }
  const status = await sh($, ['git', 'status', '--porcelain'], cwd)
  if (status.exitCode !== 0) return { summary: `${risk.label} (not a git repo here?)`, lines: [], note: status.stderr.trim().slice(0, 200) }
  const rows = status.stdout.split('\n').filter(l => l.length > 3 && !l.startsWith('??'))
  const lost = risk.kind === 'git-reset' ? rows : rows.filter(l => l[1] !== ' ')
  const stat = await sh($, ['git', 'diff', '--shortstat', risk.kind === 'git-reset' ? 'HEAD' : '--'], cwd)
  return {
    summary: lost.length === 0 ? 'discard nothing: no uncommitted changes' : `discard uncommitted changes in ${lost.length} ${lost.length === 1 ? 'file' : 'files'}`,
    lines: lost.slice(0, LIST_MAX).map(l => `${l.slice(0, 2)} ${l.slice(3)}`),
    more: Math.max(0, lost.length - LIST_MAX),
    note: stat.stdout.trim() !== '' ? `${stat.stdout.trim()}. Uncommitted changes can't be recovered.` : 'From git status --porcelain.',
  }
}

async function measurePush($: $, risk: Extract<Risk, { args: string[] }>, cwd: string): Promise<Report> {
  const positional = risk.args.filter(a => !a.startsWith('-'))
  const remote = positional[0] ?? 'origin'
  const spec = (positional[1] ?? '').replace(/^\+/, '')
  let [source, branch] = spec.includes(':') ? spec.split(':') : [spec, spec]
  branch = (branch ?? '').replace(/^refs\/heads\//, '')
  if (!branch || branch === 'HEAD') {
    const head = await sh($, ['git', 'rev-parse', '--abbrev-ref', 'HEAD'], cwd, 10000)
    branch = head.stdout.trim()
    source = 'HEAD'
  }
  source = source || 'HEAD'
  const ref = `${remote}/${branch}`
  const known = await sh($, ['git', 'rev-parse', '--verify', '--quiet', ref], cwd, 10000)
  if (known.exitCode !== 0) return { summary: `force-push to ${ref}`, lines: [], note: `No local copy of ${ref}, so I can't tell which commits the push would drop. Run git fetch first.` }
  const log = await sh($, ['git', 'log', '--oneline', '--no-decorate', `${source}..${ref}`], cwd)
  const dropped = log.stdout.split('\n').filter(l => l !== '')
  return {
    summary: dropped.length === 0 ? `force-push to ${ref}: drops no commits` : `force-push to ${ref}: drops ${dropped.length} ${dropped.length === 1 ? 'commit' : 'commits'}`,
    lines: dropped.slice(0, LIST_MAX),
    more: Math.max(0, dropped.length - LIST_MAX),
    note: `Commits on ${ref} that ${source} doesn't have, as of the last fetch.`,
  }
}

const LISTERS: Record<string, { argv: string[]; pending: (l: string) => boolean; strip: (l: string) => string }> = {
  django: { argv: ['python3', 'manage.py', 'showmigrations', '--plan'], pending: l => l.startsWith('[ ]'), strip: l => l.slice(4) },
  alembic: { argv: ['alembic', 'history', '-r', 'current:head'], pending: l => l.includes('->'), strip: l => l },
  rails: { argv: ['bin/rails', 'db:migrate:status'], pending: l => /^\s*down\b/.test(l), strip: l => l.trim() },
  prisma: { argv: ['npx', '--no-install', 'prisma', 'migrate', 'status'], pending: l => /^\s{2}\S/.test(l), strip: l => l.trim() },
}

async function measureMigrations($: $, risk: Extract<Risk, { kind: 'migrate' }>, cwd: string): Promise<Report> {
  const lister = LISTERS[risk.tool]
  if (!lister) return { summary: 'run migrations', lines: [], note: "I can't list the pending migrations for this tool, so the list is not shown." }
  const run = await sh($, lister.argv, cwd, 20000).catch(error => ({ exitCode: -1, stdout: '', stderr: String(error) }))
  if (run.exitCode !== 0) return { summary: `run ${risk.label}`, lines: [], note: `Couldn't list pending migrations (${lister.argv.join(' ')} failed).` }
  const pending = run.stdout.split('\n').filter(lister.pending).map(lister.strip)
  return {
    summary: pending.length === 0 ? `run ${risk.label}: nothing pending` : `apply ${pending.length} pending ${pending.length === 1 ? 'migration' : 'migrations'}`,
    lines: pending.slice(0, LIST_MAX),
    more: Math.max(0, pending.length - LIST_MAX),
    note: `From ${lister.argv.join(' ')}.`,
  }
}
