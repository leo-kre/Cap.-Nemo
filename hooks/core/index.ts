// Installs the core's hooks: the only on(...) calls in Cap. Nemo (DRAFT.md 2.2).
import type { On, PluginOptions } from 'claude-code'

import { BUILT, initModules } from '../wiring'
import { installBand } from './band'
import { installCommands } from './commands'
import { init } from './context'
import { installEvents } from './events'
import { installPane } from './pane'
import { installPipeline } from './pipeline'
import { installPrompt } from './prompt'

export function installCore(on: On, options: PluginOptions): void {
  init(options, BUILT)
  initModules(options)
  installPipeline(on)
  installBand(on)
  installPane(on)
  installPrompt(on)
  installCommands(on)
  installEvents(on)
}
