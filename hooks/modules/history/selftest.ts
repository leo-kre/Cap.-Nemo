// /nemo selftest: end-to-end checks that need real processes and real tool
// calls, which `claude plugin test` cannot give. Run by scripts/selftest.sh in a
// throwaway repo (`claude -p "/nemo selftest"`: answered by the mod, no model call).
// Refuses to run anywhere but a folder named cap-nemo-selftest-*.
import type { $ } from '../../core/types'
import { historyCommand } from '.'
import { onClaudemdSession } from '../claudemd'
import { DIR, type Entry } from './log'
import { apply, preview } from './revert'

type Result = { name: string; ok: boolean; note: string }

async function entries($: $, root: string): Promise<Entry[]> {
  return JSON.parse(await $.fs.read(`${root}/${DIR}/entries.json`)) as Entry[]
}

async function edit($: $, path: string, from: string, to: string): Promise<string | undefined> {
  await $.tool.call({ tool: 'Read', file_path: path } as never)
  const r = await $.tool.call({ tool: 'Edit', file_path: path, old_string: from, new_string: to } as never)
  return r.deny ?? (r.isError ? String(r.text ?? 'error') : undefined)
}

async function revert($: $, root: string, id: number, take: string[] = []) {
  const entry = (await entries($, root)).find(e => e.id === id)!
  const plan = await preview($, root, entry)
  if (plan.some(p => p.status === 'conflict' && !take.includes(p.path))) return { plan, applied: false }
  await apply($, root, entry, plan, new Set(take))
  return { plan, applied: true }
}

export async function selftest($: $): Promise<string> {
  const root = await $.session.cwd()
  if (!/\/cap-nemo-selftest-[^/]+$/.test(root)) return 'selftest runs only in a scratch folder named cap-nemo-selftest-* (scripts/selftest.sh makes one).'
  const results: Result[] = []
  const check = (name: string, ok: boolean, note = '') => results.push({ name, ok, note })
  const a = `${root}/a.py`
  const b = `${root}/b.py`
  try {
    // Setup by scripts/selftest.sh: a.py (60 lines) and b.py (20 lines) committed.
    // 1. The person edits a.py line 5 (uncommitted); Claude edits b.py (entry 1) and a.py line 40 (entry 2).
    await $.fs.write(a, (await $.fs.read(a)).replace('a line 5\n', 'a line 5 USER\n'))
    check('Claude edits b.py', (await edit($, b, 'b line 3\n', 'b line 3 CLAUDE\n')) === undefined)
    check('Claude edits a.py line 40', (await edit($, a, 'a line 40\n', 'a line 40 CLAUDE\n')) === undefined)
    let list = await entries($, root)
    const e1 = list.find(e => e.description.includes('b.py'))
    const e2 = list.find(e => e.description.includes('a.py'))
    check('two entries recorded', !!e1 && !!e2, list.map(e => `${e.id}:${e.kind}:${e.description}`).join(', '))
    if (e1 && e2) {
      const r2 = await revert($, root, e2.id)
      const textA = await $.fs.read(a)
      check('revert entry 2: only Claude’s a.py hunk goes, the user’s line stays', r2.applied && textA.includes('a line 5 USER') && textA.includes('a line 40\n') && !textA.includes('CLAUDE'), r2.plan.map(p => `${p.path}:${p.status}:${p.note}`).join('; '))
      const r1 = await revert($, root, e1.id)
      check('revert entry 1: b.py restored', r1.applied && !(await $.fs.read(b)).includes('CLAUDE'))
    }
    // 2. A conflicting later edit: Claude changes line 10, the person changes the same line afterwards.
    check('Claude edits a.py line 10', (await edit($, a, 'a line 10\n', 'a line 10 CLAUDE\n')) === undefined)
    list = await entries($, root)
    const e3 = list.at(-1)!
    await $.fs.write(a, (await $.fs.read(a)).replace('a line 10 CLAUDE\n', 'a line 10 CLAUDE+USER\n'))
    const before = await $.fs.read(a)
    const r3 = await revert($, root, e3.id)
    check('revert with a conflicting later edit writes nothing and shows the conflict', !r3.applied && r3.plan.some(p => p.status === 'conflict') && (await $.fs.read(a)) === before, r3.plan.map(p => `${p.status}:${p.note}`).join('; '))
    // 3. An external edit between entries appears as its own row.
    await $.fs.write(`${root}/notes.md`, 'written by the person\n')
    check('Claude edits b.py again', (await edit($, b, 'b line 7\n', 'b line 7 CLAUDE\n')) === undefined)
    list = await entries($, root)
    const ext = [...list].reverse().find(e => e.kind === 'external')
    check('external edit logged as an EXT row', !!ext && ext.files.some(f => f.path === 'notes.md' && f.change === 'A'), ext ? ext.files.map(f => f.change + f.path).join(',') : 'none')
    // 4. A file Claude created is deleted on revert only while unchanged.
    await $.tool.call({ tool: 'Write', file_path: `${root}/new.py`, content: 'x = 1\n' } as never)
    const e4 = (await entries($, root)).at(-1)!
    const r4 = await revert($, root, e4.id)
    check('revert deletes a file Claude created (unchanged since)', r4.applied && !(await $.fs.exists(`${root}/new.py`)), r4.plan.map(p => p.note).join('; '))
    // 5. /history prints from disk.
    check('/history lists the entries', (await historyCommand($, [])).includes('history.log'))
    check('.gitignore holds .claude-history/', (await $.fs.read(`${root}/.gitignore`)).includes(`${DIR}/`))
    // 6. CLAUDE.md: gitignored at session start; the Cap. Nemo block is added once, other text kept.
    check('.gitignore holds CLAUDE.md', (await $.fs.read(`${root}/.gitignore`)).split('\n').includes('CLAUDE.md'))
    await $.fs.write(`${root}/CLAUDE.md`, '# Project\n\nmy notes\n')
    await onClaudemdSession($)
    await onClaudemdSession($)
    const md = await $.fs.read(`${root}/CLAUDE.md`)
    check('Cap. Nemo block added once, own text kept', md.split('<!-- nemo:nemo start -->').length === 2 && md.startsWith('# Project\n\nmy notes\n'))
  } catch (error) {
    check('selftest ran to the end', false, String(error).slice(0, 300))
  }
  const failed = results.filter(r => !r.ok).length
  return [...results.map(r => `${r.ok ? 'pass' : 'FAIL'}  ${r.name}${r.note && !r.ok ? `\n      ${r.note}` : ''}`), `${results.length - failed} pass, ${failed} fail`].join('\n')
}
