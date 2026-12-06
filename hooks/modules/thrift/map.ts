// Derived from dietrichgebert/ponytail@ebd8654c2c62 hooks/ponytail-map.js (MIT), modified.
// Modifications: TypeScript; files listed with `git ls-files` through $.process and
// read through $.fs; the walk fallback uses `find`. Same regexes, budget and order.
//
// Codebase map: the top-level functions, classes and exports of the project's
// source files, one line per folder, inside a character budget, so "reuse first"
// costs no search. Regex, not a parser: nested or dynamic definitions are missed.
import type { $ } from '../../core/types'

const MAX_FILES = 4000
const SRC = /\.(py|js|jsx|mjs|cjs|ts|tsx|go|rs|rb|java|kt|php|swift|cs)$/
const SKIP_DIR = /(^|\/)(node_modules|\.git|dist|build|out|vendor|venv|\.venv|__pycache__|coverage|\.next|target|migrations|versions|fixtures|tests?|__tests__|spec)(\/|$)/
const SKIP_FILE = /(^|\/)(test_[^/]*|[^/]*(_test|\.test|\.spec|\.gen|\.min|\.d)\.[a-z]+)$/
const NAME = /^(?:type\s+)?(?:[\w$]+\s+as\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)$/
const SAFE_PATH = /^[\w.@+$()[\]/-]+$/
const SHARED = /(util|helper|lib|common|shared|service|component|hook|core|model|schema|api)/i

const PATTERNS: Record<string, RegExp[]> = {
  py: [/^(?:async\s+)?def\s+([A-Za-z]\w*)/gm, /^class\s+([A-Za-z]\w*)/gm],
  js: [/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm, /^export\s*\{([^}]*)\}/gm],
  go: [/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/gm, /^type\s+([A-Z]\w*)/gm],
  rs: [/^pub\s+(?:async\s+)?(?:fn|struct|enum|trait|type)\s+(\w+)/gm],
  rb: [/^\s*(?:def|class|module)\s+([A-Za-z][\w.]*)/gm],
  jvm: [/^\s*(?:public\s+)?(?:static\s+)?(?:final\s+)?(?:class|interface|enum|record)\s+(\w+)/gm],
}
const LANG: Record<string, string> = { py: 'py', js: 'js', jsx: 'js', mjs: 'js', cjs: 'js', ts: 'js', tsx: 'js', go: 'go', rs: 'rs', rb: 'rb', java: 'jvm', kt: 'jvm', swift: 'jvm', cs: 'jvm', php: 'jvm' }

export function namesIn(file: string, text: string): string[] {
  const lang = LANG[file.split('.').pop() ?? '']
  const names: string[] = []
  for (const re of PATTERNS[lang ?? ''] ?? []) {
    for (const m of text.matchAll(re)) {
      for (const n of (m[1] ?? '').split(',').map(x => x.trim().match(NAME)?.[1]).filter((x): x is string => !!x)) {
        if (!n.startsWith('_') && !names.includes(n)) names.push(n)
      }
    }
  }
  return names
}

/** Pure: the map from files and their texts. */
export function formatMap(files: readonly { path: string; text: string }[], budget: number): string {
  const dirs = new Map<string, string[][]>()
  for (const f of files) {
    const names = namesIn(f.path, f.text)
    if (!names.length) continue
    const at = f.path.lastIndexOf('/')
    const dir = at < 0 ? '.' : f.path.slice(0, at)
    dirs.set(dir, [...(dirs.get(dir) ?? []), names])
  }
  const lines: string[] = []
  let used = 0
  let skipped = 0
  for (const [dir, perFile] of dirs) {
    const names = [...new Set(perFile.flatMap(n => n.slice(0, perFile.length > 8 ? 1 : 3)))]
    const line = `${dir}/: ${names.slice(0, 30).join(', ')}${names.length > 30 ? ', ...' : ''}`
    if (used + line.length > budget) {
      skipped++
      continue
    }
    lines.push(line)
    used += line.length + 1
  }
  if (!lines.length) return ''
  return 'Codebase map (what already exists; reuse it, read a file only when you need its details):\n' + lines.join('\n') + (skipped ? `\n(${skipped} more folders not listed)` : '')
}

export function pickFiles(listed: readonly string[]): string[] {
  return listed
    .filter(f => SAFE_PATH.test(f) && SRC.test(f) && !SKIP_DIR.test(f) && !SKIP_FILE.test(f))
    .slice(0, MAX_FILES)
    .sort((a, b) => Number(SHARED.test(b)) - Number(SHARED.test(a)) || a.localeCompare(b))
}

export async function buildMap($: $, root: string, budget: number): Promise<string> {
  const tracked = await $.process.run(['git', 'ls-files'], { cwd: root, timeoutMs: 3000 }).catch(() => undefined)
  let listed = tracked?.exitCode === 0 ? tracked.stdout.split('\n').filter(Boolean) : []
  if (listed.length === 0) {
    const walk = await $.process.run(['find', '.', '-maxdepth', '6', '-type', 'f', '-not', '-path', '*/.*', '-not', '-path', '*/node_modules/*'], { cwd: root, timeoutMs: 3000 }).catch(() => undefined)
    listed = (walk?.stdout ?? '').split('\n').filter(Boolean).map(f => f.replace(/^\.\//, ''))
  }
  const files: { path: string; text: string }[] = []
  for (const path of pickFiles(listed.slice(0, MAX_FILES * 5))) {
    const text = await $.fs.read(`${root}/${path}`).catch(() => '')
    if (text) files.push({ path, text: text.slice(0, 65536) })
    if (files.length >= 600) break // keep the session start quick
  }
  return formatMap(files, budget)
}
