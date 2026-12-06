// Derived from data-goblin/claude-code-filetree@ed9ef590ccbe hooks/register.tsx (MIT), modified.
// Modifications: the hooks become functions Cap. Nemo's core calls (the Tree tab of
// the one pane, recorders on the one tool.call pipeline, listeners on the event
// bus); its guards use Cap. Nemo's one guard store (tool.check guard dropped: the
// guards module's gate enforces them); /filetree is /tree; options carry the
// `tree_` prefix of Cap. Nemo's one config schema.
import type { PluginOptions, RenderElement, RenderInput, ToolCallInput, ToolCallResult } from 'claude-code'

import { hidePane, paneInfo, showPane } from '../../core/pane'
import type { $ } from '../../core/types'
import { readConfig, isButtonKey, syncAgeTick } from './buttons'
import { scheduleScan, touched, reveal } from './activity'
import { gitActions, readOnly, readTargets, resolve } from './git'
import { type Job, gitChanged, headOf, type Pending, startGit, finishGit, failAll, bashOutputOf, outcomes, proven, sync, settleBackground } from './gitstate'
import { grepOn } from './grep'
import { loadGuards, noteOutside } from './guard'
import { jumpClose, jumpKey } from './jump'
import { bindKeys } from './keybind'
import { scrollShortcuts } from './keys'
import { watchTree, sinceNow } from './listing'
import { canClearPane, CLEAR_PANE_VERSION, clearPane, readOptions } from './options'
import { renderPane } from './pane'
import { CLEAN } from './peek'
import { scrollPreview, scrollSplit } from './preview'
import { fileRefs, openRef, refHref, refsIn } from './refs'
import { applyStart, followCwd, reset, settleRoot } from './root'
import { picks } from './select'
import { grep, guarding, machine, pics, previewing, settings, tree, ui, vcs, working, zjump } from './state'
import { get, patch, setActivities, activities } from './store'
import { cellPixels, finePointerOk, fontState, ghosttyColors, narrowEmoji, NERD_PROBE } from './term'
import { emptyTree, inside, posix, relative, useDrives } from './tree'
import { cwdOf, exists, has, openPane, shortPath, strings } from './util'
import { considerWork, noteWork, shellPaths, shellWrites } from './work'

const TREE_STATE = { plugin: 'cap-nemo', key: 'tree' } as const
const GIT_POLL_MS = 2000

let gitPoll: { cancel: () => void } | null = null
let startOff = false
// Set once the tree has set itself up for this session; until then it records nothing.
let started = false

/** Pure: Cap. Nemo's `tree_<name>` fields as filetree's option names. */
export function treeOptions(options: PluginOptions): PluginOptions {
  const out: Record<string, string | number | boolean | readonly string[]> = {}
  for (const [k, v] of Object.entries(options)) if (k.startsWith('tree_')) out[k.slice(5)] = v
  return out
}

export function initTree(options: PluginOptions): void {
  const opts = treeOptions(options)
  readOptions(opts)
  startOff = opts.start !== 'on' // closed unless the person set tree_start on
}

