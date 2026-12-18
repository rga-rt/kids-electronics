import { MODELS } from '../engine/parts'
import type { Netlist } from '~/engine/types'

export type FastForwardState = 'hidden' | 'disabled-clocked' | 'ready'

/**
 * What the fast-forward button does for a circuit: nothing to show without a capacitor, switched off when a 555 or a counter keeps its own
 * time (jumping would skip beats), ready otherwise. A settled circuit is not told apart: pressing then is a harmless no-op.
 */
export function fastForwardState(net: Netlist | null): FastForwardState {
  const parts = net?.parts ?? []
  if (!parts.some((p) => p.kind === 'capacitor')) return 'hidden'
  return parts.some((p) => MODELS[p.kind]?.reactive?.discrete) ? 'disabled-clocked' : 'ready'
}
