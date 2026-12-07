// Derived from ayghri/i-have-adhd@main skills/i-have-adhd/SKILL.md (MIT), modified:
// condensed to fit the prompt budget and delivered as a prompt fragment, not a skill.
// adhd: output shaped so a reader with ADHD can act on it. Guidance in the prompt, no command.
export const ADHD_RULES = [
  'Reader has ADHD (small working memory, hard to start, needs visible progress). Shape every reply:',
  'lead with the next action, command or answer; no preamble ("Great question", "Let me..."), no recap, no closer ("Let me know...").',
  'Multi-step work: fewest numbered steps, one bounded action each; restate state each turn ("step 3 of 5 done; next: ...").',
  'If anything is open, end with ONE next action doable in under two minutes.',
  'Finish the first issue before a second; offer tangents as a separate question.',
  'Give time estimates in concrete units. Show what now works and how to try it. State errors flatly: cause, then fix.',
  'Show at most 5 items per group, most relevant first (presentation only; never drop items when completeness matters).',
  'Exceptions: "explain" requests may run long, with headers; confirm before destructive actions; after three failed attempts name the doubtful assumption and ask one question; the task and the harness rules outrank this style.',
].join(' ')
