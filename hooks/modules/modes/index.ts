// modes: 🎣 default mode and (Phase 3) 🐟 chum mode; G5 defaults.
//
// G5 (docs/VERIFIED.md row 1): a mod cannot set the session's permission mode, so
// the installer writes `model: opusplan` and `permissions.defaultMode: plan`, and
// this module watches what the session actually runs. When the person leaves
// opusplan or plan mode by hand, a calm band row recommends switching back:
// [Back to opusplan] runs /model opusplan; plan mode needs Shift+Tab, which the
// row says. Leaving plan mode by approving a plan (ExitPlanMode) raises nothing.
import { atom, read, update } from 'claude-code'

import { cfg, s } from '../../core/context'
import type { $, CoreEvents, RowView } from '../../core/types'
import { CHUM_LINE, CONTRACT, onPlanApproved } from './plan'

// State this file reads or writes (types/index.d.ts is the contract; the scan needs atoms declared in the file that uses them).
const defaultsAtom = atom(
  { plugin: 'cap-nemo', key: 'defaults' } as const,
  { model: '', permissionMode: '', kept: false, snoozedUntilTurn: 0 },
  { shape: 'defaults-1' },
)
const modeAtom = atom({ plugin: 'cap-nemo', key: 'mode' } as const, 'default' as 'default' | 'chum')
const turnAtom = atom({ plugin: 'cap-nemo', key: 'turn' } as const, 0)

export const DEFAULT_MODEL = 'opusplan'
export const DEFAULT_PERMISSION_MODE = 'plan'

type Defaults = { model: string; permissionMode: string; kept: boolean; snoozedUntilTurn: number }

/** Pure: which defaults are off, or null when the row has nothing to say. */
export function defaultsOff(d: Defaults, turn: number, planApproved: boolean): { offModel: boolean; offPlan: boolean } | null {
  if (d.kept || d.snoozedUntilTurn > turn) return null
  const offModel = d.model !== '' && d.model !== DEFAULT_MODEL
  const offPlan = !planApproved && d.permissionMode !== '' && d.permissionMode !== DEFAULT_PERMISSION_MODE
  return offModel || offPlan ? { offModel, offPlan } : null
}

// Whether a plan was approved this session. A reload forgets it, which at worst
// shows the row again for the person to answer.
let planApproved = false

export async function onSessionStart($: $): Promise<void> {
  planApproved = false
  const rows = await $.config.list().catch(() => [])
  const row = rows.find(r => r.key === 'model')
  const model = typeof row?.value === 'string' ? row.value : ''
  await update($, defaultsAtom, d => ({ ...d, model, kept: false, snoozedUntilTurn: 0 }))
}

export async function onModelSwitch($: $, data: CoreEvents['model.switch']): Promise<void> {
  // opusplan moves between Opus and Sonnet by itself on entering and leaving plan
  // mode (source `auto`, nothing requested): that is still opusplan, not the person's switch.
  if (data.source === 'auto') return
  const model = data.requested ?? data.to
  await update($, defaultsAtom, d => ({ ...d, model }))
}

export async function onPermissionMode($: $, data: CoreEvents['permission.mode']): Promise<void> {
  await update($, defaultsAtom, d => (d.permissionMode === data.mode ? d : { ...d, permissionMode: data.mode }))
}

export async function onToolDone($: $, { e, result }: CoreEvents['tool.done']): Promise<void> {
  if (String(e.tool) !== 'ExitPlanMode' || result.deny !== undefined || result.isError) return
  planApproved = true
  const plan = (e as unknown as { plan?: unknown }).plan
  await onPlanApproved($, typeof plan === 'string' ? plan : '')
}

// ---- chum mode (G1.1) ----------------------------------------------------------

/** `/chum [on|off|status]`: assistant limits off until /chum off; never persists across sessions. */
export async function chumCommand($: $, args: readonly string[]): Promise<string> {
  const t = s()
  const now = await read($, modeAtom)
  const want = args[0] === 'on' ? 'chum' : args[0] === 'off' ? 'default' : args[0] === 'status' ? now : now === 'chum' ? 'default' : 'chum'
  if (want !== now) await update($, modeAtom, () => want)
  return want === 'chum' ? t('chum.on') : t('chum.off')
}

export async function chumRow($: $): Promise<RowView | null> {
  if ((await read($, modeAtom)) !== 'chum') return null
  const t = s()
  return {
    text: t('mode.chum'),
    buttons: [{ key: 'chum-off', label: t('chum.turnOff'), onPress: () => chumCommand($, ['off']) }],
  }
}

export async function contractFragment($: $): Promise<string> {
  return (await read($, modeAtom)) === 'chum' ? CHUM_LINE : CONTRACT
}

/**
 * Back to the defaults: `/model opusplan` and Claude Code's own `/plan` (a mod cannot
 * set the permission mode itself). Claude Code reports the mode only at the next
 * prompt, so what switched is recorded at once and the row closes now.
 */
export async function switchBack($: $, off: { offModel: boolean; offPlan: boolean }): Promise<void> {
  const ran = async (command: string, args?: string) =>
    $.command.run(args === undefined ? { command } : { command, args }).then(() => true, () => false)
  const model = off.offModel ? await ran('model', DEFAULT_MODEL) : true
  const plan = off.offPlan ? await ran('plan') : true
  await update($, defaultsAtom, d => ({
    ...d,
    ...(off.offModel && model ? { model: DEFAULT_MODEL } : {}),
    ...(off.offPlan && plan ? { permissionMode: DEFAULT_PERMISSION_MODE } : {}),
  }))
  if (!plan) $.ui.toast(s()('defaults.shiftTab'))
}

export async function defaultsRow($: $): Promise<RowView | null> {
  const d = await read($, defaultsAtom)
  const turn = await read($, turnAtom)
  const off = defaultsOff(d, turn, planApproved)
  if (!off) return null
  const t = s()
  const what = [off.offPlan ? t('defaults.planMode') : '', off.offModel ? t('defaults.opusplan') : ''].filter(Boolean).join(' / ')
  const respect = cfg().bool('defaults_respectUserChoice', true)
  const remind = Math.max(1, cfg().num('defaults_remindTurns', 5))
  const back = off.offModel && off.offPlan ? t('defaults.backBoth') : off.offModel ? t('defaults.back') : t('defaults.backPlan')
  return {
    text: t('defaults.left', { what }),
    buttons: [
      { key: 'defaults-back', label: back, onPress: () => switchBack($, off) },
      ...(respect ? [{ key: 'defaults-keep', label: t('defaults.keep'), onPress: () => update($, defaultsAtom, x => ({ ...x, kept: true })) }] : []),
      { key: 'defaults-later', label: t('defaults.later'), onPress: () => update($, defaultsAtom, x => ({ ...x, snoozedUntilTurn: turn + remind })) },
    ],
  }
}
