// The only AbovePrompt hook (DRAFT.md 2.2, Phase 2 step 2).
// Rows come from modules (hooks/wiring.ts); priorities live in priority.ts.
// Quiet by default: with nothing to say the band draws nothing; info and tip
// rows are plain dim lines; only a warn or danger row gets a coloured frame.
// The highest-priority danger row shows alone; otherwise up to MAX_ROWS rows,
// the rest behind a "+N" button, and each row at most MAX_BUTTONS buttons
// (modules list their buttons most important first).
import { atom, read, update } from 'claude-code'
import type { On, RenderElement } from 'claude-code'

import { rows } from '../wiring'
import { isOn, s } from './context'
import type { RowView, Tone } from './types'
import { TONE_COLOR } from './ui/palette'

// State this file reads or writes (types/index.d.ts is the contract; the scan needs atoms declared in the file that uses them).
const bandExpandedAtom = atom({ plugin: 'cap-nemo', key: 'bandExpanded' } as const, false)
const holdTickAtom = atom({ plugin: 'cap-nemo', key: 'holdTick' } as const, 0)
const modeAtom = atom({ plugin: 'cap-nemo', key: 'mode' } as const, 'default' as 'default' | 'chum')

export const MAX_ROWS = 2
export const MAX_BUTTONS = 3

export type Laid = { id: string; priority: number; tone: Tone; view: RowView }

/** Pure: each row keeps its first MAX_BUTTONS buttons. */
export function capButtons(rows: readonly Laid[]): Laid[] {
  return rows.map(r => (r.view.buttons && r.view.buttons.length > MAX_BUTTONS ? { ...r, view: { ...r.view, buttons: r.view.buttons.slice(0, MAX_BUTTONS) } } : r))
}

/** Pure: every shown button gets a hotkey 1-9 (one it asked for, else the next free digit). */
export function withHotkeys(rows: readonly Laid[]): Laid[] {
  const taken = new Set(rows.flatMap(r => (r.view.buttons ?? []).map(b => b.hotkey).filter(Boolean)))
  let next = 1
  const free = () => {
    while (next <= 9 && taken.has(String(next))) next++
    if (next > 9) return undefined
    taken.add(String(next))
    return String(next++)
  }
  return rows.map(r => ({ ...r, view: { ...r.view, buttons: r.view.buttons?.map(b => (b.hotkey ? b : { ...b, hotkey: free() })) } }))
}

/** Pure layout: which rows show and how many hide behind "+N". */
export function layout(list: readonly Laid[], expanded: boolean): { shown: Laid[]; hidden: number } {
  const sorted = [...list].sort((a, b) => b.priority - a.priority)
  const danger = sorted.find(r => r.tone === 'danger')
  if (danger) return { shown: [danger], hidden: sorted.length - 1 }
  if (expanded || sorted.length <= MAX_ROWS) return { shown: sorted, hidden: 0 }
  return { shown: sorted.slice(0, MAX_ROWS), hidden: sorted.length - MAX_ROWS }
}

export function installBand(on: On): void {
  // The 🎣 marker (🐟 in chum mode) on the hint line under the prompt. Claude Code draws
  // the permission mode label itself and hands hooks only the text after it, so the
  // nearest seat is right after the label: "⏵⏵ auto mode on · 🎣 (shift+tab to cycle)".
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    const mode = await read($, modeAtom)
    return next({ ...e, props: { ...e.props, hint: `${mode === 'chum' ? '🐟' : '🎣'} ${e.props.hint}` } })
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const t = s()
    await read($, holdTickAtom) // subscribe: hold changes redraw the band
    await read($, modeAtom) // subscribe: the chum row follows the mode
    const expanded = await read($, bandExpandedAtom)

    const laid: Laid[] = []
    for (const row of rows($)) {
      if (!isOn(row.module)) continue
      const view = await row.view().catch(() => null)
      if (view) laid.push({ id: row.id, priority: row.priority, tone: row.tone, view })
    }

    const { shown, hidden } = layout(laid, expanded)
    // In a terminal a band button is pressed by its hotkey while the prompt is empty
    // (a click lands only in the fullscreen layout), so every button gets a digit.
    if (shown.length === 0) return next(e)
    const keyed = withHotkeys(capButtons(shown))
    const { Box, Text, Button } = $.ui.resolve(e)
    const loud = (tone: Tone) => tone === 'danger' || tone === 'warn'

    const lines: RenderElement[] = keyed.map((r, i) => (
      <Box key={`row-${r.id}`} flexDirection="column">
        <Box flexDirection="row" gap={2}>
          <Text color={loud(r.tone) ? TONE_COLOR[r.tone] : undefined} dimColor={!loud(r.tone)} bold={loud(r.tone)} wrap="truncate-end">
            {r.view.text}
          </Text>
          {(r.view.buttons ?? []).map(b => (
            <Button key={b.key} label={b.label} hotkey={b.hotkey} plain dimColor={!loud(r.tone)} onPress={b.onPress} />
          ))}
        </Box>
        {(r.view.detail ?? []).map((d, j) => (
          <Text key={`d-${r.id}-${j}`} dimColor wrap="truncate-end">{`  ${d}`}</Text>
        ))}
      </Box>
    ))
    if (hidden > 0 || (expanded && laid.length > MAX_ROWS)) {
      lines.push(
        <Button key="band-more" label={hidden > 0 ? t('band.more', { n: hidden }) : t('band.less')} hotkey="0" plain onPress={() => update($, bandExpandedAtom, x => !x)} />,
      )
    }

    // A frame only when something needs the person: a warn or danger row.
    const top = shown[0]?.tone ?? 'info'
    return loud(top) ? (
      <Box flexDirection="column" borderStyle="round" borderColor={TONE_COLOR[top]} paddingX={1}>
        {lines}
      </Box>
    ) : (
      <Box flexDirection="column">{lines}</Box>
    )
  }).catch(($, e, next) => next(e))
}
