// Section 7 acceptance: one MCP call, one WebSearch and one skill each appear once; /inventory web lists the query.
import { expect, test } from 'claude-code/testing'

import { addCall, statusText } from '../hooks/modules/inventory'
import type { NemoInventory } from '../types'

test('calls are counted per kind', async () => {
  let inv: NemoInventory = { plugins: [], mcp: {}, web: [], skills: {}, agents: {}, builtins: {} }
  inv = addCall(inv, 'mcp__github__search', {}, 1, 1)
  inv = addCall(inv, 'mcp__github__search', {}, 2, 1)
  inv = addCall(inv, 'WebSearch', { query: 'rsync link-dest' }, 3, 2)
  inv = addCall(inv, 'Agent', { subagent_type: 'Explore', model: 'haiku' }, 4, 2)
  expect(inv.mcp['mcp__github__search']?.calls).toBe(2)
  expect(inv.web.length).toBe(1)
  expect(inv.agents['Explore']?.model).toBe('haiku')
  expect(statusText(inv, 'default')).toBe('🎣 · web 1 · mcp 2')
  expect(statusText(inv, 'chum')).toBe('🐟 chum · web 1 · mcp 2')
})

test('through the plugin: MCP, WebSearch and a skill appear once each', async ($, on) => {
  on('tool.call', () => ({ result: {} as never }))
  on('ui.status', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000 }, rateLimits: [] } }))
  await $.tool.call({ tool: 'mcp__notion__search', query: 'x' } as never)
  await $.tool.call({ tool: 'WebSearch', query: 'claude code mods' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'pdf' } as never)
  const all = (await $.command.run({ command: 'inventory', args: 'all' } as never)).text ?? ''
  expect(all).toContain('notion · search  ×1')
  expect(all).toContain('pdf  ×1')
  const web = (await $.command.run({ command: 'inventory', args: 'web' } as never)).text ?? ''
  expect(web).toContain('claude code mods')
})
