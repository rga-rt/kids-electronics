<script setup lang="ts">
import { watch } from 'vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { useSimulation } from '~/composables/useSimulation'
import { useMotion } from '~/composables/useMotion'
import { derive } from '~/engine/derive'
import { terminalPosition } from '~/lib/circuit/geometry'
import { partIdOf } from '~/lib/circuit/doc'
import type { TrayItem, PlacedPart } from '~/lib/circuit/doc'
import PartView from './PartView.vue'
import WireView from './WireView.vue'

defineProps<{ tray?: TrayItem[] }>()

const store = useWorkbenchStore()
const sim = useSimulation()
const { reduced } = useMotion()

watch(() => store.netlist, (n) => sim.request(n), { immediate: true })

function visual(p: PlacedPart) {
  const net = store.netlist.parts.find((q) => q.id === p.id)
  const r = sim.result.value
  const res = r && r.ok ? r.parts[p.id] : undefined
  const v = net && res ? derive(net, res) : { lit: 0, overloaded: false, hot: false }
  const state = store.health[p.id]?.popped ? 'popped' : v.hot ? 'hot' : v.overloaded ? 'overloaded' : 'ok'
  return { lit: v.lit, state } as const
}

function wireGeom(wire: { from: string; to: string }) {
  const end = (tid: string) => {
    const p = store.doc.parts.find((q) => q.id === partIdOf(tid))
    if (!p) return null
    const pos = terminalPosition(p, tid.endsWith(':a') ? 'a' : 'b')
    const dx = pos.x - p.x, dy = pos.y - p.y
    const len = Math.hypot(dx, dy) || 1
    return { pos, dir: { x: dx / len, y: dy / len } }
  }
  const a = end(wire.from), b = end(wire.to)
  return a && b ? { from: a.pos, to: b.pos, fromDir: a.dir, toDir: b.dir } : null
}

function wireCurrent(id: string) {
  const r = sim.result.value
  return r && r.ok ? (r.parts[id]?.current ?? 0) : 0
}
</script>

<template>
  <svg class="h-full w-full touch-none select-none" viewBox="0 0 1024 600" preserveAspectRatio="xMidYMid meet" data-workbench>
    <defs>
      <!-- userSpaceOnUse: percentage regions collapse for perfectly straight (zero-height) wires. -->
      <filter id="soft" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1600" height="1000"><feGaussianBlur stdDeviation="14" /></filter>
      <filter id="neon" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1600" height="1000">
        <feGaussianBlur stdDeviation="2.5" result="b" />
        <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <pattern id="bench-dots" width="22" height="22" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="2" fill="#2C2B78" />
      </pattern>
    </defs>
    <rect width="1024" height="600" fill="url(#bench-dots)" />
    <template v-for="w in store.doc.wires" :key="w.id">
      <WireView v-if="wireGeom(w)" :id="w.id" v-bind="wireGeom(w)!" :current="wireCurrent(w.id)" :reduced="reduced" />
    </template>
    <PartView v-for="p in store.doc.parts" :key="p.id" :part="p" v-bind="visual(p)" />
  </svg>
</template>
