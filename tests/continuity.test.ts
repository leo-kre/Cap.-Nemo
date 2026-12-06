// continuity: nudges, notes, handoff threshold, the fresh-start tip (Section 9).
import { describe, expect, mock, test } from 'claude-code/testing'

import { bloatReason } from '../hooks/modules/continuity/bloat'
import { threshold } from '../hooks/modules/continuity/handoff'
import { mergeNotes, notesContext, type Notes } from '../hooks/modules/continuity/notes'
import { doneCheck, failureKey, languageOf, retryNudge } from '../hooks/modules/continuity/nudges'

const LIMITS = { contextPercent: 55, files: 10, lines: 600 }

describe('fresh-start tip', () => {
  test('56 % context plus 11 changed files raise the tip', async () => {
    expect(bloatReason({ contextPercent: 56, files: 11, lines: 0, areas: 1, prompts: 2 }, LIMITS)).toBe('context 56%, 11 files changed')
  })
  test('one signal alone does not, except context at 70 %', async () => {
    expect(bloatReason({ contextPercent: 56, files: 2, lines: 0, areas: 1, prompts: 2 }, LIMITS)).toBeNull()
    expect(bloatReason({ contextPercent: 71, files: 0, lines: 0, areas: 0, prompts: 0 }, LIMITS)).toBe('context 71%')
  })
  test('the tip is a row, never a refusal: tool calls go on while it shows', async ($, on) => {
    mock.store(on)
    on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000, tokens: 750, percent: 75 }, rateLimits: [] } }))
    on('session.turns', () => ({ value: 1 }))
    on('session.id', () => ({ value: 's1' }))
    on('session.cwd', () => ({ value: '/repo' }))
    on('session.root', () => ({ value: '/repo' }))
    on('session.repo', () => ({ value: null }))
    on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
    on('fs.exists', () => ({ value: false }))
    on('fs.list', () => ({ value: [] }))
    on('fs.write', () => ({ value: undefined }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.toast', () => ({ value: undefined }))
    on('clock.after', () => ({ value: { cancel: () => undefined } as never }))
    on('turn.complete', () => ({ text: '' }))
    on('tool.call', () => ({ result: {} as never }))
    await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)
    const BAND = { plugin: 'cap-nemo', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 160, scroll: { offset: 0, bodyRows: 20 }, view: {} } } as const
    const ui = await $.ui.mount(BAND)
    expect((await ui.find({ type: 'Text', text: /getting big/ }))?.text).toContain('context 75%')
    await ui.unmount()
    expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as never)).deny).toBeUndefined()
  })
})

describe('nudges', () => {
  test('the same failure twice gets a nudge; temporary errors wait', async () => {
    expect(retryNudge('Edit', 'old_string not found', 1)).toBeUndefined()
    expect(retryNudge('Edit', 'old_string not found', 2)).toContain('Grep or Read')
    expect(retryNudge('Bash', 'ETIMEDOUT', 2)).toContain('temporary')
    expect(failureKey('Read', 'no file /a/b.txt line 3')).toBe(failureKey('Read', 'no file /c/d.txt line 9'))
  })
  test('"done" after unchecked edits re-prompts once', async () => {
    const base = { edited: true, checked: false, asked: false, stopHookActive: false }
    expect(doneCheck('All done, the parser is fixed.', base)).toContain('Verify it now')
    expect(doneCheck('All done.', { ...base, checked: true })).toBeUndefined()
    expect(doneCheck('All done.', { ...base, stopHookActive: true })).toBeUndefined()
    expect(doneCheck('I looked at the file.', base)).toBeUndefined()
  })
  test('language of a reply, code ignored', async () => {
    expect(languageOf('Ich habe die Datei geändert und die Tests sind grün, bitte prüfe das.')).toBe('de')
    expect(languageOf('I changed the file and the tests are green, please check it.')).toBe('en')
    expect(languageOf('```\nconst x = 1\n```')).toBeNull()
  })
})

describe('notes and handoff', () => {
  const empty: Notes = { memories: [], rules: [], procedures: [], progress: '', progressAt: 0, lastUuid: '', tombstones: [] }
  test('a rule said three times is handed to the rules queue once', async () => {
    let n = empty
    let repeated: string[] = []
    for (let i = 0; i < 3; i++) ({ notes: n, repeated } = mergeNotes(n, { rules: [{ name: 'Use pnpm, not npm' }] }, 1000 + i))
    expect(n.rules[0]?.count).toBe(3)
    expect(repeated).toEqual(['Use pnpm, not npm'])
    expect(mergeNotes(n, { rules: [{ name: 'use pnpm, not npm' }] }, 2000).repeated).toEqual([])
  })
  test('tombstoned memories are not added back', async () => {
    const n = { ...empty, tombstones: [{ title: 'staging host', at: 1000 }] }
    expect(mergeNotes(n, { memories: [{ title: 'staging host', text: 'x', kind: 'fact' }] }, 2000).notes.memories).toEqual([])
  })
  test('notes context: full or inbox', async () => {
    const n = mergeNotes(empty, { memories: [{ title: 'Tone', text: 'short answers', kind: 'preference' }], progress: 'parser done; next: route' }, 1000).notes
    expect(notesContext(n, 'full', 2000)).toContain('Tone: short answers')
    expect(notesContext(n, 'inbox', 2000)).toContain('1 memories')
  })
  test('threshold follows the smaller window', async () => {
    expect(threshold(1_000_000)).toBe(600000)
    expect(threshold(200_000)).toBe(160000)
  })
})
