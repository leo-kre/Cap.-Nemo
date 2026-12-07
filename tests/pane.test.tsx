// Cap. Nemo's panes: each tab command opens its own pane and closes it again,
// nothing opens at session start by default, unasked opens respect a pane the
// person closed, and a hold's details box fits the rows above the dialog.
import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { paneIdOf, resolveTab, tabOfPane } from '../hooks/core/pane'
import { fitHold, rowCost } from '../hooks/core/hold'
import { readOptions } from '../hooks/modules/tree/options'
import { settings } from '../hooks/modules/tree/state'

test('the pane background is transparent unless switched off', async () => {
  readOptions({})
  expect(settings.transparentAsked).toBe(true)
  readOptions({ transparent: 'off' })
  expect(settings.transparentAsked).toBe(false)
})

type PaneRow = { id: string; title: string; isShown: boolean; isFocused: boolean; isPlaced: boolean }

/** A surface that places every pane, keeping the engine's record of what is open (the newest shown). */
function surface(on: On, placed = true) {
  const opens: { id: string; title?: string; focus?: true }[] = []
  const closes: string[] = []
  let open: PaneRow[] = []
  on('ui.open', (_$, e) => {
    opens.push({ id: e.id, title: e.title, focus: e.focus })
    open = [...open.filter(p => p.id !== e.id).map(p => ({ ...p, isShown: false })), { id: e.id, title: e.title ?? e.id, isShown: placed, isFocused: Boolean(e.focus), isPlaced: placed }]
    return { value: placed ? { isPlaced: true as const } : { isPlaced: false as const, reason: 'needs 144 columns, has 100' } }
  })
  on('ui.close', (_$, e) => {
    closes.push(e.id)
    open = open.filter(p => p.id !== e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: open }))
  return { opens, closes, ids: () => open.map(p => p.id) }
}

const run = (command: string, args = '', isFullscreen = true) =>
  ({ command, args, origin: { kind: 'composer' as const }, presentation: { isFullscreen, columns: 200 } }) as never

const PANE = (id: string, placement: 'dock' | 'inline' = 'dock') =>
  ({
    plugin: 'cap-nemo',
    surface: 'terminal',
    component: 'Pane',
    requestId: id,
    props: { title: id, isFocused: true, bodyColumns: 60, placement, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  }) as const

test('each tab has its own pane id; the Tree keeps cap-nemo', () => {
  expect(paneIdOf('tree')).toBe('cap-nemo')
  expect(paneIdOf('inventory')).toBe('cap-nemo-inventory')
  expect(tabOfPane('cap-nemo-changes')).toBe('changes')
  expect(tabOfPane('someone-else')).toBeUndefined()
})

test('/inventory opens its own pane, and a second /inventory closes it', async ($, on) => {
  const s = surface(on)
  const first = await $.command.run(run('inventory'))
  expect(s.opens).toEqual([{ id: 'cap-nemo-inventory', title: 'Inventory', focus: true }])
  expect(JSON.stringify(first)).not.toContain('Plugins and mods') // no text dump when the pane shows
  const ui = await $.ui.mount(PANE('cap-nemo-inventory'))
  expect((await ui.find({ type: 'Text', text: /Plugins and mods/ }))?.text).toContain('Plugins and mods')
  await ui.unmount()
  const second = await $.command.run(run('inventory'))
  expect(s.closes).toEqual(['cap-nemo-inventory'])
  expect(JSON.stringify(second)).toContain('closed')
})

test('/history opens the Changes pane, beside an open Inventory pane', async ($, on) => {
  const s = surface(on)
  await $.command.run(run('inventory'))
  await $.command.run(run('history'))
  expect(s.ids()).toEqual(['cap-nemo-inventory', 'cap-nemo-changes'])
  expect(s.closes).toEqual([])
  const ui = await $.ui.mount(PANE('cap-nemo-changes'))
  expect((await ui.find({ type: 'Text', text: /Claude entries/ }))?.text).toContain('0 Claude entries')
  await ui.unmount()
})

test('/inventory on the main screen opens inline and says how to split beside the chat', async ($, on) => {
  surface(on)
  const out = await $.command.run(run('inventory', '', false))
  expect(JSON.stringify(out)).toContain('/tui fullscreen')
})

test('/inventory with a part prints it; with no surface to place the pane it prints the text', async ($, on) => {
  const s = surface(on, false)
  const part = await $.command.run(run('inventory', 'web'))
  expect(s.opens).toEqual([])
  expect(JSON.stringify(part)).toContain('Web searches')
  const waiting = await $.command.run(run('inventory'))
  expect(JSON.stringify(waiting)).toContain('needs 144 columns')
  expect(JSON.stringify(waiting)).toContain('Plugins and mods')
})

test('an unasked open (a plan starting) opens the Agents pane without closing the one shown', async ($, on) => {
  mock.store(on)
  on('session.id', () => ({ value: 's1' }))
  on('ui.status', () => ({ value: undefined }))
  const s = surface(on)
  await $.command.run(run('inventory'))
  await $.tool.call({ tool: 'mcp__cap-nemo__progress', title: 'Plan', tasks: [{ title: 'one' }, { title: 'two' }] } as never)
  expect(s.ids()).toContain('cap-nemo-inventory')
  expect(s.ids()).toContain('cap-nemo-agents')
})

test('inline, the Tree pane explains how to dock it and stays open', async ($, on) => {
  const s = surface(on)
  await $.command.run(run('nemo'))
  const ui = await $.ui.mount({ ...PANE('cap-nemo', 'inline'), viewport: { columns: 120, rows: 40, isFullscreen: false } })
  expect((await ui.find({ type: 'Text', text: /fullscreen/ }))?.text).toContain('/tui fullscreen')
  expect(s.closes).toEqual([])
  await ui.unmount()
})

test('resolveTab falls back to the first tab that is on', () => {
  expect(resolveTab('tree', ['tree', 'inventory'])).toBe('tree')
  expect(resolveTab('tree', ['inventory'])).toBe('inventory')
  expect(resolveTab('x', [])).toBe('')
})

test('a hold with many lines fits the 12 rows above the terminal dialog', () => {
  const lines = Array.from({ length: 40 }, (_, i) => `src/some/long/path/to/a/file-number-${i}-with-a-long-name.ts`)
  const hold = { title: 'Destructive command', summary: 'delete 40 files in src', lines, more: 3, note: 'Measured with a dry run.' }
  const rows = fitHold(hold, '1 more waiting', 12)
  const used = rows.reduce((n, r) => n + rowCost(r.text), 0) + 2 // the border
  expect(used).toBeLessThanOrEqual(12)
  expect(rows[0]?.kind).toBe('title')
  const shown = rows.filter(r => r.kind === 'line').length
  expect(rows.find(r => /^ {2}\+/.test(r.text))?.text).toBe(`  + ${40 - shown + 3}`)
})

test('a short hold shows every line', () => {
  const rows = fitHold({ title: 'git reset --hard', summary: 'drop 2 changed files', lines: ['a.ts', 'b.ts'] }, undefined, 12)
  expect(rows.map(r => r.text)).toEqual(['⚠ git reset --hard', 'drop 2 changed files', '  a.ts', '  b.ts'])
})
