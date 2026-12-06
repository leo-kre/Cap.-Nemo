// Phase 2 acceptance (DRAFT.md): band rules, gate order and fail-closed,
// tabs without key conflicts, /nemo status, defaults row, plus the core's pure helpers.
import { describe, expect, test } from 'claude-code/testing'

import { layout, type Laid } from '../hooks/core/band'
import { upsertSection, readSection } from '../hooks/core/claudemd'
import { checkNames, splitArgs } from '../hooks/core/commands'
import { areaOf, parseAreas, parseNumstatZ, parsePorcelainZ } from '../hooks/core/git'
import { TABLES, pickLang, strings } from '../hooks/core/i18n'
import { en } from '../hooks/core/i18n/en'
import { firstJson } from '../hooks/core/model'
import { checkKeymap } from '../hooks/core/pane'
import { runGates } from '../hooks/core/pipeline'
import { estimateTokens, isOwnPrompt } from '../hooks/core/prompt'
import type { GateEntry } from '../hooks/core/types'
import { defaultsOff } from '../hooks/modules/modes'
import { MODULES, SUBS, TAB_META, TOPS } from '../hooks/wiring'

const row = (id: string, priority: number, tone: Laid['tone']): Laid => ({ id, priority, tone, view: { text: id } })

describe('band layout', () => {
  test('a danger row shows alone', async () => {
    const { shown, hidden } = layout([row('tip', 10, 'tip'), row('warn', 45, 'warn'), row('danger', 100, 'danger')], false)
    expect(shown.map(r => r.id)).toEqual(['danger'])
    expect(hidden).toBe(2)
  })
  test('up to two rows by priority, the rest behind +N', async () => {
    const rows = [row('a', 10, 'tip'), row('b', 50, 'tip'), row('c', 30, 'warn'), row('d', 40, 'info'), row('e', 20, 'tip')]
    const { shown, hidden } = layout(rows, false)
    expect(shown.map(r => r.id)).toEqual(['b', 'd'])
    expect(hidden).toBe(3)
    expect(layout(rows, true).shown.length).toBe(5)
  })
})

describe('pipeline', () => {
  const gate = (id: string, order: number, run: GateEntry['run']): GateEntry => ({ id, module: 'core', order, run })
  test('gates run in declared order and the first deny wins', async () => {
    const ran: string[] = []
    const out = await runGates(
      'Bash',
      [
        gate('second', 20, async () => (ran.push('second'), { deny: 'no' })),
        gate('first', 10, async () => (ran.push('first'), undefined)),
        gate('third', 30, async () => (ran.push('third'), undefined)),
      ],
      () => true,
      g => `error in ${g}`,
    )
    expect(ran).toEqual(['first', 'second'])
    expect(out.deny).toBe('no')
  })
  test('a throwing gate denies (fail closed)', async () => {
    const out = await runGates('Edit', [gate('boom', 10, async () => { throw new Error('x') })], () => true, g => `error in ${g}`)
    expect(out.deny).toBe('error in boom')
    expect(out.trace[0]?.verdict).toBe('error')
  })
  test('a gate of a module that is off is skipped', async () => {
    const out = await runGates('Edit', [gate('off', 10, async () => ({ deny: 'x' }))], () => false, g => g)
    expect(out.deny).toBeUndefined()
  })
})

describe('pane keymap', () => {
  test('two tabs with their own keys do not conflict', async () => {
    expect(checkKeymap([{ id: 'tree', keys: ['j', 'k', 'x'] }, { id: 'changes', keys: ['j', 'k', 'r'] }])).toEqual([])
  })
  test('a tab claiming a pane key or a key twice conflicts', async () => {
    expect(checkKeymap([{ id: 'a', keys: ['1', 'j', 'j'] }]).map(c => c.key)).toEqual(['1', 'j'])
  })
  test('the wired tabs have no conflicts', async () => {
    expect(checkKeymap(TAB_META)).toEqual([])
  })
})

describe('commands', () => {
  test('wired command names are unique', async () => {
    expect(checkNames(SUBS, TOPS)).toEqual([])
  })
  test('duplicates are found', async () => {
    expect(checkNames([{ name: 'x', module: 'core', summary: '' }, { name: 'x', module: 'core', summary: '' }], [])).toEqual(['duplicate: nemo x'])
  })
  test('arguments split on spaces, quotes keep parts together', async () => {
    expect(splitArgs('guards add "src/a b.ts"  now')).toEqual(['guards', 'add', 'src/a b.ts', 'now'])
  })
  test('/nemo status lists every module', async $ => {
    const { text } = await $.command.run({ command: 'nemo', args: 'status' } as never)
    for (const m of MODULES) expect(text).toContain(m.id)
    expect(text).toContain('Cap. Nemo')
  })
})

describe('i18n', () => {
  test('German has every English key', async () => {
    expect(Object.keys(TABLES.de).sort()).toEqual(Object.keys(en).sort())
  })
  test('variables are filled in', async () => {
    expect(strings('de')('band.more', { n: 4 })).toBe('+4')
  })
  test('auto picks German only for German settings or locale', async () => {
    expect(pickLang('auto', 'German', 'en_US.UTF-8')).toBe('de')
    expect(pickLang('auto', undefined, 'de_DE.UTF-8')).toBe('de')
    expect(pickLang('auto', 'french', 'fr_FR')).toBe('en')
    expect(pickLang('en', 'German', 'de_DE')).toBe('en')
  })
})

