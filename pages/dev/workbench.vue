<script setup lang="ts">
import { useRoute } from '#imports'
import type { TrayItem } from '~/lib/circuit/doc'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'

const store = useWorkbenchStore()
const route = useRoute()
const empty = route.query.empty === '1'
const tray: TrayItem[] = empty
  ? [{ kind: 'battery', params: { voltage: 3 } }, { kind: 'lamp' }]
  : [{ kind: 'battery', params: { voltage: 9 } }, { kind: 'switch' }, { kind: 'button' }, { kind: 'resistor', params: { ohms: 330 } }, { kind: 'led', params: { color: 'red' } }, { kind: 'lamp' }]
// ?select=<part id> opens that part's card (used for screenshots).
store.loadDoc(empty ? { parts: [], wires: [] } : {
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
