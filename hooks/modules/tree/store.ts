// Derived from data-goblin/claude-code-filetree@ed9ef590ccbe hooks/store.ts (MIT), modified.
// Modifications: state and pane ids renamed into Cap. Nemo's (plugin 'cap-nemo', pane 'cap-nemo', Tree tab).
import { type EngineInterface, update } from 'claude-code'
import type { FileTree, Activity } from '../../../types'
import { tree } from './state'
import { emptyTree } from './tree'

const TREE = { plugin: 'cap-nemo', key: 'tree' } as const
const ACTIVITY = { plugin: 'cap-nemo', key: 'activity' } as const

export function get(_$: EngineInterface): Promise<FileTree> {
  tree.cached ??= emptyTree('')
  return Promise.resolve(tree.cached)
}

export function put($: EngineInterface, fn: (t: FileTree) => FileTree): Promise<void> {
  tree.cached = fn(tree.cached ?? emptyTree(''))
  tree.snapshot ??= $.clock.after(1_000, () => {
    tree.snapshot = null
    if (tree.cached) void $.state.set(TREE, tree.cached)
  })
  $.ui.invalidate('ui.render')
  return Promise.resolve()
}

export function patch($: EngineInterface, fn: (t: FileTree) => Partial<FileTree>) {
  return put($, t => ({ ...t, ...fn(t) }))
}

export async function activities($: EngineInterface): Promise<Activity[]> {
  return (await $.state.get(ACTIVITY)).value ?? []
}

export async function setActivities($: EngineInterface, fn: (list: Activity[]) => Activity[]): Promise<void> {
  await update($, ACTIVITY, cur => fn(cur ?? []).slice(-6))
}
