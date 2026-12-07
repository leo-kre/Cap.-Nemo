// Derived from dietrichgebert/ponytail@ebd8654c2c62 skills/ponytail/SKILL.md (MIT), modified.
// Modifications: the prompt is condensed into Cap. Nemo's one prompt section and
// de-duplicated against the plan contract and the Bash rules; levels are set with
// /nemo thrift; subagents get it through agent.spawn instead of a SubagentStart hook.
//
// thrift: fewer tokens, same function (Section 10). The smallest-complete-change
// rules in the prompt (reading, editing and output habits included, as guidance:
// no counted caps or refusals) and the codebase map on the first prompt.
import { atom, read, update } from 'claude-code'

import { cfg, s } from '../../core/context'
import { repoRoot } from '../../core/git'
import type { $ } from '../../core/types'
import { buildMap } from './map'

const levelAtom = atom({ plugin: 'cap-nemo', key: 'thriftLevel' } as const, '' as '' | 'off' | 'lite' | 'full' | 'ultra')

export type Level = 'off' | 'lite' | 'full' | 'ultra'
export const LEVELS: readonly Level[] = ['off', 'lite', 'full', 'ultra']

const BASE =
  'Smallest complete change: read the task and the code it touches first, and list every place the change must reach (callers, tests, fixtures, config, exports). Take the first option that fully works: skip what nobody asked for (name it in one line); reuse what the codebase has; the standard library or a platform feature; an installed dependency (never add one for a few lines); one readable line; else the minimum code. No unrequested abstractions, options, wrappers or "for later" code; deletion beats addition; keep the codebase\'s structure. Fix a bug at its root once, after grepping every caller. New non-trivial logic (branch, loop, parser, money, security) leaves one small test. Mark a known shortcut `shortcut: <limit>, <when to upgrade>`. Never cut validation at trust boundaries, data-loss handling, security or accessibility. Locate with Grep/Glob, then Read only the range you need; do not re-read a file whose content is still in context; change existing files with Edit, not whole-file Write; prefer narrow commands over long output. End each reply with one line: what you skipped or did not check, and any risk.'

export const THRIFT_TEXT: Record<Exclude<Level, 'off'>, string> = {
  lite: 'Thrift lite: build what was asked; name a smaller option in one line and let the user pick. Locate with Grep/Glob, then Read only the range you need. End each reply with one line: what you skipped or did not check.',
  full: BASE,
  ultra: `${BASE} Ultra: also question the request; push back on any part the need does not justify before building.`,
}

export async function level($: $): Promise<Level> {
  const v = await read($, levelAtom)
  if (v !== '') return v
  const fromConfig = cfg().str('thrift_level', 'ultra') as Level
  return LEVELS.includes(fromConfig) ? fromConfig : 'ultra'
}

export async function thriftFragment($: $): Promise<string | undefined> {
  const l = await level($)
  return l === 'off' ? undefined : THRIFT_TEXT[l]
}

/** `/nemo thrift [lite|full|ultra|off]`: no argument switches on at the default level if off, else reports it. */
export async function thriftCommand($: $, args: readonly string[]): Promise<string> {
  const t = s()
  const want = args[0] as Level | undefined
  const now = await level($)
  if (want && !LEVELS.includes(want)) return t('thrift.usage')
  const next: Level = want ?? (now === 'off' ? ((cfg().str('thrift_level', 'ultra') as Level) === 'off' ? 'ultra' : (cfg().str('thrift_level', 'ultra') as Level)) : now)
  if (next !== now) {
    await update($, levelAtom, () => next)
    $.ui.toast(t('thrift.level', { level: next }))
  }
  return t('thrift.level', { level: next })
}

/** "stop thrift" / "normal mode" in a prompt switches thrift off for the session. */
export async function onThriftPrompt($: $, text: string): Promise<void> {
  if (/^\s*(stop thrift|normal mode)\s*[.!]?\s*$/i.test(text)) await update($, levelAtom, () => 'off')
}

// ---- the codebase map (hidden context on the first prompt) -------------------------

let mapGiven = false
export async function onThriftSession($: $): Promise<void> {
  mapGiven = false
}

export async function mapContext($: $): Promise<string | undefined> {
  if (mapGiven || !cfg().bool('thrift_codeMap', true) || (await level($)) === 'off') return undefined
  mapGiven = true
  const root = (await repoRoot($)) ?? (await $.session.cwd())
  const map = await buildMap($, root, cfg().num('thrift_mapChars', 2000)).catch(() => '')
  return map || undefined
}

/** Subagents get the rules too (thrift_subagents: a regex of agent types; empty = all). */
export async function agentRules($: $, subagentType: string): Promise<string | undefined> {
  const filter = cfg().str('thrift_subagents', '')
  if (filter !== '') {
    try {
      if (!new RegExp(filter, 'i').test(subagentType)) return undefined
    } catch {
      // a bad regex means no filter
    }
  }
  return thriftFragment($)
}

