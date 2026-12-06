// The only writer of CLAUDE.md (DRAFT.md 2.3 "CLAUDE.md writes").
// Each owner has one marked section; nothing outside the markers is touched.
//   <!-- nemo:<name> start -->
//   ...
//   <!-- nemo:<name> end -->
// Broken markers (a start without its end, or a section twice) stop the write.
import type { $ } from './types'

export type SectionName = 'nemo' | 'rules' | 'architecture'

const start = (name: string) => `<!-- nemo:${name} start -->`
const end = (name: string) => `<!-- nemo:${name} end -->`

export type Upsert = { ok: true; text: string; changed: boolean } | { ok: false; reason: string }

/** Pure: the file with the named section replaced (or appended), or why it cannot be written. */
export function upsertSection(file: string, name: SectionName, body: string): Upsert {
  const s = start(name)
  const e = end(name)
  const starts = file.split(s).length - 1
  const ends = file.split(e).length - 1
  if (starts !== ends || starts > 1) return { ok: false, reason: `CLAUDE.md has broken ${name} markers (${starts} start, ${ends} end)` }
  const block = `${s}\n${body.trim()}\n${e}`
  if (starts === 0) {
    const sep = file === '' ? '' : file.endsWith('\n\n') ? '' : file.endsWith('\n') ? '\n' : '\n\n'
    return { ok: true, text: `${file}${sep}${block}\n`, changed: true }
  }
  const from = file.indexOf(s)
  const to = file.indexOf(e)
  if (to < from) return { ok: false, reason: `CLAUDE.md has its ${name} end marker before its start` }
  const text = file.slice(0, from) + block + file.slice(to + e.length)
  return { ok: true, text, changed: text !== file }
}

/** Pure: the body of the named section, or null when it is absent. */
export function readSection(file: string, name: SectionName): string | null {
  const from = file.indexOf(start(name))
  const to = file.indexOf(end(name))
  if (from < 0 || to < from) return null
  return file.slice(from + start(name).length, to).trim()
}

/** Reads the file right before writing, so a concurrent edit outside the markers is kept. */
export async function writeSection($: $, path: string, name: SectionName, body: string): Promise<Upsert> {
  const file = (await $.fs.exists(path)) ? await $.fs.read(path) : ''
  const result = upsertSection(file, name, body)
  if (result.ok && result.changed) await $.fs.write(path, result.text)
  return result
}
