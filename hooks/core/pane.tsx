// Cap. Nemo's panes and the one place that opens, closes and draws them.
// Each tab is a pane of its own (Tree · Changes · Inventory · Agents · Notes ·
// Guards); Claude Code draws its own tabs between them while several are open.
// No module calls $.ui.open or $.ui.close itself.
//
// How a pane is seated (Claude Code's rules, see $.ui.open):
// - fullscreen layout (/tui fullscreen) from 110 columns: docked beside the
//   transcript, a vertical split;
// - main screen: inline above the prompt;
// - an open the person did not ask for (a timer, an agent starting) is placed
//   only from 144 columns and otherwise waits undrawn.
// So every open says whether the person asked (`asked`). An unasked open never
// reopens a pane the person closed by hand (`panesDismissed`) until they open
// it again. The Tree opens at session start unless `tree_start` is off.
import { atom, read, update } from 'claude-code'
import type { On } from 'claude-code'

import { messageRender, paneClose, paneFocus, paneMessage, paneScroll, TAB_META, tabs, tabTitle } from '../wiring'
import { isOn, s } from './context'
import { currentHold, fitHold, waitingCount } from './hold'
import type { $, TabMeta } from './types'
import { TONE_COLOR } from './ui/palette'

// State this file reads or writes (types/index.d.ts is the contract; the scan needs atoms declared in the file that uses them).
const holdTickAtom = atom({ plugin: 'cap-nemo', key: 'holdTick' } as const, 0)
const panesDismissedAtom = atom({ plugin: 'cap-nemo', key: 'panesDismissed' } as const, [] as string[])

/** The Tree's pane id (the tree module's own PANE). */
export const PANE_ID = 'cap-nemo'

/** Pure: the pane id of a tab: the Tree keeps `cap-nemo`, the rest `cap-nemo-<tab>`. */
export function paneIdOf(tab: string): string {
  return tab === 'tree' ? PANE_ID : `cap-nemo-${tab}`
}

/** Pure: the tab a pane id belongs to, or undefined for an id that is not Cap. Nemo's. */
export function tabOfPane(id: string): string | undefined {
  return TAB_META.find(tab => paneIdOf(tab.id) === id)?.id
}

