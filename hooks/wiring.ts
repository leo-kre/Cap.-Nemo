// Which module function each extension point calls, in one place.
//
// The engine accepts `$` only where the callee is static, so the core cannot
// keep a registry of module callbacks that take `$`. Each function here runs
// inside a core hook and returns closures over that hook's `$` that call module
// functions by name. Adding a module = importing it here and listing its parts.
import type { PluginOptions, RenderElement, RenderInput, ToolCallInput } from 'claude-code'

import { s } from './core/context'

import { doctor, help, statusText, toggle } from './core/nemo'
import { GATE_ORDER, PRIORITY } from './core/priority'
import type {
  $, AgentPromptEntry, AnswerEntry, ContextEntry, OutputEntry, CoreEvents, EventName, FragmentEntry, GateEntry, ListenerEntry, ModuleId,
  RecorderEntry, RewriteEntry, RowEntry, StopEntry, SubMeta, TabEntry, TabMeta, TopMeta,
} from './core/types'
import { BASH_RULES, bashGate } from './modules/bash'
import { claudemdRow, draftContext, onClaudemdSession, onClaudemdTurn } from './modules/claudemd'
import { guardGate, guardRemind, guardsCommand, guardsRow, guardsTab, noteOutsideWrite, onGuardsSession } from './modules/guards'
import { onRulesPrompt, onRulesSession, repeatedRules, rulesCommand, rulesRow, savedFragment } from './modules/rules'
import {
  awayRow, bloatRow, firstPromptContext, handoffCommand, languageContext, maybeAutoHandoff, notesTab, onBloatPrompt, onBloatSession, onBloatTurn,
  onContinuityActivity, onContinuitySession, onLanguageAnswer, onLanguagePrompt, onNotesPrompt, onNudgePrompt, onNudgeToolDone, retryOutput, stopReason,
} from './modules/continuity'
import {
  initTree, onTreeClose, onTreeConfig, onTreeFocus, onTreeScroll, onTreeSession, onTreeSessionEnd, onTreeTurnEnd, onTreeTurnStart,
  treeCommand, treeContext, treeMessageRender, treeMessageText, treeRecorder, treeTab,
} from './modules/tree'
import { onMessage as onTreeMessage } from './modules/tree/messages'
import { agentBrief, agentsTab, onAgentDone, onAgentStarted, onAgentStep, onPlanFlow, onProgressSession, progressAnswer, progressRow, stepAnswer } from './modules/progress'
import { meterAfter, meterBefore, meterCommand, meterRow, onMeterPrompt, onMeterSession, onMeterSessionEnd, onMeterTurn } from './modules/meter'
import { reviewCommand } from './modules/review'
import { agentRules, mapContext, onThriftPrompt, onThriftSession, thriftCommand, thriftFragment } from './modules/thrift'
import { inventoryCommand, inventoryTab, onInventoryCall, onInventorySession, onPluginRegistered } from './modules/inventory'
import { ADHD_RULES } from './modules/adhd'
import { COMMIT_RULES, stateContext } from './modules/commits'
import { dangerGate } from './modules/danger'
import { changesTab, historyCommand, onHistorySession, recordAfter, recordBefore } from './modules/history'
import { selftest } from './modules/history/selftest'
import { chumCommand, chumRow, contractFragment, defaultsRow, onModelSwitch, onPermissionMode, onSessionStart, onToolDone } from './modules/modes'
import { classifyPrompt } from './modules/modes/plan'

/** Every module, in build order, with the phase that builds it (for /nemo status). */
export const MODULES: readonly { id: ModuleId; phase: string }[] = [
  { id: 'core', phase: '2' },
  { id: 'modes', phase: '2 + 3' },
  { id: 'tree', phase: '2b' },
  { id: 'guards', phase: '2b' },
  { id: 'danger', phase: '2b' },
  { id: 'meter', phase: '2b' },
  { id: 'thrift', phase: '2b + 10' },
  { id: 'review', phase: '2b' },
  { id: 'progress', phase: '2b' },
  { id: 'rules', phase: '2b' },
  { id: 'continuity', phase: '2b + 9' },
  { id: 'bash', phase: '4' },
  { id: 'commits', phase: '5' },
  { id: 'claudemd', phase: '6' },
  { id: 'history', phase: '7' },
  { id: 'inventory', phase: '8' },
  { id: 'adhd', phase: '12' },
]

