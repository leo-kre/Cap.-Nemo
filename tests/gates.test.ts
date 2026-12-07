// Phase 3 (plan first, /chum), Phase 4 (readable Bash), danger (Blast Radius port).
import type { On } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'

import { check } from '../hooks/modules/bash/rules'
import { classify } from '../hooks/modules/danger/classify'
import { addedLines, classifyText, filesInPlan, planCovers } from '../hooks/modules/modes/plan'

const OK = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }

describe('readable Bash', () => {
  const readable = [
    'ls -la src', 'grep -rn "TODO" src', 'git status', 'git diff --stat', 'git log --oneline -5', 'cat README.md',
    'echo hello', 'find src -name "*.py"', 'npm test', 'cd web && npm run build', 'git add src/a.ts', 'git commit -m "fix: x; y | z"',
    'ls | head', 'grep -c foo a.txt | wc -l', 'python3 -m pytest tests', 'rg "a|b|c" src', 'mkdir -p build/out', 'pwd',
    "cat > notes.txt <<'EOF'\nline one\nline two\nEOF",
    // no counted limits: length, pipes and chains are the model's judgement (BASH_RULES)
    `echo ${'a'.repeat(130)}`, 'a && b && c && d', 'a; b; c; d', "cat f | sed 's/a/b/' | awk '{print $1}' | sort | uniq -c",
  ]
  const unreadable: [string, string][] = [
    ["find . -name '*.py' -exec sed -i 's/a/b/g' {} +", 'find-exec'],
    ['echo $(cat <(ls))', 'process-substitution'],
    ['make 2>&1', 'redirect-tricks'],
    ['ls missing 2>/dev/null', 'redirect-tricks'],
    ['cmd &> out.log', 'redirect-tricks'],
    ['grep x <<< "$y"', 'here-string'],
    ['echo `date`', 'backticks'],
    ['echo $(basename $(pwd))', 'nested-substitution'],
    ['eval "$cmd"', 'eval'],
    ['bash -c "ls; pwd"', 'shell-wrap'],
    ["perl -pe 's/a/b/' f", 'perl-e'],
    ['ls\npwd', 'multiline'],
    ["sed -i -e 's/a/b/' -e 's/c/d/' f", 'sed-multi'],
  ]
  for (const cmd of readable) test(`readable: ${cmd.split('\n')[0]}`, async () => expect(check(cmd)).toBeNull())
  for (const [cmd, rule] of unreadable) test(`refused (${rule}): ${cmd.slice(0, 40)}`, async () => expect(check(cmd)?.rule).toBe(rule))

  test('a third flagged command in one turn is allowed', async ($, on) => {
    on('tool.call', () => ({ result: {} as never }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.toast', () => ({ value: undefined }))
    const call = () => $.tool.call({ tool: 'Bash', command: 'make 2>&1' } as never)
    expect((await call()).deny).toContain('hard to read')
    expect((await call()).deny).toContain('hard to read')
    expect((await call()).deny).toBeUndefined()
  })
})

describe('destructive commands', () => {
  const cases: [string, string | null][] = [
    ['rm -rf build', 'rm'], ['rm file.txt', null], ['sudo rm -r /tmp/x', 'rm'], ['git reset --hard', 'git-reset'],
    ['git -C sub clean -fd', 'git-clean'], ['git push --force origin main', 'git-push-force'], ['git push origin +main', 'git-push-force'],
    ['git checkout -- .', 'git-checkout'], ['git restore --staged .', null], ['python manage.py migrate', 'migrate'],
    ['npx prisma migrate deploy', 'migrate'], ['ls migrate', null], ['git status', null],
  ]
  for (const [cmd, kind] of cases) test(`${cmd} → ${kind}`, async () => expect(classify(cmd)?.kind ?? null).toBe(kind))
  test('cd and git -C move where it measures; a subshell cd ends with it', async () => {
    expect(classify('cd web && rm -rf dist')?.dir).toBe('web')
    expect(classify('(cd web && make) && rm -rf dist')?.dir).toBeNull()
    expect(classify('git -C a/b reset --hard')?.dir).toBe('a/b')
  })

  const holdSetup = (on: On, answer: string, surfaces: string[] = ['terminal']) => {
    on('clock.now', () => ({ value: 1 }))
    on('tool.call', (_$, e) => {
      const call = e as unknown as { tool: string; questions?: { question: string }[] }
      if (call.tool !== 'AskUserQuestion') return { result: {} as never }
      const q = call.questions?.[0]?.question ?? ''
      return { result: { questions: call.questions, answers: { [q]: answer } } as never }
    })
    on('session.cwd', () => ({ value: '/repo' }))
    on('session.surfaces', () => ({ value: surfaces as never }))
    on('process.run', (_$, e) => ({ value: { ...OK, stdout: (e as { argv: string[] }).argv[0] === 'bash' ? '2 2048 1\nbuild/a.js\nbuild/b.js\n' : '' } }))
    on('clock.after', () => ({ value: { cancel: () => undefined } as never }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.toast', () => ({ value: undefined }))
  }
  test('rm -rf opens the dialog; Cancel refuses with what it would have done', async ($, on) => {
    holdSetup(on, 'Cancel')
    const result = await $.tool.call({ tool: 'Bash', command: 'rm -rf build' } as never)
    expect(result.deny).toContain('the user pressed Cancel')
    expect(result.deny).toContain('delete 2 files')
  })
  test('Proceed in the dialog runs the command', async ($, on) => {
    holdSetup(on, 'Proceed')
    expect((await $.tool.call({ tool: 'Bash', command: 'rm -rf build' } as never)).deny).toBeUndefined()
  })
  test('with nobody to ask (a -p run) the command is refused at once', async ($, on) => {
    holdSetup(on, 'Proceed', [])
    expect((await $.tool.call({ tool: 'Bash', command: 'rm -rf build' } as never)).deny).toContain('nobody could be asked')
  })
})

describe('plan first', () => {
  test('a whole-system request is large', async () => {
    expect(classifyText('write the fastapi server to take in a list of strings')).toBe('large')
    expect(classifyText('build me a todo app with a backend')).toBe('large')
    expect(classifyText('Incorporate the i-have-adhd skill into this plugin')).toBe('large')
    expect(classifyText('please rework the core system')).toBe('large')
  })
  test('a precise, scoped request is small', async () => {
    expect(classifyText('rename `foo` to `bar` in utils.py')).toBe('small')
    expect(classifyText('fix the off-by-one in parse_rows')).toBe('small')
    expect(classifyText('why does this fail?')).toBe('small')
  })
  test('added lines and plan files', async () => {
    expect(addedLines('a\nb\n', 'a\nb\nc\nd\n')).toBe(2)
    expect(filesInPlan('1. Edit `server/app.py`\n2. Add tests/test_app.py\n3. Update docs/')).toEqual(['server/app.py', 'tests/test_app.py', 'docs/'])
    expect(planCovers(['server/app.py'], '/home/u/repo/server/app.py')).toBe(true)
    expect(planCovers(['server/app.py'], '/home/u/repo/web/app.py')).toBe(false)
  })

  test('no counted scope limit: a long new file is written outside chum mode', async ($, on) => {
    on('tool.call', () => ({ result: {} as never }))
    on('fs.exists', () => ({ value: false }))
    on('ui.status', () => ({ value: undefined }))
    on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: 'not a git repository', isStdoutTruncated: false, isStderrTruncated: false } }))
    on('ui.toast', () => ({ value: undefined }))
    const r = await $.tool.call({ tool: 'Write', file_path: '/repo/server.py', content: 'x = 1\n'.repeat(500) } as never)
    expect(r.deny).toBeUndefined()
  })
})

