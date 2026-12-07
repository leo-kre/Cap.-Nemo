// Section 10 (token thrift), the meter's pure parts, review prompts, prompt budget.
import { describe, expect, test } from 'claude-code/testing'

import { estimateTokens, PRECEDENCE, PROMPT_BUDGET_TOKENS } from '../hooks/core/prompt'
import { ADHD_RULES } from '../hooks/modules/adhd'
import { BASH_RULES } from '../hooks/modules/bash'
import { csvRow, percent, snapshot, upsertCsv, webhookRequest } from '../hooks/modules/meter/metrics'
import { EMPTY } from '../hooks/modules/meter'
import { CHUM_LINE, CONTRACT } from '../hooks/modules/modes/plan'
import { COMMIT_RULES } from '../hooks/modules/commits'
import { reviewPrompt } from '../hooks/modules/review'
import { THRIFT_TEXT } from '../hooks/modules/thrift'
import { formatMap, namesIn, pickFiles } from '../hooks/modules/thrift/map'

const OK = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }

describe('prompt budget (≤ 1000 tokens in default mode)', () => {
  for (const level of ['lite', 'full', 'ultra'] as const) {
    test(`default mode, thrift ${level}`, async () => {
      expect(estimateTokens([PRECEDENCE, CONTRACT, THRIFT_TEXT[level], COMMIT_RULES, BASH_RULES, ADHD_RULES].join('\n\n'))).toBeLessThanOrEqual(PROMPT_BUDGET_TOKENS)
    })
  }
  test('chum mode is one line plus thrift and bash', async () => {
    expect(estimateTokens([CHUM_LINE, THRIFT_TEXT.full, BASH_RULES].join('\n\n'))).toBeLessThan(PROMPT_BUDGET_TOKENS)
  })
})

describe('thrift', () => {
  test('reading and writing habits are rules in the prompt, not caps', async () => {
    expect(THRIFT_TEXT.full).toContain('Read only the range you need')
    expect(THRIFT_TEXT.full).toContain('not whole-file Write')
  })
  test('a long Read is not capped, a re-read is not refused, a whole-file Write goes through', async ($, on) => {
    const seen: unknown[] = []
    on('tool.call', (_$, e) => (seen.push(e), { result: {} as never }))
    on('process.run', () => ({ value: { ...OK, stdout: '   3000 /repo/big.py\n' } }))
    on('fs.stat', () => ({ value: { mtimeMs: 1, size: 10, kind: 'file' } as never }))
    on('fs.exists', () => ({ value: true }))
    on('fs.read', () => ({ value: 'x\n'.repeat(300) }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.toast', () => ({ value: undefined }))
    const first = await $.tool.call({ tool: 'Read', file_path: '/repo/big.py' } as never)
    expect((seen[0] as { limit?: number }).limit).toBeUndefined()
    expect(first.context ?? []).toEqual([])
    expect((await $.tool.call({ tool: 'Read', file_path: '/repo/big.py' } as never)).deny).toBeUndefined()
    expect((await $.tool.call({ tool: 'Write', file_path: '/repo/big.py', content: 'y\n'.repeat(300) } as never)).deny).toBeUndefined()
  })
  test('code map: names per folder, shared code first, within budget', async () => {
    expect(namesIn('src/a.ts', 'export function load() {}\nexport const X = 1\n')).toEqual(['load', 'X'])
    expect(pickFiles(['tests/test_a.py', 'app/views.py', 'lib/util.py', 'README.md'])).toEqual(['lib/util.py', 'app/views.py'])
    const map = formatMap([{ path: 'lib/util.py', text: 'def parse_rows():\n  pass\nclass Store:\n  pass\n' }], 2000)
    expect(map).toContain('lib/: parse_rows, Store')
  })
})

describe('meter', () => {
  test('reuse percent, CSV upsert, webhook needs https', async () => {
    expect(percent(3, 1)).toBe(75)
    const row = snapshot({ ...EMPTY, project: 'p', session: 'abcdef12', spent: 1.5, turns: 3 }, 1000)
    const csv = upsertCsv('', row)
    expect(csv.split('\n').filter(Boolean).length).toBe(2)
    expect(upsertCsv(csv, row)).toBe(csv)
    expect(csvRow(row)).toContain('1.5')
    expect('refused' in webhookRequest('http://x.example', '', true, row)).toBe(true)
  })
})

describe('review', () => {
  test('prompts carry the target and use Cap. Nemo command names', async () => {
    const p = reviewPrompt('review', ['src/api'])
    expect(p.endsWith('Target: src/api')).toBe(true)
    expect(p).not.toMatch(/ponytail-review/)
  })
})