/** Modules whose code exists (the rest show "not built yet" and stay off). */
export const BUILT: readonly ModuleId[] = ['core', 'modes', 'bash', 'danger', 'commits', 'history', 'claudemd', 'inventory', 'meter', 'thrift', 'review', 'guards', 'rules', 'progress', 'continuity', 'tree', 'adhd']

// ---- static facts -------------------------------------------------------------

export const SUBS: readonly SubMeta[] = [
  { name: 'status', module: 'core', summary: 'every module, on/off, version' },
  { name: 'on', module: 'core', summary: 'on <module>: switch a module on' },
  { name: 'off', module: 'core', summary: 'off <module>: switch a module off' },
  { name: 'doctor', module: 'core', summary: 'run the checks; `doctor trace` shows the last gate decisions' },
  { name: 'help', module: 'core', summary: 'this list' },
  { name: 'selftest', module: 'core', summary: 'end-to-end checks (only in a cap-nemo-selftest-* scratch repo; scripts/selftest.sh)' },
  { name: 'thrift', module: 'thrift', summary: 'thrift [lite|full|ultra|off]: the smallest-change rules level' },
  { name: 'review', module: 'review', summary: 'review [target]: review the current change (bugs, security, load, tests, speed, cuts)' },
  { name: 'audit', module: 'review', summary: 'audit: the same checks for the whole repo, most important first' },
  { name: 'debt', module: 'review', summary: 'debt [word]: collect the shortcut: comments into a ledger' },
  { name: 'gain', module: 'review', summary: 'gain: the upstream benchmark behind the thrift rules' },
  { name: 'meter', module: 'meter', summary: 'meter [on|off|import|board]: the cost row, past sessions, the board page' },
  { name: 'guards', module: 'guards', summary: 'guards [list|add <path>|rm <id>|suggest|on <id>|off <id>|mode <id> deny|remind]' },
  { name: 'rules', module: 'rules', summary: 'rules [queue [--review]|pause|resume|scan [--tool-errors]|dedupe [apply]|skills [...]|targets|skip-all]' },
  { name: 'agents', module: 'progress', summary: 'agents: open or close the Agents tab (subagents, plan progress)', tab: 'agents' },
  { name: 'handoff', module: 'continuity', summary: 'handoff ...: the same as /handoff' },
]

export const TOPS: readonly TopMeta[] = [
  { name: 'tree', module: 'tree', description: 'Show the file tree (Tree tab); args: [path | open | keys]', argumentHint: '[path|open|keys]' },
  { name: 'handoff', module: 'continuity', description: 'Context use, handoff, cache warming, away summary, project notes', argumentHint: '[now|dry|resume|continue|resend|away pause|away resume|refresh on|off|distill [on|off]|review]' },
  { name: 'inventory', module: 'inventory', description: 'Open the Inventory tab: plugins, MCP tools, web searches, skills, agents; with a part, print it', argumentHint: '[plugins|mcp|web|skills|agents|all]', tab: 'inventory' },
  { name: 'history', module: 'history', description: "Open the Changes tab to review and revert Claude's changes; with N or --files, print the list", argumentHint: '[N|--files]', tab: 'changes' },
  { name: 'chum', module: 'modes', description: 'Let Claude code freely (assistant limits off) until /chum off', argumentHint: '[on|off|status]' },
]

export const TAB_META: readonly TabMeta[] = [
  { id: 'tree', module: 'tree', title: 'Tree', keys: ['j', 'k', 'h', 'l', 'o', 's', 'i', 'z', 'c', 'r', 'q', 'a', 'n', 'g', 'm', 'p', 'f', 'b', '[', ']', 'd', 't', 'x', 'w', 'y', 'Y', 'u', 'v', 'V', 'J', 'K', 'e'] },
  { id: 'changes', module: 'history', title: 'Changes', keys: ['r'] },
  { id: 'inventory', module: 'inventory', title: 'Inventory', keys: [] },
  { id: 'agents', module: 'progress', title: 'Agents', keys: [] },
  { id: 'notes', module: 'continuity', title: 'Notes', keys: [] },
  { id: 'guards', module: 'guards', title: 'Guards', keys: [] },
]

// ---- closures per extension point ---------------------------------------------

/** Tools Cap. Nemo serves itself: the answer, or undefined to let the call go on. */
export function answer($: $, e: ToolCallInput): AnswerEntry | undefined {
  const tool = String(e.tool)
  if (tool === 'mcp__cap-nemo__progress') return () => progressAnswer($, e)
  if (tool === 'mcp__cap-nemo__step') return () => stepAnswer($, e)
  return undefined
}

