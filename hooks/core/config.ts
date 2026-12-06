// Typed access to the one userConfig schema (.claude-plugin/plugin.json).
// The engine fills in the manifest's defaults, so the fallbacks here only
// matter for a field a newer manifest removed or a test that omits it.
import type { PluginOptions } from 'claude-code'

export type Config = {
  str: (key: string, fallback: string) => string
  num: (key: string, fallback: number) => number
  bool: (key: string, fallback: boolean) => boolean
  /** Every field, for /nemo status and doctor. */
  all: () => PluginOptions
}

export function createConfig(options: PluginOptions): Config {
  return {
    str: (key, fallback) => {
      const v = options[key]
      return typeof v === 'string' ? v : fallback
    },
    num: (key, fallback) => {
      const v = options[key]
      if (typeof v === 'number' && Number.isFinite(v)) return v
      if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
      return fallback
    },
    bool: (key, fallback) => {
      const v = options[key]
      if (typeof v === 'boolean') return v
      if (v === 'on' || v === 'true') return true
      if (v === 'off' || v === 'false') return false
      return fallback
    },
    all: () => options,
  }
}
