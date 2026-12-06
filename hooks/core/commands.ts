// The one command registry (DRAFT.md Section 4, decision 14.7): `/nemo` plus the
// top-level commands chum, tree, history, inventory, handoff. What each command
// runs is in hooks/wiring.ts; names are tested for uniqueness (checkNames).
import type { On } from 'claude-code'

import { command, SUBS, TOPS } from '../wiring'
import { isOn, s } from './context'
import { enabledTabs, resolveTab, togglePane } from './pane'
import { statusText } from './nemo'
import type { $, SubMeta, TopMeta } from './types'

/** Every top-level name Cap. Nemo may register; the command.run matcher lists them literally. */
export const TOP_NAMES = ['nemo', 'chum', 'tree', 'history', 'inventory', 'handoff'] as const

/** Pure: duplicate names, and top-level names the matcher does not list. */
export function checkNames(subs: readonly SubMeta[], tops: readonly TopMeta[]): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const name of subs.map(c => `nemo ${c.name}`).concat(tops.map(c => c.name))) {
    if (seen.has(name)) problems.push(`duplicate: ${name}`)
    seen.add(name)
  }
  for (const top of tops) if (!(TOP_NAMES as readonly string[]).includes(top.name)) problems.push(`not in TOP_NAMES: ${top.name}`)
  return problems
}

/** Splits arguments into words, keeping "quoted parts" together. */
export function splitArgs(args: string): string[] {
  return [...args.matchAll(/"([^"]*)"|(\S+)/g)].map(m => m[1] ?? m[2] ?? '').filter(w => w !== '')
}

export async function registerCommands($: $): Promise<void> {
  await $.command.register({ name: 'nemo', description: 'Cap. Nemo: open the pane, status, settings, help', argumentHint: `[${SUBS.map(c => c.name).join('|')}]` })
  for (const top of TOPS) {
    if (isOn(top.module)) await $.command.register({ name: top.name, description: top.description, argumentHint: top.argumentHint })
  }
}

/**
 * A command that names a pane: open it (docked beside the chat in the fullscreen
 * layout, else inline above the prompt), or close it when it already shows. Where no
 * surface can place the pane (a -p run, no room) the command prints its text instead.
 */
async function openTab($: $, tab: string, presentation: { isFullscreen: boolean }, asText: () => Promise<string>): Promise<string> {
  const t = s()
  const result = await togglePane($, tab).catch((error: unknown) => ({ state: 'waiting' as const, reason: String(error) }))
  if (result.state === 'closed') return t('pane.closed')
  if (result.state === 'placed') return presentation.isFullscreen ? '' : t('pane.inline')
  return `${t('pane.waiting', { reason: result.reason ?? '' })}\n\n${await asText()}`
}

export function installCommands(on: On): void {
  on('command.run', { command: ['nemo', 'chum', 'tree', 'history', 'inventory', 'handoff'] }, async ($, e) => {
    const t = s()
    const words = splitArgs(e.args)
    const sub = e.command === 'nemo' ? words[0] : undefined
    const rest = e.command === 'nemo' ? words.slice(1) : words
    if (e.command === 'nemo' && sub === undefined) return { text: await openTab($, resolveTab('tree', enabledTabs()), e.presentation, () => statusText()) }
    const meta = e.command === 'nemo' ? SUBS.find(c => c.name === sub) : TOPS.find(c => c.name === e.command)
    if (!meta) return { text: t('cmd.unknown', { sub: sub ?? e.command }) }
    if (!isOn(meta.module)) return { text: `${meta.module}: ${t('status.off')}. /nemo on ${meta.module}` }
    const run = command($, e.command, meta.name, rest, e.presentation)
    const asText = async () => (run ? run() : meta.tab !== undefined ? '' : t('cmd.unknown', { sub: meta.name }))
    if (meta.tab !== undefined && rest.length === 0) return { text: await openTab($, meta.tab, e.presentation, asText) }
    return { text: await asText() }
  })
}
