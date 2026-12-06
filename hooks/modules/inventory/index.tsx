// inventory: what this chat uses and has used (Section 7): plugins and mods,
// MCP tools with call counts, web searches and fetches, skills, subagents and
// built-in tool counts. Observed passively, kept in $.state only, never sent anywhere.
import { atom, read, update } from 'claude-code'
import type { RenderElement, RenderInput, ToolCallInput } from 'claude-code'

import { s } from '../../core/context'
import type { $ } from '../../core/types'
import type { NemoInventory } from '../../../types'

const inventoryAtom = atom(
  { plugin: 'cap-nemo', key: 'inventory' } as const,
  { plugins: [], mcp: {}, web: [], skills: {}, agents: {}, builtins: {} } as NemoInventory,
  { shape: 'inventory-1' },
)
const turnAtom = atom({ plugin: 'cap-nemo', key: 'turn' } as const, 0)
const modeAtom = atom({ plugin: 'cap-nemo', key: 'mode' } as const, 'default' as 'default' | 'chum')

const EMPTY: NemoInventory = { plugins: [], mcp: {}, web: [], skills: {}, agents: {}, builtins: {} }
const BUILTINS = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash', 'Grep', 'Glob', 'LS', 'TodoWrite', 'Task', 'Agent', 'WebSearch', 'WebFetch', 'Skill'])

const bump = (map: Record<string, { calls: number; lastAt: number }>, key: string, at: number) => ({ ...map, [key]: { calls: (map[key]?.calls ?? 0) + 1, lastAt: at } })

/** Pure: the inventory after one tool call. */
export function addCall(inv: NemoInventory, tool: string, input: Record<string, unknown>, at: number, turn: number): NemoInventory {
  const str = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '')
  let next: NemoInventory = { ...inv }
  if (tool.startsWith('mcp__')) next = { ...next, mcp: bump(inv.mcp, tool, at) }
  if (BUILTINS.has(tool)) next = { ...next, builtins: { ...inv.builtins, [tool]: (inv.builtins[tool] ?? 0) + 1 } }
  if (tool === 'WebSearch') next = { ...next, web: [...inv.web, { kind: 'search' as const, query: str('query'), at, turn }].slice(-200) }
  if (tool === 'WebFetch') next = { ...next, web: [...inv.web, { kind: 'fetch' as const, query: str('url'), at, turn }].slice(-200) }
  if (tool === 'Skill') next = { ...next, skills: bump(inv.skills, str('skill') || str('name') || 'skill', at) }
  if (tool === 'Agent' || tool === 'Task') {
    const type = str('subagent_type') || 'general-purpose'
    const prev = inv.agents[type]
    next = { ...next, agents: { ...inv.agents, [type]: { calls: (prev?.calls ?? 0) + 1, lastAt: at, model: str('model') || prev?.model || '' } } }
  }
  return next
}

export async function onInventorySession($: $): Promise<void> {
  const enabled = await $.settings.read({ key: 'enabledPlugins' }).catch(() => undefined)
  const plugins = enabled && typeof enabled === 'object' ? Object.entries(enabled as Record<string, unknown>).filter(([, on]) => on === true).map(([name]) => ({ name, version: '' })) : []
  await update($, inventoryAtom, () => ({ ...EMPTY, plugins }))
}

export async function onPluginRegistered($: $, name: string, version: string | undefined): Promise<void> {
  await update($, inventoryAtom, inv => (inv.plugins.some(p => p.name === name || p.name.startsWith(`${name}@`)) ? inv : { ...inv, plugins: [...inv.plugins, { name, version: version ?? '' }] }))
}

export async function onInventoryCall($: $, e: ToolCallInput): Promise<void> {
  const turn = await read($, turnAtom)
  const inv = await update($, inventoryAtom, x => addCall(x, String(e.tool), e as unknown as Record<string, unknown>, Date.now(), turn))
  $.ui.status(statusText(inv, await read($, modeAtom)))
}

export function statusText(inv: NemoInventory, mode: 'default' | 'chum'): string {
  const web = inv.web.length
  const mcp = Object.values(inv.mcp).reduce((n, x) => n + x.calls, 0)
  const marker = mode === 'chum' ? '🐟 chum' : '🎣'
  return web + mcp === 0 ? marker : `${marker} · web ${web} · mcp ${mcp}`
}

const ago = (at: number) => {
  const m = Math.round((Date.now() - at) / 60000)
  return m < 1 ? 'now' : m < 60 ? `${m}m` : `${Math.round(m / 60)}h`
}

