// bash: readable shell commands (G3). Refuses a hard-to-read command with a
// reason Claude can act on. After `bash_maxDenialsPerIntent` refusals in one
// turn the next flagged command runs (with a toast), so the loop cannot deadlock.
import { atom, read } from 'claude-code'

import { cfg, s } from '../../core/context'
import type { $, Deny } from '../../core/types'
import { attribution } from '../commits'
import { check } from './rules'

const turnAtom = atom({ plugin: 'cap-nemo', key: 'turn' } as const, 0)

// Refusals in the current turn (a reload starts the count over: harmless).
let denials = { turn: -1, count: 0 }

export async function bashGate($: $, command: string, description: string | undefined): Promise<Deny> {
  if (description) $.ui.status(description.slice(0, 60))
  // Refused every time: it is not counted toward the let-through below.
  const attributed = attribution(command)
  if (attributed) return attributed
  const finding = check(command)
  if (finding === null) return undefined
  const turn = await read($, turnAtom)
  if (denials.turn !== turn) denials = { turn, count: 0 }
  const max = Math.max(0, cfg().num('bash_maxDenialsPerIntent', 2))
  if (denials.count >= max) {
    $.ui.toast(s()('bash.allowed', { n: denials.count }))
    return undefined
  }
  denials.count += 1
  return {
    deny:
      `Cap. Nemo: this command is hard to read (${finding.reason}). First state in one sentence what it must do, ` +
      'then use the most readable way: separate simple commands, a dedicated tool (Read, Grep, Glob) or a small named script. No redirect tricks.',
  }
}

export const BASH_RULES =
  'Before any Bash command, know in one sentence what it should do. Prefer Read/Grep/Glob over cat/grep/find. Prefer several simple commands over one clever command: short enough to read at a glance, few pipes, no long inline scripts; no redirect tricks like 2>&1.'
