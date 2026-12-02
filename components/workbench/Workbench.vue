<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { useSimulation } from '~/composables/useSimulation'
import { useMotion } from '~/composables/useMotion'
import { derive } from '~/engine/derive'
import { terminalPosition } from '~/lib/circuit/geometry'
import { partIdOf } from '~/lib/circuit/doc'
import { playSound } from '~/lib/sound'
import { useHealthTicker } from '~/composables/useHealthTicker'
import type { TrayItem, PlacedPart } from '~/lib/circuit/doc'
import type { SolveResult } from '~/engine/types'
import { useCanvasView } from '~/composables/useCanvasView'
import { usePointerDrag } from '~/composables/usePointerDrag'
import { useWorkbenchKeys } from '~/composables/useWorkbenchKeys'
import PartView from './PartView.vue'
import WireView from './WireView.vue'
import TerminalView from './TerminalView.vue'
import Tray from './Tray.vue'
import ComponentCard from './ComponentCard.vue'
import SelectionActions from './SelectionActions.vue'

const props = withDefaults(
  defineProps<{ tray?: TrayItem[]; showUnits?: boolean; muted?: boolean; highlight?: number[]; celebrate?: number }>(),
  { tray: () => [], showUnits: false, muted: false, highlight: () => [], celebrate: 0 },
)
const emit = defineEmits<{ 'part-popped': [id: string]; result: [result: SolveResult | null] }>()

const store = useWorkbenchStore()
const sim = useSimulation()
const { reduced } = useMotion()
const svg = ref<SVGSVGElement | null>(null)
const trayBox = ref<HTMLElement | null>(null)
const view = useCanvasView(svg)
const keys = useWorkbenchKeys(store)
useHealthTicker({
  store,
  result: sim.result,
  onPop: (id) => { playSound('pop', props.muted); emit('part-popped', id) },
})

// Wire-connect flash (150 ms) and sounds hang off store actions so touch, mouse and keyboard all get them.
const flash = ref<Set<string>>(new Set())
const timers = new Set<ReturnType<typeof setTimeout>>()
const stopActions = store.$onAction(({ name, args, after }) => {
  if (name === 'connect') {
    after((id) => {
      if (!id) return
      playSound('zap', props.muted)
      const ts = [args[0] as string, args[1] as string]
      flash.value = new Set([...flash.value, ...ts])
      const h = setTimeout(() => {
        timers.delete(h)
        const n = new Set(flash.value)
        for (const t of ts) n.delete(t)
        flash.value = n
      }, 150)
      timers.add(h)
    })
  } else if (name === 'toggleSwitch') playSound('click', props.muted)
})
const drag = usePointerDrag({
  store,
  view,
  svg,
  overTray: (cx, cy) => {
    const r = trayBox.value?.getBoundingClientRect()
    return !!r && r.width > 0 && r.height > 0 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom
  },
})

const selectedPart = computed(() => store.doc.parts.find((p) => p.id === store.selectedId))
// The card docks on the side opposite the selected part (part in the right half -> card on the left);
// the floating buttons sit on the part's inner side so they stay on screen.
const side = computed<'left' | 'right'>(() => {
  const p = selectedPart.value
  return p && p.x * view.zoom.value + view.pan.value.x > view.centre.value.x ? 'left' : 'right'
})
const selectedWire = computed(() => store.doc.wires.find((w) => w.id === store.selectedId))

// Portrait screens get a portrait viewBox; keep whatever doc is loaded in view, above anything docked
// over the canvas's bottom edge (the player's banner).
const dockSlot = ref<HTMLElement | null>(null)
const dockInset = () => {
  const h = dockSlot.value?.offsetHeight ?? 0
  return h > 0 ? (h + 16) / (view.scale.value || 1) : 0
}
const fitDoc = () => view.fitContent(store.doc.parts.map((p) => ({ x: p.x, y: p.y })), 70, dockInset())
async function remeasure() {
  await view.measure()
  fitDoc()
}
let resizeObs: ResizeObserver | null = null
onMounted(() => {
  void remeasure()
  window.addEventListener('resize', remeasure)
  if (typeof ResizeObserver === 'function' && svg.value) {
    resizeObs = new ResizeObserver(() => { void remeasure() })
    resizeObs.observe(svg.value)
    if (dockSlot.value) resizeObs.observe(dockSlot.value)
  }
})
watch(() => store.doc, fitDoc)
function onWindowBlur() { keys.releaseAll() }
onMounted(() => window.addEventListener('blur', onWindowBlur))
onBeforeUnmount(() => {
  window.removeEventListener('resize', remeasure)
  resizeObs?.disconnect()
  window.removeEventListener('blur', onWindowBlur)
  stopActions()
  for (const h of timers) clearTimeout(h)
})

function place(item: TrayItem, x: number, y: number) {
  store.addPart(item.kind, x, y, item.params)
}
// Tap on a tray item: drop it near the middle of the visible canvas, nudged so repeats don't stack.
function pick(item: TrayItem) {
  const n = store.doc.parts.length
  const c = view.centre.value
  place(item, (c.x - view.pan.value.x) / view.zoom.value + (n % 5) * 30, (c.y - view.pan.value.y) / view.zoom.value + (n % 5) * 30)
}
function drop(item: TrayItem, cx: number, cy: number) {
  const c = view.toCanvas(cx, cy)
  place(item, c.x, c.y)
}
function removeSelectedWire() {
  if (selectedWire.value) store.removeWire(selectedWire.value.id)
  store.selectedId = null
}