describe('CLAUDE.md sections', () => {
  test('append, replace in place, idempotent, other text kept', async () => {
    const a = upsertSection('# Project\n\nmine\n', 'nemo', 'rules v1')
    expect(a.ok && a.text).toBe('# Project\n\nmine\n\n<!-- nemo:nemo start -->\nrules v1\n<!-- nemo:nemo end -->\n')
    if (!a.ok) return
    const b = upsertSection(a.text + 'after\n', 'nemo', 'rules v2')
    expect(b.ok && b.text).toBe('# Project\n\nmine\n\n<!-- nemo:nemo start -->\nrules v2\n<!-- nemo:nemo end -->\nafter\n')
    if (!b.ok) return
    const c = upsertSection(b.text, 'nemo', 'rules v2')
    expect(c.ok && c.changed).toBe(false)
    expect(readSection(b.text, 'nemo')).toBe('rules v2')
  })
  test('sections of different owners stay separate', async () => {
    const a = upsertSection('', 'rules', '- use pnpm')
    if (!a.ok) throw new Error('write refused')
    const b = upsertSection(a.text, 'nemo', 'undo: /history')
    if (!b.ok) throw new Error('write refused')
    expect(readSection(b.text, 'rules')).toBe('- use pnpm')
    expect(readSection(b.text, 'nemo')).toBe('undo: /history')
  })
  test('broken markers stop the write', async () => {
    expect(upsertSection('<!-- nemo:rules start -->\nx\n', 'rules', 'y').ok).toBe(false)
  })
})

describe('git parsing and areas', () => {
  test('porcelain -z with a rename', async () => {
    expect(parsePorcelainZ(' M a.ts\0R  new.ts\0old.ts\0?? n.md\0')).toEqual([
      { path: 'a.ts', status: ' M' },
      { path: 'new.ts', status: 'R ' },
      { path: 'n.md', status: '??' },
    ])
  })
  test('numstat -z with binary and rename', async () => {
    const m = parseNumstatZ('3\t1\ta.ts\0-\t-\timg.png\0' + '2\t0\t\0old.ts\0new.ts\0')
    expect(m.get('a.ts')).toEqual({ added: 3, removed: 1 })
    expect(m.get('img.png')).toEqual({ added: 0, removed: 0 })
    expect(m.get('new.ts')).toEqual({ added: 2, removed: 0 })
  })
  test('areas from the default setting', async () => {
    const rules = parseAreas('database=db,migrations,prisma; server=server,api; frontend=web,ui; docs=docs,*.md')
    expect(areaOf('migrations/001.sql', rules)).toBe('database')
    expect(areaOf('server/routes/a.py', rules)).toBe('server')
    expect(areaOf('src/web/App.tsx', rules)).toBe('frontend')
    expect(areaOf('README.md', rules)).toBe('docs')
    expect(areaOf('lib/x.go', rules)).toBe('lib')
    expect(areaOf('main.go', rules)).toBe('.')
  })
})

describe('prompt and model helpers', () => {
  test('only the person\'s own prompts count', async () => {
    expect(isOwnPrompt('fix it', 'composer', false)).toBe(true)
    expect(isOwnPrompt('/chum', 'composer', true)).toBe(false)
    expect(isOwnPrompt('hi', 'plugin', false)).toBe(false)
  })
  test('token estimate', async () => {
    expect(estimateTokens('abcdefgh')).toBe(2)
  })
  test('first JSON object in a reply', async () => {
    expect(firstJson('sure: {"scope":"large","reason":"x"} done')).toEqual({ scope: 'large', reason: 'x' })
    expect(firstJson('no json')).toBeNull()
  })
})

describe('G5 defaults row', () => {
  const d = { model: 'opusplan', permissionMode: 'plan', kept: false, snoozedUntilTurn: 0 }
  test('nothing to say on opusplan in plan mode', async () => {
    expect(defaultsOff(d, 0, false)).toBeNull()
  })
  test('a manual switch raises the row', async () => {
    expect(defaultsOff({ ...d, model: 'sonnet' }, 0, false)).toEqual({ offModel: true, offPlan: false })
    expect(defaultsOff({ ...d, permissionMode: 'acceptEdits' }, 0, false)).toEqual({ offModel: false, offPlan: true })
  })
  test('leaving plan mode by approving a plan is expected', async () => {
    expect(defaultsOff({ ...d, permissionMode: 'default' }, 0, true)).toBeNull()
  })
  test('kept or snoozed hides it until the snooze ends', async () => {
    expect(defaultsOff({ ...d, model: 'sonnet', kept: true }, 0, false)).toBeNull()
    expect(defaultsOff({ ...d, model: 'sonnet', snoozedUntilTurn: 5 }, 4, false)).toBeNull()
    expect(defaultsOff({ ...d, model: 'sonnet', snoozedUntilTurn: 5 }, 5, false)).not.toBeNull()
  })
})
