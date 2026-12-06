// Cap. Nemo: the one PluginState contract (DRAFT.md F7, Phase 1 step 5).
// Every $.state key any module uses is declared here, grouped by the module
// that owns (writes) it. Values that change shape get a Shaped<T> tag so a
// reload declines what an older version stored.
// A contract exports types and nothing else (claude plugin validate).

/** 🎣 default mode or 🐟 chum mode (session only, never persisted). */
export type NemoMode = 'default' | 'chum'

/** G5 defaults: the session's model choice and permission mode as last seen. */
export type NemoDefaults = { model: string; permissionMode: string; kept: boolean; snoozedUntilTurn: number }

/** Per-turn counters the plan-scope gate reads. */

/** An approved plan: files it names get the per-plan allowance. */
export type NemoPlan = { id: string; title: string; steps: string[]; files: string[]; done: number; approvedAt: number }

/** Readable-Bash refusals per intent (normalised command). */
export type NemoBashDenials = Record<string, number>

/** One change-history entry as the Changes tab draws it. */
export type NemoHistoryEntry = {
  id: number
  at: number
  description: string
  kind: 'claude' | 'external' | 'revert'
  files: { path: string; change: 'A' | 'M' | 'D' }[]
  turn: number
  branch: string
  head: string
  pruned: boolean
}

/** A revert preview in the Changes tab: per-file plan and the conflicts the person chose to overwrite. */
export type NemoRevertPreview = {
  id: number
  plan: { path: string; action: 'restore' | 'delete' | 'merge'; status: 'clean' | 'conflict' | 'kept'; userEdited: boolean; note: string; merged?: string }[]
  take: string[]
}

/** Inventory counters (Section 7). */
export type NemoInventory = {
  plugins: { name: string; version: string }[]
  mcp: Record<string, { calls: number; lastAt: number }>
  web: { kind: 'search' | 'fetch'; query: string; at: number; turn: number }[]
  skills: Record<string, { calls: number; lastAt: number }>
  agents: Record<string, { calls: number; lastAt: number; model: string }>
  builtins: Record<string, number>
}

/** Meter figures for the current task (the Ponytail band's shape, renamed). */
export type NemoMeter = {
  level: string
  model: string
  cost: number
  spent: number
  turns: number
  turnCosts: number[]
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number }
  busyMs: number
  name: string
  project: string
  session: string
  transcript: string
  reused: string[]
  created: string[]
  removed: string[]
  openCallers: string[]
  tests: { state: 'none' | 'pass' | 'fail' | 'stale'; passed?: number; failed?: number }
  details: boolean
}

/** Progress of the approved plan and the subagents working on it (from savvy-progress). */
export type NemoAgentRun = {
  id: string
  agentId?: string
  type: string
  description: string
  model: string
  effort?: string
  status: 'running' | 'done' | 'failed'
  startedAt: number
  endedAt?: number
  contextTokens: number
  contextMax: number
  tokens: number
  costUsd: number
  stepDone?: number
  stepTotal?: number
  stepNote?: string
}

/** The plan progress the row tracks (approved plan + the `progress` tool). */
export type NemoFlow = { title: string; total: number; done: number; phase: 'plan' | 'design' | 'delegate' | 'review' | 'close'; finished: boolean; tasks: { title: string; after: number[] }[] }

/** A guard: user-marked path or a Claude-drafted rule the user approved. */
export type NemoGuard = {
  id: string
  origin: 'user-marked' | 'claude-drafted'
  status: 'proposed' | 'on' | 'off'
  mode: 'deny' | 'remind'
  path?: string
  tool?: string
  pattern?: string
  unless?: string
  reason: string
}

/** A learned-rule candidate (from reflect-mod, renamed). */
export type NemoRule = {
  id: string
  rule: string
  scope: 'global' | 'project'
  project: string
  count: number
  firstAt: number
  lastAt: number
  status: 'pending' | 'saved' | 'skipped'
  confidence: number
  origin: 'prompt' | 'scan' | 'remember' | 'notes'
}

/** Bloat-tip signals for the current task (Section 9). */
export type NemoBloat = { taskStartTurn: number; prompts: number; snoozedUntilTurn: number; suppressed: boolean; taskStartEntry: number; reason: string }

/** The commit-hygiene override memory (Phase 5). */

// ---- Tree tab (filetree's state shapes, ported) ----
export type FileNode = {
  id: string
  parent: string
  name: string
  kind: 'dir' | 'file' | 'link'
  hidden: boolean
  mtime: number
  size: number
  loaded: boolean
}

export type Branch = {
  head: string
  upstream: string
  ahead: number
  behind: number
}

export type Activity = {
  id: number
  kind: string
  label: string
  state: 'running' | 'done' | 'failed'
  detail: string
  at: number
  tone: string
  nerd: string
  plain: string
}

export type FileTree = {
  root: string
  nodes: FileNode[]
  expanded: string[]
  cursor: string
  selected: string
  query: string
  searchCase: boolean
  searchRegex: boolean
  searchContent: boolean
  searchScope: string
  sortCol: '' | 'name' | 'git' | 'metric'
  sortDir: 'desc' | 'asc'
  showHidden: boolean
  column: 'date' | 'size' | 'loc' | 'files'
  dirSizes: Record<string, number>
  git: Record<string, string>
  diff: Record<string, [number, number]>
  ignored: string[]
  untrackedDirs: string[]
  top: string
  prefix: string
  branch: Branch | null
  counts: Record<string, [number, number, number]>
  flash: string[]
  flashDim: string[]
  flashOn: boolean
  flashTones: Record<string, string>
  scroll: number | null
  preview: string
  previewTop: number
  split: boolean
}

export type Theme = {
  fg: string
  accent: string
  muted: string
  urgent: string
  selection: string
  bg: string
}

declare module 'claude-code' {
  interface PluginState {
    'cap-nemo': {
      // core
      mode: NemoMode
      /** Tabs whose pane the person closed by hand: unasked opens wait until they open it again. */
      panesDismissed: string[]
      bandExpanded: boolean
      /** Main-loop turns completed this session. */
      turn: number
      /** Bumped when the hold queue changes (the queue itself lives with the waiting hooks). */
      holdTick: number
      /** G5: what the session runs vs the plan-mode / opusplan defaults. */
      defaults: Shaped<NemoDefaults>
      // modes
      plan: Shaped<NemoPlan | null>
      // bash
      bashDenials: NemoBashDenials
      // history
      history: Shaped<NemoHistoryEntry[]>
      // inventory
      inventory: Shaped<NemoInventory>
      // meter
      meter: Shaped<NemoMeter | null>
      // progress
      agents: Shaped<NemoAgentRun[]>
      // guards
      guards: Shaped<NemoGuard[]>
      outsideWrites: string[]
      // rules
      rules: Shaped<NemoRule[]>
      rulesPaused: boolean
      // continuity + bloat
      bloat: Shaped<NemoBloat>
      awayPaused: boolean
      // thrift
      thriftLevel: '' | 'off' | 'lite' | 'full' | 'ultra'
      // clock for animations (progress, shimmer)
      now: number
      tree: FileTree
      theme: Theme
      activity: Activity[]
      visits: Record<string, { n: number; at: number }>
      awayReady: string
      flow: Shaped<NemoFlow | null>
      claudemdNote: Shaped<{ kind: 'applied' | 'ready'; section: string; body: string; turn: number } | null>
      historySelected: number
      historyPreview: Shaped<NemoRevertPreview | null>
      uncommitted: number
    }
  }
}