// Keyed on content: health ticks replace store.health every frame but rarely change the netlist.
watch(() => JSON.stringify(store.netlist), () => sim.request(store.netlist), { immediate: true })
// The player checks goals against the same result the bench shows.
watch(sim.result, (r) => emit('result', r))
// First light: the current races once around the loop and lit parts flash (~1 s; reduced: flash fade only).
const racing = ref(false)
watch(() => props.celebrate, () => {
  racing.value = true
  const h = setTimeout(() => { timers.delete(h); racing.value = false }, 1000)
  timers.add(h)
})
const batteryHot = computed(() => store.doc.parts.some((p) => visual(p).state === 'hot'))
// The solver could not answer even on the main thread: say so kindly, once, for a few seconds.
const confusedToast = ref(false)
watch(sim.confused, (c) => {
  if (!c) return
  confusedToast.value = true
  const h = setTimeout(() => { timers.delete(h); confusedToast.value = false }, 5000)
  timers.add(h)
})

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
  <div class="relative flex h-full w-full flex-col overflow-hidden">
    <svg
      ref="svg"
      class="min-h-0 w-full flex-1 touch-none select-none"
      :viewBox="view.viewBox.value"
      preserveAspectRatio="xMidYMid meet"
      data-workbench
      @pointerdown="drag.onDown"
      @pointermove="drag.onMove"
      @pointerup="drag.onUp"
      @pointercancel="drag.onCancel"
      @wheel.prevent="drag.onWheel"
      @keydown="keys.onKeydown"
      @keyup="keys.onKeyup"
      @focusout="keys.releaseAll"
    >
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
      <g data-canvas-layer :transform="view.transform.value">
        <rect x="-3000" y="-3000" width="7000" height="7000" fill="url(#bench-dots)" />
        <template v-for="w in store.doc.wires" :key="w.id">
          <WireView v-if="wireGeom(w)" :id="w.id" v-bind="wireGeom(w)!" :current="wireCurrent(w.id)" :reduced="reduced" :race="racing" :selected="store.selectedId === w.id" />
        </template>
        <PartView
          v-for="p in store.doc.parts"
          :key="p.id"
          :part="p"
          v-bind="visual(p)"
          :lifted="drag.lifted.value === p.id"
          :settling="drag.settling.value === p.id"
          :selected="store.selectedId === p.id"
          :reduced="reduced"
          :flash="racing"
        />
        <path
          v-if="drag.draft.value"
          data-wire-preview
          :d="`M${drag.draft.value.from.x} ${drag.draft.value.from.y} L${drag.draft.value.to.x} ${drag.draft.value.to.y}`"
          fill="none" stroke="var(--cyan)" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 12" opacity=".9"
          class="pointer-events-none"
        />
        <!-- Terminals sit in their own layer after the parts so Tab visits parts first, then terminals. -->
        <template v-for="p in store.doc.parts" :key="p.id">
          <TerminalView
            v-for="t in (['a', 'b'] as const)"
            :key="t"
            :part="p"
            :t="t"
            :near="drag.near.value.has(`${p.id}:${t}`)"
            :pending="keys.pending.value === `${p.id}:${t}`"
            :flash="flash.has(`${p.id}:${t}`)"
            :reduced="reduced"
            :hit-r="view.hitR.value"
          />
        </template>
        <SelectionActions
          v-if="selectedPart"
          :part="selectedPart"
          :r="view.hitR.value"
          :vr="view.visR.value"
          :side="side"
          :popped="store.health[selectedPart.id]?.popped === true"
          @repair="store.repair(selectedPart.id)"
          @rotate="store.rotatePart(selectedPart.id)"
          @cycle="store.cycleValue(selectedPart.id)"
          @delete="store.removePart(selectedPart.id)"
        />
      </g>
    </svg>
    <!-- The dock: a zero-height anchor on the tray's top edge. Its content (the delete-wire button, the
         player's banner) grows upward over the canvas and only catches taps on itself. -->
    <div class="relative z-10 h-0">
      <div class="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center gap-2 px-2" data-dock>
        <button
          v-if="!selectedPart && selectedWire"
          type="button"
          data-action="delete-wire"
          class="pointer-events-auto min-h-12 min-w-12 rounded-2xl border-2 border-magenta bg-panel px-5 text-base font-bold text-magenta focus-visible:outline-3 focus-visible:outline-white"
          @click="removeSelectedWire"
        >
          {{ $t('actions.deleteWire') }}
        </button>
        <div ref="dockSlot" class="@container flex w-full justify-center"><slot name="dock" /></div>
      </div>
    </div>
    <div v-if="props.tray.length" ref="trayBox" data-tray-box>
      <Tray :items="props.tray" :highlight="props.highlight" @drop="drop" @pick="pick" />
    </div>
    <div aria-live="polite" role="status" class="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-4">
      <div
        v-if="batteryHot" data-toast="battery-hot"
        class="rounded-2xl border-2 border-magenta bg-panel px-5 py-3 text-center text-base font-bold text-white"
      >
        {{ $t('workbench.batteryHot') }}
      </div>
      <div
        v-else-if="confusedToast" data-toast="sim-confused"
        class="rounded-2xl border-2 border-yellow bg-panel px-5 py-3 text-center text-base font-bold text-white"
      >
        {{ $t('workbench.simConfused') }}
      </div>
    </div>
    <ComponentCard
      v-if="selectedPart"
      :kind="selectedPart.kind"
      :show-units="props.showUnits"
      :side="side"
    />
  </div>
</template>
