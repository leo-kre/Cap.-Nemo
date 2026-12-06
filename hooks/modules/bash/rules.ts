// Readable Bash (G3): which commands are too hard to read at a glance.
// Pure and table-driven, so the rules are easy to tune and test.

export type Finding = { rule: string; reason: string }

/** Replaces quoted text with a placeholder so operators inside quotes are not counted. */
export function unquote(command: string): string {
  return command.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, m => (m.startsWith("'") ? "'…'" : '"…"'))
}

/** `cat > file <<'EOF' ... EOF`: writing a file the user asked for is fine, however long. */
export function isPlainHeredocWrite(command: string): boolean {
  return /^\s*cat\s+>{1,2}\s*\S+\s*<<-?\s*['"]?(\w+)['"]?\s*\n[\s\S]*\n\1\s*$/.test(command)
}

type Rule = { id: string; reason: string; test: (raw: string, bare: string) => boolean }

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length

export const RULES: readonly Rule[] = [
  { id: 'multiline', reason: 'it spans several lines', test: (raw, bare) => bare.trim().includes('\n') },
  { id: 'process-substitution', reason: 'it uses process substitution <( )', test: (raw, bare) => /[<>]\(/.test(bare) },
  { id: 'here-string', reason: 'it uses a here-string <<<', test: (raw, bare) => bare.includes('<<<') },
  { id: 'nested-substitution', reason: 'it nests $( $( ) )', test: (raw, bare) => /\$\([^)]*\$\(/.test(bare) },
  { id: 'backticks', reason: 'it uses backticks', test: (raw, bare) => bare.includes('`') },
  {
    id: 'redirect-tricks',
    reason: 'it uses redirect tricks (2>&1, 2>/dev/null, &>, |&, numbered descriptors)',
    test: (raw, bare) => /\d+>&\d+|\d+>\s*\/dev\/null|&>|\|&|(^|\s)\d+[<>]/.test(bare),
  },
  { id: 'sed-multi', reason: 'it edits in place with a multi-expression sed script', test: raw => /\bsed\s+(-[a-zA-Z]*i|--in-place)\b/.test(raw) && (count(raw, /\s-e\s/g) > 1 || /sed[^|]*'[^']*;[^']*'/.test(raw)) },
  { id: 'perl-e', reason: 'it runs perl -e', test: raw => /\bperl\s+(-\w*\s+)*-[a-zA-Z]*e\b/.test(raw) },
  { id: 'eval', reason: 'it uses eval', test: (raw, bare) => /(^|[;&|\s])eval\s/.test(bare) },
  { id: 'shell-wrap', reason: 'it wraps a command in bash -c / sh -c', test: (raw, bare) => /\b(ba|z)?sh\s+-c\b/.test(bare) },
  { id: 'find-exec', reason: 'it runs a command per file with find -exec', test: (raw, bare) => /\bfind\b[^|;]*\s-exec(dir)?\b/.test(bare) },
]

/** The first rule a command breaks, or null when it reads at a glance. */
export function check(command: string): Finding | null {
  if (isPlainHeredocWrite(command)) return null
  const bare = unquote(command)
  for (const rule of RULES) if (rule.test(command, bare)) return { rule: rule.id, reason: rule.reason }
  return null
}

/** Read-only commands (for output trimming): the plain allow-listed forms. */
export function isReadOnly(command: string): boolean {
  const bare = unquote(command).trim()
  if (/[>]|\b(rm|mv|cp|touch|mkdir|chmod|chown|tee|dd|install|npm|pnpm|yarn|pip|git\s+(add|commit|push|pull|merge|rebase|reset|checkout|switch|stash|clean|restore|tag))\b/.test(bare)) return false
  return /^(ls|cat|echo|grep|rg|find|head|tail|wc|pwd|tree|file|stat|du|df|git\s+(status|diff|log|show|branch|blame|ls-files|grep))\b/.test(bare)
}
