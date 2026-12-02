<script setup lang="ts">
import { useRoute } from '#imports'
import type { CircuitDoc, PlacedPart, TrayItem, Wire } from '~/lib/circuit/doc'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'

const store = useWorkbenchStore()
const route = useRoute()
const empty = route.query.empty === '1'
const tray: TrayItem[] = empty
  ? [{ kind: 'battery', params: { voltage: 3 } }, { kind: 'lamp' }]
  : [{ kind: 'battery', params: { voltage: 9 } }, { kind: 'switch' }, { kind: 'button' }, { kind: 'resistor', params: { ohms: 330 } }, { kind: 'led', params: { color: 'red' } }, { kind: 'lamp' }]
// ?select=<part id> opens that part's card (used for screenshots).
const pop = route.query.demo === 'pop'
const lampDemo = route.query.demo === 'lamp'
// ?fixture=perf50: 50 parts (battery, switch + lamp, 23 resistor+LED branches, 1 spare resistor) for the perf gate.
const perf50 = route.query.fixture === 'perf50'
function perf50Doc(): CircuitDoc {
  const parts: PlacedPart[] = [
    { id: 'bat', kind: 'battery', x: 60, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'sw', kind: 'switch', x: 200, y: 60, rotation: 0, params: { closed: true } },
    { id: 'lamp', kind: 'lamp', x: 400, y: 60, rotation: 0, params: {} },
  ]
  const wires: Wire[] = [
    { id: 'ws1', from: 'bat:a', to: 'sw:a' },
    { id: 'ws2', from: 'sw:b', to: 'lamp:a' },
    { id: 'ws3', from: 'lamp:b', to: 'bat:b' },
  ]
  for (let i = 0; i < 23; i++) {
    const x = 160 + (i % 8) * 110
    const y = 200 + Math.floor(i / 8) * 150
    parts.push({ id: `r${i}`, kind: 'resistor', x, y, rotation: 0, params: { ohms: 680 } })
    parts.push({ id: `l${i}`, kind: 'led', x, y: y + 70, rotation: 0, params: { color: 'red' } })
    wires.push({ id: `wa${i}`, from: 'bat:a', to: `r${i}:a` }, { id: `wb${i}`, from: `r${i}:b`, to: `l${i}:a` }, { id: `wc${i}`, from: `l${i}:b`, to: 'bat:b' })
  }
  parts.push({ id: 'rx', kind: 'resistor', x: 60, y: 480, rotation: 0, params: { ohms: 1000 } })
  wires.push({ id: 'wx1', from: 'bat:a', to: 'rx:a' }, { id: 'wx2', from: 'rx:b', to: 'bat:b' })
  return { parts, wires }
}
// ?demo=pop: 9 V straight into a red LED with no resistor, so the LED overloads and pops.
// ?demo=lamp: a 3 V battery lighting a lamp (to switch the battery's voltage by hand).
store.loadDoc(perf50 ? perf50Doc() : lampDemo ? {
  parts: [
    { id: 'bat', kind: 'battery', x: 260, y: 300, rotation: 0, params: { voltage: 3 } },
    { id: 'lamp', kind: 'lamp', x: 700, y: 300, rotation: 0, params: {} },
  ],
  wires: [{ id: 'w1', from: 'bat:a', to: 'lamp:a' }, { id: 'w2', from: 'lamp:b', to: 'bat:b' }],
} : pop ? {
  parts: [
    { id: 'bat', kind: 'battery', x: 260, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'led', kind: 'led', x: 700, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [{ id: 'w1', from: 'bat:a', to: 'led:a' }, { id: 'w2', from: 'led:b', to: 'bat:b' }],
} : empty ? { parts: [], wires: [] } : {
  parts: [
    { id: 'bat', kind: 'battery', x: 120, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'sw', kind: 'switch', x: 330, y: 130, rotation: 0, params: { closed: true } },
    { id: 'lamp', kind: 'lamp', x: 640, y: 130, rotation: 0, params: {} },
    { id: 'res', kind: 'resistor', x: 500, y: 480, rotation: 180, params: { ohms: 330 } },
    { id: 'led', kind: 'led', x: 860, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [
    { id: 'w1', from: 'bat:a', to: 'sw:a' },
    { id: 'w2', from: 'sw:b', to: 'lamp:a' },
    { id: 'w3', from: 'lamp:b', to: 'led:a' },
    { id: 'w4', from: 'led:b', to: 'res:a' },
    { id: 'w5', from: 'res:b', to: 'bat:b' },
  ],
})
if (typeof route.query.select === 'string') store.selectedId = route.query.select
</script>

<template>
  <div class="fixed inset-0"><Workbench :tray="tray" :show-units="route.query.units === '1'" /></div>
</template>
