// progress: the plan row, the progress/step tools, the price estimate.
import { expect, mock, test } from 'claude-code/testing'

import { costOf, merge } from '../hooks/modules/progress'

test('a report merges into the flow; fields left out keep their value', async () => {
  const a = merge(null, { title: 'Add export', tasks: [{ title: 'parser', after: [] }, { title: 'route', after: [1] }] })
  expect(a.total).toBe(2)
  const b = merge(a, { done: 1, phase: 'review' })
  expect(b).toEqual({ ...a, done: 1, phase: 'review' })
  expect(merge({ ...b, finished: true }, { title: 'Next' }).done).toBe(0)
})

test('cost estimate from list prices', async () => {
  const usage = { input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
  expect(Math.round(costOf('claude-sonnet-5-5', usage) * 1000)).toBe(3000)
  expect(Math.round(costOf('claude-haiku-5-5', { ...usage, input_tokens: 50_000 }) * 1000)).toBe(55)
})

test('the progress tool is answered by Cap. Nemo, the main session only; the row shows it', async ($, on) => {
  mock.store(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 's1' }))
  on('ui.status', () => ({ value: undefined }))
  const r = await $.tool.call({ tool: 'mcp__cap-nemo__progress', title: 'Add CSV export', total: 3, done: 1, phase: 'delegate' } as never)
  expect(JSON.stringify(r)).toContain('ok: Add CSV export 1/3 (delegate)')
  const fromAgent = await $.tool.call({ tool: 'mcp__cap-nemo__progress', title: 'hijack', agentId: 'a1' } as never)
  expect(JSON.stringify(fromAgent)).toContain('only the main session')
  const BAND = { plugin: 'cap-nemo', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} } } as const
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Text', text: /Add CSV export/ }))?.text).toContain('1/3')
  await ui.unmount()
})
