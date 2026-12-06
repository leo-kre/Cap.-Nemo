// guards (one store, two origins) and rules (one queue, several origins).
import { describe, expect, mock, test } from 'claude-code/testing'

import { ruleHits, underGuard, validProposals } from '../hooks/modules/guards'
import { bullets, isCandidate, withRule } from '../hooks/modules/rules'
import { similarity } from '../hooks/modules/rules/check'
import { clusters, toolErrors, userMessages } from '../hooks/modules/rules/scan'

const OK = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }

describe('guards', () => {
  test('a guarded folder covers what is under it, not its neighbours', async () => {
    expect(underGuard('/r/secrets/a.env', '/r/secrets')).toBe(true)
    expect(underGuard('/r/secrets', '/r/secrets/')).toBe(true)
    expect(underGuard('/r/secrets2/a', '/r/secrets')).toBe(false)
  })
  test('rule guards match tool and regex, unless excepts', async () => {
    const g = { tool: 'Bash', pattern: '\\bgit push\\b', unless: '--dry-run' }
    expect(ruleHits(g, 'Bash', 'git push origin main')).toBe(true)
    expect(ruleHits(g, 'Bash', 'git push --dry-run')).toBe(false)
    expect(ruleHits({ tool: 'mcp__gh__*', pattern: 'delete' }, 'mcp__gh__delete_repo', '{"name":"x"} delete')).toBe(true)
  })
  test('drafts are kept only when they catch bad and pass good', async () => {
    const raw = { guards: [
      { rule: 'test before push', tool: 'Bash', match: 'git push', message: 'Run the tests before pushing.', mode: 'remind', bad: 'git push', good: 'git status' },
      { rule: 'broken', tool: 'Bash', match: '(', message: 'x', mode: 'deny' },
      { rule: 'wrong example', tool: 'Bash', match: 'rm', message: 'x', mode: 'deny', bad: 'ls', good: 'cat' },
    ] }
    const out = validProposals(raw, [])
    expect(out.map(g => g.reason)).toEqual(['Run the tests before pushing.'])
    expect(out[0]?.status).toBe('proposed')
  })
  test('a path guarded with /nemo guards add refuses an Edit there', async ($, on) => {
    mock.store(on)
    on('tool.call', () => ({ result: {} as never }))
    on('process.run', () => ({ value: { ...OK, exitCode: 128 } }))
    on('session.cwd', () => ({ value: '/repo' }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.toast', () => ({ value: undefined }))
    on('fs.exists', () => ({ value: true }))
    on('fs.read', () => ({ value: 'a\n' }))
    await $.command.run({ command: 'nemo', args: 'guards add /repo/config/prod.yml' } as never)
    const r = await $.tool.call({ tool: 'Edit', file_path: '/repo/config/prod.yml', old_string: 'a', new_string: 'b' } as never)
    expect(r.deny).toContain('guarded by the user')
    expect((await $.tool.call({ tool: 'Edit', file_path: '/repo/src/a.py', old_string: 'a', new_string: 'b' } as never)).deny).toBeUndefined()
  })
})

describe('rules', () => {
  test('cheap filters', async () => {
    expect(isCandidate('no, use pnpm not npm', 500)).toBe(true)
    expect(isCandidate('ok', 500)).toBe(false)
    expect(isCandidate('/chum', 500)).toBe(false)
    expect(isCandidate('my token: ghp_abcdefghijklmnop1234', 500)).toBe(false)
    expect(isCandidate(`remember: ${'x'.repeat(600)}`, 500)).toBe(true)
  })
  test('a rule is added once; similar ones are not added twice', async () => {
    const body = withRule(null, 'Use pnpm, not npm')
    expect(body).toBe('## Learned rules\n- Use pnpm, not npm')
    expect(withRule(body, 'use pnpm, not npm')).toBeNull()
    expect(bullets(withRule(body, 'Answer in German'))).toEqual(['Use pnpm, not npm', 'Answer in German'])
    expect(similarity('pnpm, not npm', 'npm, not pnpm')).toBeLessThan(0.5)
  })
  test('dedupe clusters near-duplicates', async () => {
    expect(clusters(['Use pnpm not npm', 'Always use pnpm not npm', 'Answer in German'])).toEqual([['Use pnpm not npm', 'Always use pnpm not npm']])
  })
  test('scan reads the person\'s own text messages and repeated tool errors', async () => {
    const lines = [
      JSON.stringify({ type: 'user', cwd: '/p', message: { content: 'no, use pnpm' } }),
      JSON.stringify({ type: 'user', isMeta: true, message: { content: 'meta' } }),
      JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } }),
      JSON.stringify({ type: 'user', message: { content: '/clear' } }),
    ].join('\n')
    expect(userMessages(lines)).toEqual([{ text: 'no, use pnpm', cwd: '/p' }])
    const err = '{"is_error":true,"content":"Error: file /a/b.txt not found at line 12"}'
    expect(toolErrors([err, err.replace('12', '40')].join('\n'))[0]?.count).toBe(2)
  })
})
