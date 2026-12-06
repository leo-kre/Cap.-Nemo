// danger: holds destructive shell commands (Blast Radius, ported) until the
// person presses Proceed or Cancel. Runs after the readable-Bash gate.
import { ask, refusal } from '../../core/hold'
import { s } from '../../core/context'
import type { $, Deny } from '../../core/types'
import { classify } from './classify'
import { measure, resolveDir } from './measure'

export async function dangerGate($: $, command: string, signal: AbortSignal): Promise<Deny> {
  const risk = classify(command)
  if (risk === null) return undefined
  const sessionCwd = await $.session.cwd()
  const cwd = risk.dir ? await resolveDir($, sessionCwd, risk.dir) : sessionCwd
  const report =
    cwd === null
      ? { summary: `${risk.label} in ${risk.dir}`, lines: [], note: `Couldn't find the folder ${risk.dir}, so I couldn't measure what this would change.` }
      : await measure($, risk, cwd)
  const answer = await ask($, signal, {
    owner: 'danger',
    title: `${s()('danger.title')} · ${risk.label}`,
    summary: report.summary,
    lines: [`$ ${command.replace(/\s+/g, ' ').slice(0, 160)}`, ...report.lines],
    more: report.more,
    note: report.note,
    tone: 'danger',
  })
  if (answer === 'proceed') {
    $.ui.toast(s()('danger.running'))
    return undefined
  }
  return { deny: refusal(answer, report.summary) }
}