export async function onTreeSession($: $): Promise<void> {
  started = true
  settings.noDock = startOff
  guarding.outside = []
  working.workTouches = []
  working.workLast = 0
  guarding.guardsLoaded = null
  void loadGuards($)
  tree.cached ??= { ...emptyTree(''), ...(await $.state.get(TREE_STATE)).value }
  if (settings.transparentAsked) {
    const version = await $.session.version().then(v => v.version, () => '')
    if (canClearPane(version)) clearPane()
    else void $.ui.toast(`Tree: a transparent background needs Claude Code ${CLEAR_PANE_VERSION} or newer`)
  }
  if (settings.palette.unknown.length) void $.ui.toast(`Tree palette: ignored ${settings.palette.unknown.join(' ')}; use key=#hex with fg, bg, accent, muted, urgent, selection, hover, jump, added, modified, renamed, add or del`)
  const windows = (await $.env.get('OS')) === 'Windows_NT'
  useDrives(windows)
  machine.inTmux = !windows && Boolean(await $.env.get('TMUX'))
  machine.inHerdr = !windows && Boolean(await $.env.get('HERDR_ENV'))
  pics.pictureSession = (await $.session.id()).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'session'
  pics.pictureBase = ((await $.env.get('XDG_RUNTIME_DIR')) || (await $.env.get('TMPDIR')) || '/tmp').replace(/\/+$/, '') || '/'
  machine.home = posix(((await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || '').replace(/[\\/]+$/, ''))
  vcs.activityId = Math.max(vcs.activityId, ...(await activities($)).map(a => a.id))
  void (async () => {
    const ready = (async () => {
      machine.pointer = await finePointerOk($)
      const termProgram = await $.env.get('TERM_PROGRAM')
      machine.kittyTerm = !windows && !machine.inTmux && !machine.inHerdr && (termProgram === 'ghostty' || Boolean(await $.env.get('KITTY_WINDOW_ID')) || /kitty|ghostty/.test((await $.env.get('TERM')) ?? ''))
      if (settings.treemapSetting === 'image' || (settings.treemapSetting === 'auto' && machine.kittyTerm)) {
        machine.cellPx = await cellPixels($)
        if (termProgram === 'ghostty') machine.termColors = await ghosttyColors($)
      }
      try {
        const remote = Boolean((await $.env.get('SSH_CONNECTION')) || (await $.env.get('SSH_TTY')))
        machine.noNerd = !remote && (windows || (await fontState($, NERD_PROBE)) !== 'ok')
      } catch {
        machine.noNerd = true
      }
      await readConfig($).catch(() => undefined)
    })()
    const t = await get($)
    if (t.flashOn) await patch($, () => ({ flash: [], flashDim: [], flashOn: false, flashTones: {} }))
    if (t.preview) await patch($, () => ({ preview: '', previewTop: 0 }))
    await setActivities($, cur => cur.map(a => (a.state === 'running' ? { ...a, state: 'failed', label: `${a.kind} interrupted` } : a)))
    const cwd = await cwdOf($)
    const shown = !t.root || t.nodes.length === 0 || (tree.follow && t.root !== cwd) ? reset($, cwd, false, ready) : ready.then(() => (settings.noDock ? undefined : openPane($, t.root)))
    await ready
    syncAgeTick($)
    gitPoll?.cancel()
    vcs.gitStamp = null
    gitPoll = $.clock.every(GIT_POLL_MS, () => void followCwd($).then(moved => (moved ? undefined : gitChanged($))).then(() => watchTree($)))
    await shown
  })()
}

export async function onTreeConfig($: $, key: string): Promise<void> {
  if (key === 'theme' || isButtonKey(key)) await readConfig($).catch(() => undefined)
}

export async function treeCommand($: $, args: readonly string[], presentation: { isFullscreen: boolean; columns: number }): Promise<string> {
  const given = args.join(' ').trim()
  if (given === 'keys') return bindKeys($, machine.home)
  const terminal = await $.session.surfaces().then(x => x.includes('terminal'), () => true)
  if (terminal && !presentation.isFullscreen) return 'The tree docks beside the chat, which needs the fullscreen layout. Run /tui fullscreen, then /tree.'
  if (terminal && presentation.columns < 110) return 'The tree docks beside the chat, which needs a terminal at least 110 columns wide. Widen it, then run /tree.'
  // /tree with no path while the Tree shows closes it, as every tab command does.
  const pane = await paneInfo($, 'tree')
  if (given === '' && pane.isShown && pane.isPlaced) {
    await hidePane($, 'tree')
    return 'File tree closed.'
  }
  settings.noDock = false
  const focus = settings.focusOnOpen || given !== ''
  await showPane($, { tab: 'tree', asked: true, focus, ground: settings.paneGround })
  const arg = given === 'open' ? '' : given
  const cwd = await cwdOf($)
  tree.follow = !arg
  const root = arg ? resolve(cwd, arg, machine.home) : cwd
  await reset($, root, focus)
  return `File tree on ${shortPath(root)}${tree.follow ? ' (moves with the cwd)' : ''}.`
}

// ---- the tool.call recorder (activity shimmer, git activity, follow work) -----------

type CallState = { shell: boolean; command: string; cwd: string; pending: Pending | null; since: Awaited<ReturnType<typeof sinceNow>> | null; quiet: boolean; actions: ReturnType<typeof gitActions> }

export function treeRecorder($: $, e: ToolCallInput): { before: () => Promise<void>; after: (result: ToolCallResult) => Promise<void> } {
  const tool = String(e.tool)
  const st: CallState = { shell: tool === 'Bash' || tool === 'PowerShell', command: '', cwd: '', pending: null, since: null, quiet: true, actions: [] }
  let live = false
  return {
    before: async () => {
      live = started && (await get($)).root !== ''
      if (!live) return
      if (tool !== 'Edit' && tool !== 'Write' && tool !== 'NotebookEdit' && !st.shell) return
      st.command = st.shell && has(e, 'command') && typeof e.command === 'string' ? e.command : ''
      st.cwd = st.shell ? await cwdOf($) : ''
      st.actions = gitActions(st.command)
      st.quiet = !st.actions.length && readOnly(st.command)
      st.since = await sinceNow($, st.shell && !st.quiet)
      const before = st.actions.some(a => a.verb === 'commit') ? await get($) : null
      const head = before?.top ? await headOf($, before.root) : ''
      st.pending = st.actions.length ? { actions: st.actions, ids: await startGit($, st.actions), command: st.command, head } : null
    },
    after: async result => {
      if (!live) return
      if (tool === 'Read') return afterRead($, e, result)
      if (tool === 'Grep' || tool === 'Glob') return afterSearch($, result)
      if (tool !== 'Edit' && tool !== 'Write' && tool !== 'NotebookEdit' && !st.shell) return
      const since = st.since
      if (st.pending && result.deny) {
        const ids = st.pending.ids
        void setActivities($, cur => cur.filter(a => !ids.includes(a.id)))
      }
      if (result.deny || (result.isError && !st.shell)) {
        if (st.pending && !result.deny) await finishGit($, st.pending, failAll(st.pending))
        if (since?.mark) void $.process.run(['rm', '-f', since.mark], { timeoutMs: 3_000 }).catch(() => undefined)
        return
      }
      if (st.shell && since) {
        const out = bashOutputOf(result.isError ? undefined : result.result)
        const reads = settings.showReads ? readTargets(st.command, st.cwd, out.stdout, machine.home) : []
        const job: Job = { actions: [], since, initRepo: st.actions.some(a => a.init), readOnly: st.quiet || result.isReadOnly === true }
        const pending = st.pending
        if (out.backgroundTaskId) vcs.background.set(out.backgroundTaskId, { p: pending, job, reads })
        else
          void (async () => {
            const results = pending ? await outcomes($, pending, !result.isError, out.gitOperation) : []
            if (pending) await finishGit($, pending, results)
            vcs.queuedReads.push(...reads)
            scheduleScan($, { ...job, actions: proven(pending, results) })
          })()
        if (tree.follow && /(^|[;&|\s])(cd|pushd|popd)(\s|$)/.test(st.command)) $.clock.after(400, () => void followCwd($))
        if (!result.isError) void noteWork($, shellPaths(st.command, st.cwd, machine.home), shellWrites(st.command))
      } else {
        const file = 'file_path' in e && typeof e.file_path === 'string' ? e.file_path : 'notebook_path' in e && typeof e.notebook_path === 'string' ? e.notebook_path : ''
        if (file) void touched($, [file], 'orange', settings.showWrites)
        if (file) void noteWork($, [file], true)
        if (file) void noteOutside($, file)
      }
    },
  }
}

async function afterRead($: $, e: ToolCallInput, result: ToolCallResult): Promise<void> {
  if (result.deny || result.isError || e.tool !== 'Read') return
  const file = posix(String((e as unknown as { file_path?: unknown }).file_path ?? ''))
  void noteWork($, [file], false)
  if (settings.showReads) void touched($, [file], 'purple', true)
}

async function afterSearch($: $, result: ToolCallResult): Promise<void> {
  if (result.deny || result.isError) return
  const names = strings(has(result.result, 'filenames') ? result.result.filenames : undefined)
  if (names.length === 0) return
  const cwd = await cwdOf($)
  void noteWork($, names.slice(0, 40).map(f => resolve(cwd, posix(f), machine.home)), false)
  if (settings.showReads) void touched($, names.map(f => resolve(cwd, posix(f), machine.home)), 'purple', true)
}

// ---- turn and session --------------------------------------------------------------

export async function onTreeTurnStart(agentId: string | undefined): Promise<void> {
  if (!agentId) working.mainBusy = true
}

export async function onTreeTurnEnd($: $, agentId: string | undefined): Promise<void> {
  if (agentId || !started) return
  working.mainBusy = false
  void considerWork($)
}

export async function onTreeSessionEnd($: $, reason: string): Promise<void> {
  if (!started) return
  tree.cached = null
  guarding.guards = {}
  guarding.guardsLoaded = null
  tree.watcher?.stop()
  tree.watcher = null
  tree.snapshot?.cancel()
  tree.snapshot = null
  if (pics.sessionDir) {
    const dir = pics.sessionDir
    pics.sessionDir = ''
    pics.pictures.clear()
    await $.process.run(['sh', '-c', CLEAN, 'sh', dir], { timeoutMs: 10_000 }).catch(() => undefined)
  }
  if (reason === 'clear' || reason === 'resume' || reason === 'other') {
    settings.noDock = startOff
    $.clock.after(0, () => void settleRoot($).then(() => applyStart($)))
  }
}

// ---- pane events (routed by core/pane while the Tree tab is active) ------------------

export async function onTreeClose($: $): Promise<void> {
  if (zjump.on) jumpClose($)
  ui.shortcutsShown = settings.shortcutsSetting === 'always'
  ui.shortcutsTop = 0
}

/** ui.focus on the pane: the jump list's keys; otherwise sync the tree after the engine moved focus. */
export async function onTreeFocus($: $, origin: string, element: string | undefined): Promise<boolean> {
  if (zjump.on && origin === 'person' && (element === 'jump-up' || element === 'jump-down')) {
    await jumpKey($, element === 'jump-up' ? 'up' : 'down')
    return true
  }
  void sync($)
  return false
}

/** ui.scroll on the pane; true when the tree handled it. */
export async function onTreeScroll($: $, by: number): Promise<boolean> {
  if (ui.nativeScroll) return false
  const t = await get($)
  const step = Math.sign(by) * Math.max(3, Math.abs(by))
  if (t.preview) {
    await scrollPreview($, step)
    return true
  }
  if (t.split && previewing.overPeek) {
    scrollSplit($, previewing.peekTop + step)
    return true
  }
  if (ui.shortcutsShown && !zjump.on) {
    scrollShortcuts($, step)
    return true
  }
  if (grepOn(t) && grep.rows.length) {
    grep.sel = Math.max(0, Math.min(grep.rows.length - 1, grep.sel + step))
    void $.ui.invalidate('ui.render')
    const row = grep.rows[grep.sel]
    if (row) await patch($, () => ({ selected: row.path }))
    return true
  }
  const to = Math.max(0, Math.min(ui.view.max, (t.scroll ?? ui.view.from) + step))
  if (to !== t.scroll) await patch($, () => ({ scroll: to }))
  return true
}



// ---- prompt context: the shaded rows go to Claude ---------------------------------------

export async function treeContext($: $, text: string): Promise<string | undefined> {
  if (!started) return undefined
  void settleBackground($, text).catch(() => undefined)
  if (!(await followCwd($))) void sync($)
  const t = await get($)
  const picked = picks(t)
  const live = (await Promise.all(picked.ids.map(async p => ((await exists($, p)) ? p : '')))).filter(Boolean)
  const mentions = [...text.matchAll(/@([^\s"'`]+)/g)]
    .map(m => (m[1] ?? '').replace(/[.,;:!?)]+$/, ''))
    .filter(Boolean)
    .map(p => resolve(t.root, p, machine.home))
    .filter(p => inside(t.root, p))
  if (mentions.length) {
    void (async () => {
      const found: string[] = []
      for (const p of mentions) {
        try {
          await $.fs.stat(p)
          found.push(p.replace(/\/$/, ''))
        } catch {
          continue
        }
      }
      if (found.length) await reveal($, found)
    })()
  }
  if (picked.marked && live.length) return `The user has marked these entries in the file tree; "these" or "them" in the prompt likely refers to them:\n${live.join('\n')}`
  if (!picked.marked && live[0]) return `The user has this file selected in the file tree; "this" or "it" in the prompt likely refers to it: ${live[0]}`
  return undefined
}

// ---- drawing ------------------------------------------------------------------------

export async function treeTab($: $, e: RenderInput<'Pane'>): Promise<RenderElement> {
  // Cap. Nemo: the tree is sized for the dock beside the transcript. Inline above the
  // prompt it says how to dock it; the pane stays open, as the other tabs draw inline.
  if (e.surface === 'terminal' && e.props.placement === 'inline') {
    const { Text } = $.ui.resolve(e)
    return (
      <Text dimColor wrap="wrap">
        {e.viewport?.isFullscreen === false
          ? 'The tree docks beside the chat in the fullscreen layout: run /tui fullscreen, then /tree. The other tabs work here.'
          : 'The tree docks beside the chat from 110 columns: widen the terminal. The other tabs work here.'}
      </Text>
    )
  }
  if (!started) {
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>The tree starts with the session. /tree opens it.</Text>
  }
  if (e.surface !== 'terminal' && e.surface !== 'desktop') {
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>The tree draws in the terminal and the desktop app.</Text>
  }
  return renderPane($, e as never)
}

/** File references in Claude's replies become links to the line. */
export async function treeMessageRender($: $, e: RenderInput<'AssistantMessage'>, drawn: RenderElement): Promise<RenderElement> {
  if (e.props.isSummary || (e.surface !== 'terminal' && e.surface !== 'desktop') || !fileRefs(e.props.text).length) return drawn
  const t = await get($)
  if (!t.root) return drawn
  const refs = await refsIn($, e.props.text, t.root, await cwdOf($))
  if (!refs.length) return drawn
  const { Box, Markdown } = $.ui.resolve(e)
  const links = refs.map(r => ({ href: refHref(r), label: `${relative(t.root, r.path)}:${r.line}${r.end > r.line ? `-${r.end}` : ''}` }))
  return (
    <Box flexDirection="column">
      {drawn}
      <Markdown key="tree-refs" dimColor text={`in the file tree: ${links.map(l => `[${l.label.replace(/[[\]]/g, '\\$&')}](${l.href})`).join('  ')}`} pressableLinks={links.map(l => l.href)} onLinkPress={(link, p) => void openRef($, link.href, p.surface)} />
    </Box>
  )
}

/** The text an AssistantMessage is drawn with in the terminal (narrow emoji). */
export function treeMessageText(surface: string, text: string): string | null {
  return surface === 'terminal' ? narrowEmoji(text) : null
}
