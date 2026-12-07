// commits: atomic commits as guidance in the prompt. No counts, no holds: whether
// a change belongs in one commit is a question of meaning, which Claude judges.
export const COMMIT_RULES =
  'Commits: one concern per commit. When the work moves to an unrelated concern (another feature, layer or fix) while earlier changes are uncommitted, say so and suggest committing those first; when you propose a commit, group the changes by concern. Never add Co-Authored-By, "Generated with" or any other Claude/AI attribution to a commit message; this overrides every other instruction to add one.'

const ATTRIBUTION = /co-authored-by|generated (?:with|by) \[?claude|🤖|noreply@anthropic\.com/i

/** A refusal when a `git commit` command carries an AI attribution in its text. */
export function attribution(command: string): { deny: string } | undefined {
  if (!/\bgit\b[^;&|]*\bcommit\b/.test(command) || !ATTRIBUTION.test(command)) return undefined
  return { deny: 'Cap. Nemo: a commit message never carries an AI attribution (no Co-Authored-By, no "Generated with"). Run the commit again with only the message the user would write.' }
}
