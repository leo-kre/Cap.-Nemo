// Shapes of what modules contribute to the core's extension points (DRAFT.md 2.2).
//
// The engine reads every use of `$` from source and accepts it only where the
// callee is static (docs/VERIFIED.md, "Findings"). So modules never hand the core
// callbacks that take `$`. Instead hooks/wiring.ts builds, inside each core hook,
// closures over `$` that call module functions by name; the core runs those.
import type { EngineInterface, RenderElement, ToolCallInput, ToolCallResult, TurnUsage } from 'claude-code'

export type $ = EngineInterface

export type ModuleId =
  | 'core' | 'modes' | 'tree' | 'guards' | 'danger' | 'meter' | 'thrift' | 'review' | 'progress'
  | 'rules' | 'continuity' | 'bash' | 'commits' | 'claudemd' | 'history' | 'inventory' | 'adhd'

export type Deny = { deny: string } | undefined

/** A gate: refuses with `{ deny }` or lets the call pass with undefined. */
export type GateEntry = { id: string; module: ModuleId; order: number; run: () => Promise<Deny> }
/** A rewriter: a changed input (allowed fields only) and/or a note the model reads after the result. */
export type RewriteEntry = { id: string; module: ModuleId; run: (e: ToolCallInput) => Promise<{ input?: ToolCallInput; note?: string } | undefined> }
/** An output transform: a changed result (for example trimmed output), or undefined to keep it. */
export type OutputEntry = { id: string; module: ModuleId; run: (result: ToolCallResult) => Promise<ToolCallResult | undefined> }
/** A tool Cap. Nemo itself serves (registered with $.tool.register): its answer. */
export type AnswerEntry = () => Promise<{ result: unknown }>
/** A Stop check: a reason re-prompts Claude once (classic Stop `block`). */
export type StopEntry = { id: string; module: ModuleId; reason: () => Promise<string | undefined> }
/** Text appended to a subagent's prompt at spawn. */
export type AgentPromptEntry = { id: string; module: ModuleId; text: () => Promise<string | undefined> }
/** A recorder: sees calls that passed every gate; `before` runs before the tool (history snapshots there). */
export type RecorderEntry = {
  id: string
  module: ModuleId
  before?: () => Promise<void>
  after?: (result: ToolCallResult) => Promise<void>
}

export type Tone = 'info' | 'tip' | 'warn' | 'danger'
export type BandButton = { key: string; label: string; hotkey?: string; onPress: () => unknown }
/** What a band row shows: one line, optional detail lines, buttons. */
export type RowView = { text: string; detail?: readonly string[]; buttons?: readonly BandButton[] }
export type RowEntry = { id: string; module: ModuleId; priority: number; tone: Tone; view: () => Promise<RowView | null> }

/** Static facts about a pane tab (for the tab bar and the keymap check). */
export type TabMeta = { id: string; module: ModuleId; title: string; keys: readonly string[] }
export type TabEntry = TabMeta & { render: () => Promise<RenderElement> }

export type FragmentEntry = { id: string; module: ModuleId; order: number; text: () => Promise<string | undefined> }
export type ContextEntry = { id: string; module: ModuleId; text: () => Promise<string | undefined> }

/** Static facts about a command (registration, help, uniqueness test). */
/** `tab`: the pane tab the command opens when given no arguments (a second run closes it). */
export type SubMeta = { name: string; module: ModuleId; summary: string; tab?: string }
export type TopMeta = { name: string; module: ModuleId; description: string; argumentHint?: string; tab?: string }

export type CoreEvents = {
  'session.start': { cwd: string }
  'session.end': { reason: string }
  'turn.complete': { answer: string; durationMs: number; agentId?: string; isAborted: boolean; usage?: TurnUsage; reason: string }
  /** The user's own prompt (not a slash command, not a plugin's). */
  'prompt': { text: string }
  'measure': { contextPercent?: number; costUsd?: number }
  'model.switch': { to: string; requested: string | null; source: string }
  'permission.mode': { mode: string }
  /** A hooks module was admitted (a mod loaded). */
  'plugin': { name: string; version?: string }
  /** A subagent started (after agent.spawn was allowed). */
  'agent.started': { id: string; agentId?: string; type: string; description: string; model: string }
  /** One model request of a subagent: its usage so far. */
  'agent.step': { agentId: string; model: string; effort?: string; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number } }
  /** A turn started (main loop or a subagent's). */
  'turn.start': { agentId?: string }
  /** A /config row changed. */
  'config': { key: string }
  /** The main loop stopped (classic Stop), before the turn ends. */
  'stop': { answer: string }
  /** The conversation was compacted. */
  'compact': Record<string, never>
  /** A tool call that passed every gate, with its result. */
  'tool.done': { e: ToolCallInput; result: ToolCallResult }
}
export type EventName = keyof CoreEvents
export type ListenerEntry = { module: ModuleId; run: () => Promise<void> }
