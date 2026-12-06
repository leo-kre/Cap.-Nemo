// Session-wide values every module reads without `$`: the config, the language
// and which modules are switched on. Set by the core in register() and at
// session.start (both run again after a reload).
import type { PluginOptions } from 'claude-code'

import { createConfig, type Config } from './config'
import { pickLang, strings, type Lang, type Strings } from './i18n'
import type { ModuleId } from './types'

let config: Config = createConfig({})
let lang: Lang = 'en'
let disabled = new Set<string>()
let built = new Set<ModuleId>(['core'])

export const ALWAYS_ON: readonly ModuleId[] = ['core']

export function init(options: PluginOptions, modules: readonly ModuleId[]): void {
  config = createConfig(options)
  built = new Set<ModuleId>(['core', ...modules])
}

export function cfg(): Config {
  return config
}

export function s(): Strings {
  return strings(lang)
}

export function setLanguage(claudeLanguage: unknown, locale: string | undefined): void {
  lang = pickLang(config.str('language', 'auto'), claudeLanguage, locale)
}

export function setDisabled(list: readonly string[]): void {
  disabled = new Set(list)
}

export function disabledList(): string[] {
  return [...disabled]
}

export function isBuilt(module: ModuleId): boolean {
  return built.has(module)
}

/** On when built, its `<module>_enabled` setting is not false, and /nemo off did not switch it off. */
export function isOn(module: ModuleId): boolean {
  if (ALWAYS_ON.includes(module)) return true
  if (!built.has(module) || disabled.has(module)) return false
  return config.bool(`${module}_enabled`, true)
}
