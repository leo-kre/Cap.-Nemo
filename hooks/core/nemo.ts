// The core's own /nemo subcommands: status, on, off, doctor, help.
import { MODULES, SUBS, TOPS, TAB_META } from '../wiring'
import { checkNames } from './commands'
import { ALWAYS_ON, disabledList, isBuilt, isOn, s, setDisabled } from './context'
import { git, repoRoot } from './git'
import { currentHold } from './hold'
import { modelCalls } from './model'
import { checkKeymap, paneInfo } from './pane'
import { lastDecisions } from './pipeline'
import { assemble, estimateTokens, PROMPT_BUDGET_TOKENS } from './prompt'
import type { $, ModuleId } from './types'

export const VERSION = '0.9.1'

export async function statusText(): Promise<string> {
  const t = s()
  const width = Math.max(...MODULES.map(m => m.id.length))
  const lines = [t('status.header', { version: VERSION })]
  for (const m of MODULES) {
    const state = !isBuilt(m.id) ? t('status.planned', { phase: m.phase }) : isOn(m.id) ? t('status.on') : t('status.off')
    lines.push(`  ${m.id.padEnd(width)}  ${state}`)
  }
  return lines.join('\n')
}

export async function toggle($: $, args: readonly string[], on: boolean): Promise<string> {
  const t = s()
  const name = args[0] ?? ''
  const ids = MODULES.map(m => m.id).filter(id => !ALWAYS_ON.includes(id))
  if (!ids.includes(name as ModuleId)) return t('cmd.module.unknown', { name, list: ids.join(', ') })
  const next = new Set(disabledList())
  if (on) next.delete(name)
  else next.add(name)
  setDisabled([...next])
  await $.store.set('disabled', [...next])
  return t('cmd.module.switched', { name, state: on ? t('status.on') : t('status.off') })
}

export async function doctor($: $, args: readonly string[]): Promise<string> {
  const t = s()
  if (args[0] === 'trace') {
    const trace = lastDecisions()
    if (trace.length === 0) return 'No tool calls checked yet.'
    return trace.map(x => `${new Date(x.at).toISOString().slice(11, 19)} ${x.tool} · ${x.gate}: ${x.verdict}${x.reason ? ` · ${x.reason}` : ''}`).join('\n')
  }
  const checks: [string, boolean, string][] = []
  const version = await git($, ['--version'])
  checks.push(['git on PATH', version.ok, version.out.trim() || version.err.trim()])
  const root = await repoRoot($)
  const conflicts = checkKeymap(TAB_META)
  checks.push(['pane keymap', conflicts.length === 0, conflicts.map(c => `${c.key}: ${c.tabs.join(' vs ')}`).join(', ') || `${TAB_META.length} tabs`])
  const names = checkNames(SUBS, TOPS)
  checks.push(['command names', names.length === 0, names.join(', ') || `${SUBS.length} subcommands, ${TOPS.length} top-level`])
  const tokens = estimateTokens(await assemble($))
  checks.push(['prompt budget', tokens <= PROMPT_BUDGET_TOKENS, `≈ ${tokens} / ${PROMPT_BUDGET_TOKENS} tokens (estimate)`])
  const held = currentHold()
  checks.push(['hold queue', held === undefined, held ? `held: ${held.title}` : 'empty'])
  const calls = [...modelCalls()].map(([k, n]) => `${k} ${n}`).join(', ')
  const lines = [t('doctor.header')]
  for (const [name, ok, note] of checks) lines.push(`  ${ok ? t('doctor.pass') : t('doctor.fail')}  ${name}: ${note}`)
  lines.push(`  info  git repository: ${root ?? 'none here: commit hygiene and history stay off'}`)
  lines.push(`  info  model calls this session: ${calls || 'none'}`)
  for (const tab of TAB_META) {
    const pane = await paneInfo($, tab.id)
    if (pane.isOpen) lines.push(`  info  pane ${tab.id}: ${pane.isPlaced ? (pane.isShown ? 'shown' : 'behind another pane') : 'open, waiting for room'}`)
  }
  return lines.join('\n')
}

export async function help(): Promise<string> {
  const t = s()
  const subs = SUBS.map(c => `  /nemo ${c.name.padEnd(10)} ${c.summary}`)
  const tops = TOPS.map(c => `  /${c.name.padEnd(15)} ${c.description}`)
  return [t('help.header'), '  /nemo            open the pane', ...subs, ...tops].join('\n')
}
