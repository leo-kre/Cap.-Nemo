// Derived from data-goblin/claude-code-filetree@ed9ef590ccbe hooks/palette.ts (MIT), modified.
// Modifications: state and pane ids renamed into Cap. Nemo's (plugin 'cap-nemo', pane 'cap-nemo', Tree tab).
import type { Theme } from '../../../types'

export type Palette = {
  theme: Partial<Theme>
  git: Record<string, string>
  add?: string
  del?: string
  hover?: string
  jump?: string
  unknown: string[]
}

export const ADD_COLOR = 'success'
export const DEL_COLOR = 'error'
export const JUMP_COLOR = 'merged'

const THEME_KEYS = ['fg', 'bg', 'accent', 'muted', 'urgent', 'selection'] as const
const isThemeKey = (key: string): key is (typeof THEME_KEYS)[number] => THEME_KEYS.some(k => k === key)
const GIT_KEYS: Record<string, string[]> = { added: ['A', '?'], modified: ['M', 'T'], renamed: ['R', 'C'] }
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export function parsePalette(text: unknown): Palette {
  const out: Palette = { theme: {}, git: {}, unknown: [] }
  if (typeof text !== 'string') return out
  for (const pair of text.split(/[\s,;]+/).filter(Boolean)) {
    const [rawKey, value = ''] = pair.split('=')
    const key = (rawKey ?? '').trim().toLowerCase()
    if (!HEX.test(value.trim())) {
      out.unknown.push(pair)
      continue
    }
    const color = value.trim().toLowerCase().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3')
    if (isThemeKey(key)) out.theme[key] = color
    else if (key in GIT_KEYS) for (const status of GIT_KEYS[key] ?? []) out.git[status] = color
    else if (key === 'add' || key === 'del' || key === 'hover' || key === 'jump') out[key] = color
    else out.unknown.push(pair)
  }
  return out
}
