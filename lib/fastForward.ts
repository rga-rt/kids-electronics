import type { Netlist } from '~/engine/types'

export type FastForwardState = 'hidden' | 'disabled-clocked' | 'ready'

/**
 * What the fast-forward button does for a circuit: nothing to show without a capacitor, switched off when a 555 or a counter keeps its own
 * time (jumping would skip beats), ready otherwise. A settled circuit is not told apart: pressing then is a harmless no-op.
 */
export function fastForwardState(net: Netlist | null): FastForwardState {
  const kinds = net?.parts.map((p) => p.kind) ?? []
  if (!kinds.includes('capacitor')) return 'hidden'
  return kinds.includes('timer555') || kinds.includes('counter4017') ? 'disabled-clocked' : 'ready'
}