/** Keys reserved in every pane: the digits (the band's buttons and Claude Code's own use them). */
export const PANE_KEYS: readonly string[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

export type KeyConflict = { key: string; tabs: string[] }

/** Pure: a key a tab claims that is reserved, or that a tab claims twice. */
export function checkKeymap(list: readonly Pick<TabMeta, 'id' | 'keys'>[]): KeyConflict[] {
  const conflicts: KeyConflict[] = []
  for (const tab of list) {
    const seen = new Set<string>()
    for (const key of tab.keys) {
      if (PANE_KEYS.includes(key)) conflicts.push({ key, tabs: [tab.id, 'pane'] })
      else if (seen.has(key)) conflicts.push({ key, tabs: [tab.id, tab.id] })
      seen.add(key)
    }
  }
  return conflicts
}

/** Pure: `tab` when it is on, else the first tab that is on ('' with none). */
export function resolveTab(tab: string, enabled: readonly string[]): string {
  return enabled.includes(tab) ? tab : (enabled[0] ?? '')
}

export function enabledTabs(): string[] {
  return TAB_META.filter(tab => isOn(tab.module)).map(tab => tab.id)
}

// What the surface paints under every pane (the Tree's transparent option).
let ground: { backgroundColor?: 'transparent' } = {}

/** Set at session start, so a tab opened before the Tree gets it too. */
export function setGround(next: typeof ground): void {
  ground = next
}

export type ShowOptions = {
  tab: string
  /** Hand the keyboard to the pane (implies asked). */
  focus?: boolean
  /** The person's command or press is behind this open. */
  asked?: boolean
  /** What the surface paints under the Tree; kept for its later opens. */
  ground?: { backgroundColor?: 'transparent' }
}
export type ShowResult = { isPlaced: boolean; reason?: string }

export type PaneInfo = { isOpen: boolean; isShown: boolean; isPlaced: boolean; isFocused: boolean }

/** The engine's record of a tab's pane (survives a reload, unlike a module variable). */
export async function paneInfo($: $, tab: string): Promise<PaneInfo> {
  const mine = (await $.ui.panes().catch(() => [])).find(p => p.id === paneIdOf(tab))
  return { isOpen: mine !== undefined, isShown: mine?.isShown ?? false, isPlaced: mine?.isPlaced ?? false, isFocused: mine?.isFocused ?? false }
}

/** Opens a tab's pane (or retitles it in place). */
export async function showPane($: $, opts: ShowOptions): Promise<ShowResult> {
  const asked = opts.asked === true || opts.focus === true
  const tab = opts.tab
  if (opts.ground) ground = opts.ground
  const dismissed = await read($, panesDismissedAtom)
  if (!asked && dismissed.includes(tab)) return { isPlaced: false, reason: 'closed by hand; it opens again when asked' }
  if (asked && dismissed.includes(tab)) await update($, panesDismissedAtom, list => list.filter(x => x !== tab))
  const opened = await $.ui.open({
    id: paneIdOf(tab),
    title: tabTitle(tab),
    ...ground,
    ...(opts.focus ? { focus: true as const } : {}),
  })
  return opened.isPlaced ? { isPlaced: true } : { isPlaced: false, reason: opened.reason }
}

export async function hidePane($: $, tab: string): Promise<void> {
  await $.ui.close({ id: paneIdOf(tab) }).catch(() => undefined)
}

/**
 * A command or press that names a tab: closes its pane when that pane is the
 * one shown, else opens it with the keyboard. 'closed', 'placed' or the reason
 * it waits undrawn.
 */
export async function togglePane($: $, tab: string): Promise<{ state: 'closed' | 'placed' | 'waiting'; reason?: string }> {
  const info = await paneInfo($, tab)
  if (info.isShown && info.isPlaced) {
    await hidePane($, tab)
    return { state: 'closed' }
  }
  const opened = await showPane($, { tab, focus: true })
  return opened.isPlaced ? { state: 'placed' } : { state: 'waiting', reason: opened.reason }
}

export function installPane(on: On): void {
  on('ui.close', async ($, e, next) => {
    const tab = tabOfPane(e.id)
    if (tab === undefined) return next(e)
    if (e.origin.kind === 'person') await update($, panesDismissedAtom, list => (list.includes(tab) ? list : [...list, tab]))
    await paneClose($, tab).catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Pane input goes to its tab (the Tree handles focus, scroll and its Client's messages).
  on('ui.focus', { component: 'Pane' }, async ($, e, next) => {
    const tab = e.requestId ? tabOfPane(e.requestId) : undefined
    if (tab === undefined) return next(e)
    const handled = await paneFocus($, tab, e.origin.kind, e.element).catch(() => false)
    return handled ? {} : next(e)
  }).catch(($, e, next) => next(e))

  on('ui.scroll', { component: 'Pane' }, async ($, e, next) => {
    const tab = e.requestId ? tabOfPane(e.requestId) : undefined
    if (tab === undefined) return next(e)
    const handled = await paneScroll($, tab, e.by).catch(() => false)
    return handled ? {} : next(e)
  }).catch(($, e, next) => next(e))

  // A hold's dialog is Claude Code's own AskUserQuestion; the details box draws above it,
  // fitted to the rows the terminal gives a tree there (fitHold), else the engine skips it.
  on('ui.render', { component: 'AskUserQuestion' }, async ($, e, next) => {
    await read($, holdTickAtom)
    const held = currentHold()
    const drawn = await next(e)
    const first = (e.props.questions[0] ?? {}) as { question?: unknown }
    if (!held || first.question !== held.question) return drawn
    const { Box, Text } = $.ui.resolve(e)
    const fit = fitHold(held, waitingCount() > 0 ? s()('hold.queued', { n: waitingCount() }) : undefined, e.surface === 'terminal' ? 12 : 48)
    const color = TONE_COLOR[held.tone]
    return (
      <Box flexDirection="column">
        <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
          {fit.map((row, i) => (
            <Text key={`hold-${i}`} bold={row.kind === 'title' || row.kind === 'summary'} color={row.kind === 'title' || row.kind === 'summary' ? color : undefined} dimColor={row.kind === 'dim'} wrap="truncate-end">
              {row.text}
            </Text>
          ))}
        </Box>
        {drawn}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.message', async ($, e, next) => paneMessage($, e, next)).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => messageRender($, e, next)).catch(($, e, next) => next(e))

  // Every Cap. Nemo pane: the tab its id names draws the body.
  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    const id = tabOfPane(e.requestId)
    if (id === undefined) return next(e)
    const { Text } = $.ui.resolve(e)
    const t = s()
    await read($, holdTickAtom)
    const tab = tabs($, e).find(x => x.id === id)
    if (!tab || !isOn(tab.module)) return <Text dimColor>{`${tabTitle(id)}: ${t('status.off')}`}</Text>
    return tab.render().catch((error: unknown) => <Text color="error" wrap="wrap">{t('pane.tabError', { tab: tab.title, error: String(error).slice(0, 200) })}</Text>)
  })
}