export function gates($: $, e: ToolCallInput, signal: AbortSignal): GateEntry[] {
  const tool = String(e.tool)
  const input = e as unknown as Record<string, unknown>
  // Gates refuse what a call does (a guarded path, an unreadable or destructive command), never how much.
  const list: GateEntry[] = [{ id: 'guards.check', module: 'guards', order: GATE_ORDER.guards, run: () => guardGate($, e, signal) }]
  if (tool === 'Bash') {
    const command = typeof input.command === 'string' ? input.command : ''
    const description = typeof input.description === 'string' ? input.description : undefined
    list.push({ id: 'bash.readable', module: 'bash', order: GATE_ORDER.bash, run: () => bashGate($, command, description) })
    list.push({ id: 'danger.hold', module: 'danger', order: GATE_ORDER.danger, run: () => dangerGate($, command, signal) })
  }
  return list
}

export function rewriters($: $): RewriteEntry[] {
  return [{ id: 'guards.remind', module: 'guards', run: e => guardRemind($, e) }]
}

export function outputs($: $, e: ToolCallInput): OutputEntry[] {
  void $
  return [{ id: 'continuity.retry', module: 'continuity', run: result => retryOutput(e, result) }]
}

export function stops($: $, answer: string, stopHookActive: boolean): StopEntry[] {
  void $
  return [{ id: 'continuity.doneCheck', module: 'continuity', reason: async () => stopReason(answer, stopHookActive) }]
}

export function agentPrompts($: $, subagentType: string): AgentPromptEntry[] {
  return [
    { id: 'thrift.rules', module: 'thrift', text: () => agentRules($, subagentType) },
    { id: 'progress.brief', module: 'progress', text: () => agentBrief($) },
  ]
}

export function recorders($: $, e: ToolCallInput): RecorderEntry[] {
  const tool = String(e.tool)
  const input = e as unknown as Record<string, unknown>
  return [
    { id: 'history.snapshot', module: 'history', before: () => recordBefore($, tool, input), after: () => recordAfter($, input) },
    { id: 'meter.reuse', module: 'meter', before: () => meterBefore($, tool, input), after: result => meterAfter($, tool, input, result) },
    { id: 'tree.activity', module: 'tree', ...treeRecorder($, e) },
  ]
}

export function rows($: $): RowEntry[] {
  return [
    { id: 'chum', module: 'modes', priority: PRIORITY.chum, tone: 'warn', view: () => chumRow($) },
    { id: 'defaults', module: 'modes', priority: PRIORITY.defaults, tone: 'tip', view: () => defaultsRow($) },
    { id: 'claudemd', module: 'claudemd', priority: PRIORITY.claudemd, tone: 'info', view: () => claudemdRow($) },
    { id: 'meter', module: 'meter', priority: PRIORITY.meter, tone: 'info', view: () => meterRow($) },
    { id: 'guards', module: 'guards', priority: PRIORITY.guards, tone: 'tip', view: () => guardsRow($) },
    { id: 'rules', module: 'rules', priority: PRIORITY.rules, tone: 'tip', view: () => rulesRow($) },
    { id: 'progress', module: 'progress', priority: PRIORITY.progress, tone: 'info', view: () => progressRow($) },
    { id: 'away', module: 'continuity', priority: PRIORITY.continuity, tone: 'tip', view: () => awayRow($) },
    { id: 'bloat', module: 'continuity', priority: PRIORITY.bloat, tone: 'tip', view: () => bloatRow($) },
  ]
}

/** A tab's title in the person's language: its pane's title. */
export function tabTitle(id: string): string {
  const t = s()
  switch (id) {
    case 'tree':
      return t('tree.tab')
    case 'changes':
      return t('history.tab')
    case 'inventory':
      return t('inv.tab')
    case 'agents':
      return t('progress.tab')
    case 'notes':
      return t('notes.tab')
    case 'guards':
      return t('guards.tab')
    default:
      return id
  }
}

export function tabs($: $, e: RenderInput<'Pane'>): TabEntry[] {
  const meta = (id: string) => ({ ...TAB_META.find(t => t.id === id)!, title: tabTitle(id) })
  return [
    { ...meta('tree'), render: () => treeTab($, e) },
    { ...meta('changes'), render: () => changesTab($, e) },
    { ...meta('inventory'), render: () => inventoryTab($, e) },
    { ...meta('agents'), render: () => agentsTab($, e) },
    { ...meta('notes'), render: () => notesTab($, e) },
    { ...meta('guards'), render: () => guardsTab($, e) },
  ]
}

