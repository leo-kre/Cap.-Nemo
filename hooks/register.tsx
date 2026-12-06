// Cap. Nemo hooks module. The core installs every hook; modules are listed in
// hooks/wiring.ts and never call on(...) themselves (DRAFT.md 2.2).
import type { Register } from 'claude-code'

import { installCore } from './core'

export const register: Register = (on, options) => {
  installCore(on, options)
}
