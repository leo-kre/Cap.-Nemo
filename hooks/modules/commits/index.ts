// commits: atomic commits as guidance in the prompt. No counts, no holds: whether
// a change belongs in one commit is a question of meaning, which Claude judges.
export const COMMIT_RULES =
  'Commits: one concern per commit. When the work moves to an unrelated concern (another feature, layer or fix) while earlier changes are uncommitted, say so and suggest committing those first; when you propose a commit, group the changes by concern.'