import { attribution, COMMIT_RULES, stateNote } from '../hooks/modules/commits'

import { ADHD_RULES } from '../hooks/modules/adhd'

describe('adhd output rules', () => {
  test('are guidance in the prompt and small', async () => {
    expect(ADHD_RULES).toContain('next action')
    expect(ADHD_RULES.length / 4).toBeLessThanOrEqual(300)
  })
})

describe('atomic commits', () => {
  test('are guidance in the prompt, by concern, with no counts', async () => {
    expect(COMMIT_RULES).toContain('one concern per commit')
    expect(COMMIT_RULES).not.toMatch(/\d/)
  })
  test('a commit with an AI attribution is refused, other commits pass', async () => {
    expect(attribution('git commit -m "x" -m "Co-Authored-By: Claude <noreply@anthropic.com>"')?.deny).toBeDefined()
    expect(attribution('git -C sub commit -m "Generated with [Claude Code]"')?.deny).toBeDefined()
    expect(attribution('git commit -m "[FIX] x"')).toBeUndefined()
    expect(attribution('git commit -m "types generated by protoc"')).toBeUndefined()
    expect(attribution('grep -rn "co-authored-by" src')).toBeUndefined()
  })
  test('the git state note shows uncommitted and unpushed work, nothing when clean', async () => {
    expect(stateNote([], 0)).toBeUndefined()
    expect(stateNote([], 2)).toContain('2 commit(s) not pushed')
    expect(stateNote(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 0)).toContain('a, b, c, d, e, +2 more')
  })
  test('an edit is never held for the size of the change set', async ($, on) => {
    on('tool.call', () => ({ result: {} as never }))
    on('fs.exists', () => ({ value: true }))
    on('fs.read', () => ({ value: '' }))
    on('ui.toast', () => ({ value: undefined }))
    on('ui.status', () => ({ value: undefined }))
    const dirty = Array.from({ length: 148 }, (_, i) => ` M f${i}.ts`).join('\0') + '\0'
    on('process.run', (_$, e) => {
      const argv = (e as { argv: string[] }).argv.join(' ')
      if (argv.includes('rev-parse')) return { value: { exitCode: 0, stdout: '/x\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      if (argv.includes('status')) return { value: { exitCode: 0, stdout: dirty, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    expect((await $.tool.call({ tool: 'Edit', file_path: '/x/README.md', old_string: 'a', new_string: 'b' } as never)).deny).toBeUndefined()
  })
})

import { isArchitectural } from '../hooks/modules/claudemd'

describe('CLAUDE.md upkeep', () => {
  test('architecture-relevant changes', async () => {
    expect(isArchitectural('server/routes/users.py', 'M')).toBe(true)
    expect(isArchitectural('package.json', 'M')).toBe(true)
    expect(isArchitectural('src/new_module.py', 'A')).toBe(true)
    expect(isArchitectural('src/util.py', 'M')).toBe(false)
    expect(isArchitectural('README.md', 'M')).toBe(false)
  })
})