export function fragments($: $): FragmentEntry[] {
  return [
    { id: 'modes.contract', module: 'modes', order: 10, text: () => contractFragment($) },
    { id: 'thrift.rules', module: 'thrift', order: 20, text: () => thriftFragment($) },
    { id: 'commits.rules', module: 'commits', order: 25, text: async () => COMMIT_RULES },
    { id: 'bash.rules', module: 'bash', order: 30, text: async () => BASH_RULES },
    { id: 'adhd.rules', module: 'adhd', order: 35, text: async () => ADHD_RULES },
    { id: 'rules.saved', module: 'rules', order: 40, text: () => savedFragment($) },
  ]
}

export function contexts($: $, text: string): ContextEntry[] {
  return [
    { id: 'claudemd.draft', module: 'claudemd', text: () => draftContext($) },
    { id: 'modes.classifier', module: 'modes', text: () => classifyPrompt($, text) },
    { id: 'commits.state', module: 'commits', text: () => stateContext($) },
    { id: 'thrift.map', module: 'thrift', text: () => mapContext($) },
    { id: 'continuity.notes', module: 'continuity', text: () => firstPromptContext($) },
    { id: 'continuity.language', module: 'continuity', text: () => languageContext() },
    { id: 'tree.selection', module: 'tree', text: () => treeContext($, text) },
  ]
}

export function listeners<N extends EventName>($: $, name: N, data: CoreEvents[N]): ListenerEntry[] {
  const d = data as CoreEvents[EventName]
  switch (name) {
    case 'session.start':
      return [
        { module: 'modes', run: () => onSessionStart($) },
        { module: 'history', run: () => onHistorySession($) },
        { module: 'claudemd', run: () => onClaudemdSession($) },
        { module: 'inventory', run: () => onInventorySession($) },
        { module: 'meter', run: () => onMeterSession($) },
        { module: 'thrift', run: () => onThriftSession($) },
        { module: 'guards', run: () => onGuardsSession($) },
        { module: 'rules', run: () => onRulesSession($) },
        { module: 'progress', run: () => onProgressSession($) },
        { module: 'continuity', run: () => onContinuitySession($) },
        { module: 'continuity', run: () => onBloatSession($) },
        { module: 'tree', run: () => onTreeSession($) },
      ]
    case 'model.switch':
      return [{ module: 'modes', run: () => onModelSwitch($, d as CoreEvents['model.switch']) }]
    case 'permission.mode':
      return [{ module: 'modes', run: () => onPermissionMode($, d as CoreEvents['permission.mode']) }]
    case 'tool.done': {
      const done = d as CoreEvents['tool.done']
      const ok = done.result.deny === undefined && !done.result.isError
      return [
        { module: 'modes', run: () => onToolDone($, done) },
        { module: 'inventory', run: () => onInventoryCall($, done.e) },
        { module: 'guards', run: () => noteOutsideWrite($, done.e, ok) },
        { module: 'progress', run: () => onPlanFlow($, done.e, ok) },
        { module: 'continuity', run: async () => onNudgeToolDone(done.e, done.result) },
      ]
    }
    case 'session.end': {
      const reason = (d as CoreEvents['session.end']).reason
      return [
        { module: 'meter', run: () => onMeterSessionEnd($, reason) },
        { module: 'tree', run: () => onTreeSessionEnd($, reason) },
      ]
    }
    case 'agent.started':
      return [{ module: 'progress', run: () => onAgentStarted($, d as CoreEvents['agent.started']) }]
    case 'agent.step':
      return [{ module: 'progress', run: () => onAgentStep($, d as CoreEvents['agent.step']) }]
    case 'stop':
      return [{ module: 'continuity', run: () => maybeAutoHandoff($) }]
    case 'compact':
      return []
    case 'prompt': {
      const text = (d as CoreEvents['prompt']).text
      return [
        { module: 'meter', run: () => onMeterPrompt($, text) },
        { module: 'thrift', run: () => onThriftPrompt($, text) },
        { module: 'rules', run: () => onRulesPrompt($, text) },
        { module: 'continuity', run: () => onNotesPrompt($) },
        { module: 'continuity', run: () => onBloatPrompt($) },
        { module: 'continuity', run: async () => onNudgePrompt() },
        { module: 'continuity', run: async () => onLanguagePrompt(text) },
        { module: 'continuity', run: () => onContinuityActivity($) },
      ]
    }
    case 'plugin': {
      const p = d as CoreEvents['plugin']
      return [{ module: 'inventory', run: () => onPluginRegistered($, p.name, p.version) }]
    }
    case 'turn.complete': {
      const turn = d as CoreEvents['turn.complete']
      if (turn.agentId !== undefined) {
        return [
          { module: 'meter', run: () => onMeterTurn($, turn) },
          { module: 'progress', run: () => onAgentDone($, turn) },
        ]
      }
      return [
        { module: 'meter', run: () => onMeterTurn($, turn) },
        { module: 'claudemd', run: () => onClaudemdTurn($) },
        { module: 'continuity', run: () => onBloatTurn($) },
        { module: 'continuity', run: async () => onLanguageAnswer(turn.answer) },
        { module: 'continuity', run: () => onContinuityActivity($) },
        { module: 'tree', run: () => onTreeTurnEnd($, undefined) },
      ]
    }
    case 'turn.start':
      return [{ module: 'tree', run: () => onTreeTurnStart((d as CoreEvents['turn.start']).agentId) }]
    case 'config':
      return [{ module: 'tree', run: () => onTreeConfig($, (d as CoreEvents['config']).key) }]
    default:
      return []
  }
}

