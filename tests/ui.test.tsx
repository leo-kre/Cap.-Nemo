// The band and pane as drawn through the plugin, on terminal and desktop.
import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'cap-nemo',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const PANE = {
  plugin: 'cap-nemo',
  component: 'Pane',
  requestId: 'cap-nemo',
  props: { title: 'Cap. Nemo', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

test('the band draws nothing while there is nothing to say', async ($, on) => {
  on('ui.status', () => ({ value: undefined }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const drawn = [...(await ui.findAll({ type: 'Text' })).map(x => x.text), ...(await ui.findAll({ type: 'Button' })).map(x => String(x.props.label))]
    expect(drawn.filter(x => /Cap\. Nemo|\$0\.00|Details|Review/.test(String(x)))).toEqual([])
    await ui.unmount()
  }
})

test('the band recommends switching back after a manual model switch', async ($, on) => {
  on('classic.PostModelSwitch', () => ({}))
  await $.classic.PostModelSwitch({ from_model: 'claude-opus-5-5', to_model: 'claude-sonnet-5-5', requested_model: 'sonnet', source: 'command', context_tokens: 0, prompt_cache_warm: false, cache_ttl: '1h', estimated_cache_write_usd: 0, pricing: 'default' } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /opusplan/ }))?.text).toContain('Recommended: switch back')
  await ui.press({ key: 'defaults-keep' })
  expect(await ui.find({ type: 'Text', text: /Recommended/ })).toBeUndefined()
  await ui.unmount()
})

test('the Changes and Inventory panes draw their own content', async $ => {
  for (const surface of ['terminal', 'desktop'] as const) {
    const changes = await $.ui.mount({ ...PANE, requestId: 'cap-nemo-changes', surface })
    expect((await changes.find({ type: 'Text', text: /Claude entries/ }))?.text).toContain('0 Claude entries')
    await changes.unmount()
    const inventory = await $.ui.mount({ ...PANE, requestId: 'cap-nemo-inventory', surface })
    expect((await inventory.find({ type: 'Text', text: /Plugins and mods/ }))?.text).toContain('Plugins and mods')
    await inventory.unmount()
  }
})

import { withHotkeys } from '../hooks/core/band'

test('every band button gets a digit hotkey; ones it asked for are kept', async () => {
  const noop = () => undefined
  const rows = withHotkeys([
    { id: 'a', priority: 2, tone: 'tip', view: { text: 'a', buttons: [{ key: 'x', label: 'X', onPress: noop }, { key: 'y', label: 'Y', hotkey: '1', onPress: noop }] } },
    { id: 'b', priority: 1, tone: 'info', view: { text: 'b', buttons: [{ key: 'z', label: 'Z', onPress: noop }] } },
  ])
  expect(rows.flatMap(r => (r.view.buttons ?? []).map(b => `${b.key}${b.hotkey}`))).toEqual(['x2', 'y1', 'z3'])
})

import { capButtons, MAX_BUTTONS } from '../hooks/core/band'

test('a band row shows at most MAX_BUTTONS buttons, the first ones', () => {
  const noop = () => undefined
  const buttons = ['a', 'b', 'c', 'd', 'e'].map(key => ({ key, label: key, onPress: noop }))
  const [row] = capButtons([{ id: 'r', priority: 1, tone: 'tip', view: { text: 'r', buttons } }])
  expect(row?.view.buttons?.map(b => b.key)).toEqual(['a', 'b', 'c'].slice(0, MAX_BUTTONS))
})

test('the 🎣 marker leads the hint text, right after Claude Code’s mode label', async ($, on) => {
  let hint = ''
  on('ui.render', ($h, e) => {
    hint = String((e.props as { hint?: unknown }).hint)
    const { Text } = $h.ui.resolve(e)
    return <Text>{hint}</Text>
  })
  const ui = await $.ui.mount({ plugin: 'cap-nemo', surface: 'terminal', component: 'PromptHint', props: { isDraft: false, isWorking: false, hint: '(shift+tab to cycle) · ← for agents' } } as never)
  expect(hint).toBe('🎣 (shift+tab to cycle) · ← for agents')
  await ui.unmount()
})

test('Back runs /model opusplan and /plan, and the row closes at once', async ($, on) => {
  const ran: string[] = []
  on('classic.PostModelSwitch', () => ({}))
  on('command.run', (_$, e) => (ran.push(`${e.command} ${e.args ?? ''}`.trim()), { text: '' }))
  on('ui.toast', () => ({ value: undefined }))
  await $.classic.PostModelSwitch({ from_model: 'claude-opus-5-5', to_model: 'claude-sonnet-5-5', requested_model: 'sonnet', source: 'command', context_tokens: 0, prompt_cache_warm: false, cache_ttl: '1h', estimated_cache_write_usd: 0, pricing: 'default' } as never)
  await $.classic.SessionStart({ source: 'startup', permission_mode: 'auto' } as never).catch(() => undefined)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ key: 'defaults-back' }))?.props.label).toBe('Back to plan mode + opusplan')
  await ui.press({ key: 'defaults-back' })
  expect(ran).toEqual(['model opusplan', 'plan'])
  expect(await ui.find({ key: 'defaults-back' })).toBeUndefined()
  await ui.unmount()
})

test('opusplan switching to Opus for plan mode (source auto) does not count as leaving opusplan', async ($, on) => {
  on('classic.PostModelSwitch', () => ({}))
  await $.classic.PostModelSwitch({ from_model: 'claude-sonnet-5-5', to_model: 'claude-opus-5-5', requested_model: null, source: 'auto', context_tokens: 0, prompt_cache_warm: false, cache_ttl: '1h', estimated_cache_write_usd: 0, pricing: 'default' } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /opusplan/ })).toBeUndefined()
  await ui.unmount()
})