/** Pure: the inventory as text lines (for /inventory and the tab). */
export function inventoryLines(inv: NemoInventory, part: string, labels: Record<'plugins' | 'mcp' | 'web' | 'skills' | 'agents' | 'builtins', string>): string[] {
  const out: string[] = []
  const want = (p: string) => part === 'all' || part === p
  if (want('plugins')) out.push(`${labels.plugins} (${inv.plugins.length})`, ...inv.plugins.map(p => `  ${p.name}${p.version ? ` ${p.version}` : ''}`))
  if (want('mcp')) out.push(`${labels.mcp}`, ...Object.entries(inv.mcp).sort((a, b) => b[1].calls - a[1].calls).map(([k, v]) => `  ${k.replace(/^mcp__/, '').replace('__', ' · ')}  ×${v.calls}  ${ago(v.lastAt)}`))
  if (want('web')) out.push(`${labels.web} (${inv.web.length})`, ...[...inv.web].reverse().slice(0, 30).map(w => `  ${w.kind === 'search' ? '🔍' : '🌐'} ${w.query}  (turn ${w.turn}, ${ago(w.at)})`))
  if (want('skills')) out.push(`${labels.skills}`, ...Object.entries(inv.skills).map(([k, v]) => `  ${k}  ×${v.calls}  ${ago(v.lastAt)}`))
  if (want('agents')) out.push(`${labels.agents}`, ...Object.entries(inv.agents).map(([k, v]) => `  ${k}${v.model ? ` (${v.model})` : ''}  ×${v.calls}  ${ago(v.lastAt)}`))
  if (want('builtins') || part === 'all') out.push(`${labels.builtins}: ${Object.entries(inv.builtins).map(([k, n]) => `${k} ${n}`).join(', ') || '-'}`)
  return out
}

function labels() {
  const t = s()
  return { plugins: t('inv.plugins'), mcp: t('inv.mcp'), web: t('inv.web'), skills: t('inv.skills'), agents: t('inv.agents'), builtins: t('inv.builtins') }
}

export async function inventoryCommand($: $, args: readonly string[]): Promise<string> {
  const part = ['plugins', 'mcp', 'web', 'skills', 'agents', 'all'].includes(args[0] ?? '') ? args[0]! : 'all'
  const usage = await $.session.usage().catch(() => undefined)
  const cost = usage?.cost?.usd !== undefined ? ` · $${usage.cost.usd.toFixed(2)}` : ''
  const fill = usage?.context.percent !== undefined ? ` · context ${usage.context.percent}%` : ''
  return [...inventoryLines(await read($, inventoryAtom), part, labels()), `${s()('inv.total')}${cost}${fill}`].join('\n')
}

/** The Inventory tab: one section per kind; a web row is a button that copies its query or address. */
export async function inventoryTab($: $, e: RenderInput<'Pane'>): Promise<RenderElement> {
  const { Box, Text, Button } = $.ui.resolve(e)
  const inv = await read($, inventoryAtom)
  const l = labels()
  const byCalls = <T extends { calls: number }>(map: Record<string, T>) => Object.entries(map).sort((a, b) => b[1].calls - a[1].calls)
  const head = (key: string, text: string) => <Text key={`inv-h-${key}`} bold>{text}</Text>
  const row = (key: string, text: string) => <Text key={key} dimColor wrap="truncate-end">{`  ${text}`}</Text>
  const none = (key: string) => <Text key={`inv-none-${key}`} dimColor>{'  -'}</Text>
  const mcp = byCalls(inv.mcp)
  const skills = byCalls(inv.skills)
  const agents = byCalls(inv.agents)
  const web = [...inv.web].reverse().slice(0, 30)
  const builtins = Object.entries(inv.builtins).sort((a, b) => b[1] - a[1])
  return (
    <Box flexDirection="column">
      {head('plugins', `${l.plugins} (${inv.plugins.length})`)}
      {inv.plugins.length ? inv.plugins.map(p => row(`inv-p-${p.name}`, `${p.name}${p.version ? ` ${p.version}` : ''}`)) : none('plugins')}
      {head('mcp', l.mcp)}
      {mcp.length ? mcp.map(([k, v]) => row(`inv-m-${k}`, `${k.replace(/^mcp__/, '').replace('__', ' · ')}  ×${v.calls}  ${ago(v.lastAt)}`)) : none('mcp')}
      {head('web', `${l.web} (${inv.web.length})`)}
      {web.length
        ? web.map(w => (
            <Button
              key={`inv-w-${w.at}-${w.kind}`}
              label={`  ${w.kind === 'search' ? '🔍' : '🌐'} ${w.query}  (turn ${w.turn}, ${ago(w.at)})`}
              plain
              dimColor
              onPress={press => $.ui.copy({ text: w.query, surface: press.surface })}
            />
          ))
        : none('web')}
      {head('skills', l.skills)}
      {skills.length ? skills.map(([k, v]) => row(`inv-s-${k}`, `${k}  ×${v.calls}  ${ago(v.lastAt)}`)) : none('skills')}
      {head('agents', l.agents)}
      {agents.length ? agents.map(([k, v]) => row(`inv-a-${k}`, `${k}${v.model ? ` (${v.model})` : ''}  ×${v.calls}  ${ago(v.lastAt)}`)) : none('agents')}
      {head('builtins', l.builtins)}
      {row('inv-b', builtins.map(([k, n]) => `${k} ${n}`).join(', ') || '-')}
    </Box>
  )
}
