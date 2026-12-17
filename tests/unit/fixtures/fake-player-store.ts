// A reactive stand-in for the workbench store, as much of it as the project player uses.
import { computed, reactive } from 'vue'
import { poppedKeyOf, toNetlist } from '../../../lib/circuit/doc'
import type { CircuitDoc } from '../../../lib/circuit/doc'
import type { PlayerStore } from '../../../composables/useProjectPlayer'

export function fakeStore(): PlayerStore {
  const s = reactive({
    doc: { parts: [], wires: [] } as CircuitDoc,
    health: {} as PlayerStore['health'],
    // Cached, like the real store's getter: the player tells a fresh result by the netlist's identity.
    get netlist() { return netlist.value },
    get poppedKey() { return poppedKeyOf(s.health) },
    loadDoc(d: CircuitDoc) { s.doc = structuredClone(d); s.health = {} },
    repair(id: string) { if (s.health[id]) s.health[id] = { overloadedMs: 0, popped: false } },
    unwire(id: string) {
      s.doc.wires = s.doc.wires.filter((w) => !w.from.startsWith(`${id}:`) && !w.to.startsWith(`${id}:`))
      delete s.health[id]
    },
  })
  const netlist = computed(() => toNetlist(s.doc, s.health))
  return s as PlayerStore
}
