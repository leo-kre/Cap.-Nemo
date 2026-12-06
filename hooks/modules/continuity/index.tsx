// continuity (ctx-handoff, rebuilt on the core) plus the fresh-start tip:
// /handoff commands, the away row, the Notes tab, and the event glue.
import { read } from 'claude-code'
import type { RenderElement, RenderInput } from 'claude-code'

import { s } from '../../core/context'
import type { $, RowView } from '../../core/types'
import { awayReady, clearAway, continueHere, handoffDry, handoffNow, onActivity, resend, resumeAway, setAway, status } from './handoff'
import { forgetMemory, loadNotes, notesCommand, resetInjection } from './notes'

export { bloatRow, onBloatPrompt, onBloatSession, onBloatTurn } from './bloat'
export { maybeAutoHandoff } from './handoff'
export { firstPromptContext, onNotesPrompt, procedures } from './notes'
export { languageContext, onLanguageAnswer, onLanguagePrompt, onNudgePrompt, onNudgeToolDone, retryOutput, stopReason } from './nudges'

export async function onContinuitySession($: $): Promise<void> {
  resetInjection()
  await clearAway($)
  await onActivity($)
}

export async function onContinuityActivity($: $): Promise<void> {
  await onActivity($)
}

/** `/handoff [now|dry|resume|continue|resend [id]|away pause|away resume|refresh on|off|distill [on|off]|review|panel]` */
export async function handoffCommand($: $, args: readonly string[]): Promise<string> {
  const [sub = '', a] = args
  if (sub === 'now') return handoffNow($)
  if (sub === 'dry') return handoffDry($)
  if (sub === 'resume') return resumeAway($)
  if (sub === 'continue') return continueHere($)
  if (sub === 'resend') return resend($, a)
  if (sub === 'away') return setAway($, a === 'pause')
  if (sub === 'refresh' && (a === 'on' || a === 'off')) {
    await $.config.set({ key: 'cap-nemo.continuity_keepWarm', value: a === 'on' }).catch(() => undefined)
    return s()('handoff.refreshSet', { state: a })
  }
  if (sub === 'distill' && (a === 'on' || a === 'off')) {
    await $.config.set({ key: 'cap-nemo.continuity_notes', value: a === 'on' }).catch(() => undefined)
    return s()('handoff.notesSet', { state: a })
  }
  if (sub === 'distill') return notesCommand($, [])
  if (sub === 'review') return notesCommand($, ['review'])
  return status($)
}

export async function awayRow($: $): Promise<RowView | null> {
  if (!(await awayReady($))) return null
  const t = s()
  return {
    text: t('handoff.awayReady'),
    buttons: [
      { key: 'away-resume', label: t('handoff.resumeFresh'), onPress: () => resumeAway($) },
      { key: 'away-continue', label: t('handoff.continueHere'), onPress: () => continueHere($) },
    ],
  }
}

export async function notesTab($: $, e: RenderInput<'Pane'>): Promise<RenderElement> {
  const { Box, Text, Button } = $.ui.resolve(e)
  const t = s()
  const n = await loadNotes($)
  void read
  return (
    <Box flexDirection="column">
      <Text bold>{t('notes.memories', { n: n.memories.length })}</Text>
      {n.memories.slice(-20).map(m => (
        <Box key={`m-${m.title}`} flexDirection="row" gap={1}>
          <Text wrap="truncate-end">{`${m.kind.slice(0, 4)} ${m.title}: ${m.text}`}</Text>
          <Button key={`m-del-${m.title}`} label={t('notes.forget')} plain onPress={() => forgetMemory($, m.title)} />
        </Box>
      ))}
      <Text bold>{t('notes.rules', { n: n.rules.length })}</Text>
      {n.rules.map(r => <Text key={`r-${r.name}`} dimColor={r.count < 2} wrap="truncate-end">{`×${r.count} ${r.name}${r.promoted ? ' → rules queue' : ''}`}</Text>)}
      <Text bold>{t('notes.procedures', { n: n.procedures.length })}</Text>
      {n.procedures.map(p => <Text key={`p-${p.name}`} dimColor wrap="truncate-end">{`${p.name}: ${p.steps.join(' → ')}`}</Text>)}
      <Text bold>{t('notes.progress')}</Text>
      <Text dimColor wrap="wrap">{n.progress || '-'}</Text>
      <Box flexDirection="row" gap={2}>
        <Button key="notes-distill" label={t('notes.distillNow')} plain onPress={() => notesCommand($, [])} />
        <Button key="notes-review" label={t('notes.review')} plain onPress={() => notesCommand($, ['review'])} />
      </Box>
    </Box>
  )
}