/** The function a command runs, or undefined when none is wired. */
export function command($: $, top: string, name: string, args: readonly string[], presentation: { isFullscreen: boolean; columns: number }): (() => Promise<string>) | undefined {
  if (top === 'tree') return () => treeCommand($, args, presentation)
  if (top === 'nemo') {
    switch (name) {
      case 'status':
        return () => statusText()
      case 'on':
        return () => toggle($, args, true)
      case 'off':
        return () => toggle($, args, false)
      case 'doctor':
        return () => doctor($, args)
      case 'help':
        return () => help()
    }
  }
  if (top === 'chum') return () => chumCommand($, args)
  if (top === 'history') return () => historyCommand($, args)
  if (top === 'inventory') return () => inventoryCommand($, args)
  if (top === 'handoff' || (top === 'nemo' && name === 'handoff')) return () => handoffCommand($, args)
  if (top === 'nemo' && name === 'thrift') return () => thriftCommand($, args)
  if (top === 'nemo' && name === 'guards') return () => guardsCommand($, args, () => repeatedRules($))
  if (top === 'nemo' && name === 'rules') return () => rulesCommand($, args)
  if (top === 'nemo' && name === 'meter') return () => meterCommand($, args)
  if (top === 'nemo' && (name === 'review' || name === 'audit' || name === 'debt' || name === 'gain')) return () => reviewCommand($, name, args)
  if (top === 'nemo' && name === 'selftest') return () => selftest($)
  return undefined
}

/** Module set-up with the userConfig values (register time, and again after a reload). */
export function initModules(options: PluginOptions): void {
  initTree(options)
}

// ---- pane input, routed to the active tab -------------------------------------------

export async function paneClose($: $, tab: string): Promise<void> {
  if (tab === 'tree' || tab === '') await onTreeClose($)
}

export async function paneFocus($: $, tab: string, origin: string, element: string | undefined): Promise<boolean> {
  return tab === 'tree' || tab === '' ? onTreeFocus($, origin, element) : false
}

export async function paneScroll($: $, tab: string, by: number): Promise<boolean> {
  return tab === 'tree' || tab === '' ? onTreeScroll($, by) : false
}

/** A Client module's message (the Tree tab's rows post them). */
export async function paneMessage($: $, e: Parameters<typeof onTreeMessage>[1], next: Parameters<typeof onTreeMessage>[2]): Promise<Awaited<ReturnType<typeof onTreeMessage>>> {
  return onTreeMessage($, e, next)
}

/** Claude's replies: the tree adds links for file references. */
export async function messageRender($: $, e: RenderInput<'AssistantMessage'>, next: (e: RenderInput<'AssistantMessage'>) => Promise<RenderElement>): Promise<RenderElement> {
  const narrow = treeMessageText(e.surface, e.props.text)
  const drawn = await next(narrow !== null && narrow !== e.props.text ? { ...e, props: { ...e.props, text: narrow } } : e)
  return treeMessageRender($, e, drawn)
}
