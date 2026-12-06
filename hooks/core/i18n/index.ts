// Two languages (decision 2026-12-06: English and German only).
import { de } from './de'
import { en, type Key } from './en'

export type Lang = 'en' | 'de'
export type Strings = (key: Key, vars?: Record<string, string | number>) => string

export const TABLES: Record<Lang, Record<Key, string>> = { en, de }

export function strings(lang: Lang): Strings {
  const table = TABLES[lang]
  return (key, vars) => {
    const text = table[key] ?? en[key]
    return vars ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : text
  }
}

/** `auto` follows Claude Code's language setting, then the locale; anything not German is English. */
export function pickLang(setting: string, claudeLanguage: unknown, locale: string | undefined): Lang {
  if (setting === 'en' || setting === 'de') return setting
  const hint = typeof claudeLanguage === 'string' && claudeLanguage !== '' ? claudeLanguage : (locale ?? '')
  return /^(de|german|deutsch)/i.test(hint.trim()) ? 'de' : 'en'
}
