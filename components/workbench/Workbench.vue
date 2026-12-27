<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkbenchStore } from '~/stores/workbench'
import { useMeterStore } from '~/stores/meter'
import { voltsBetween, wireAmps, type Reading } from '~/lib/meter'
import { useSimulation } from '~/composables/useSimulation'
import { useMotion } from '~/composables/useMotion'
import { derive, UNLIT, type PartVisual } from '~/engine/derive'
import { pinOf, terminalOf, terminalsOf } from '~/lib/circuit/geometry'
import { slideValue, terminalKey } from '~/lib/circuit/parts'
import { slideStep } from '~/lib/circuit/slide'
import { playSound } from '~/lib/sound'
import { pointInEl } from '~/lib/dom'
import { useHealthTicker } from '~/composables/useHealthTicker'
import type { TrayItem, PlacedPart, TerminalId, Wire } from '~/lib/circuit/doc'
import type { Netlist, SolveResult } from '~/engine/types'
import { useCanvasView } from '~/composables/useCanvasView'
import { usePointerDrag } from '~/composables/usePointerDrag'
import { useWorkbenchKeys } from '~/composables/useWorkbenchKeys'
import { useTimers } from '~/composables/useTimers'
import { keepIfSame } from '~/lib/stable'
import { useBuzzerSound } from '~/composables/useBuzzerSound'
import { useLaunchClock } from '~/composables/useLaunch'
import { useDiscoveries } from '~/composables/useDiscoveries'
import { useProfilesStore } from '~/stores/profiles'
import DiscoveryToast from '~/components/discover/DiscoveryToast.vue'
import PartView from './PartView.vue'
import WireView from './WireView.vue'
import TerminalView from './TerminalView.vue'
import Tray from './Tray.vue'
import ComponentCard from './ComponentCard.vue'
import SelectionActions from './SelectionActions.vue'
import MeterPanel from './MeterPanel.vue'
import MeterProbes from './MeterProbes.vue'
import FastForwardButton from './FastForwardButton.vue'
import { fastForwardState } from '~/lib/fastForward'

const props = withDefaults(
  defineProps<{ tray?: TrayItem[]; showUnits?: boolean; muted?: boolean; highlight?: number[]; celebrate?: number; meter?: boolean; discover?: boolean }>(),
  { tray: () => [], showUnits: false, muted: false, highlight: () => [], celebrate: 0, meter: false, discover: false },
)
const emit = defineEmits<{ 'part-popped': [id: string]; result: [result: SolveResult | null, net: Netlist | null, t?: number, flicker?: boolean, jumped?: boolean]; reading: [reading: Reading | null] }>()

const { t: tr, locale } = useI18n()
const store = useWorkbenchStore()
const sim = useSimulation()
const { reduced } = useMotion()
const svg = ref<SVGSVGElement | null>(null)
const trayBox = ref<HTMLElement | null>(null)
const view = useCanvasView(svg)
const meter = useMeterStore()
const keys = useWorkbenchKeys(store, meter)
useHealthTicker({
  store,
  result: sim.result,
  onPop: (id) => { playSound('pop', props.muted); emit('part-popped', id) },
})

// Wire-connect flash (150 ms) and sounds hang off store actions so touch, mouse and keyboard all get them.
const flash = ref<Set<string>>(new Set())
const { later } = useTimers()
const stopActions = store.$onAction(({ name, args, after }) => {
  if (name === 'connect') {
    after((id) => {
      if (!id) return
      playSound('zap', props.muted)
      const ts = [args[0] as string, args[1] as string]
      flash.value = new Set([...flash.value, ...ts])
      later(150, () => {
        const n = new Set(flash.value)
        for (const t of ts) n.delete(t)
        flash.value = n
      })
    })
  } else if (name === 'toggleSwitch') playSound('click', props.muted)
  else if (name === 'setPosition') {
    // A soft click each time a slider crosses a step.
    const step = () => {
      const p = store.partsById.get(args[0] as string)
      const v = p && slideValue(p)
      return v == null ? v : slideStep(v)
    }
    const before = step()
    after(() => { if (step() !== before) playSound('tick', props.muted) })
  }
})
const drag = usePointerDrag({
  store,
  view,
  svg,
  overTray: (cx, cy) => pointInEl(trayBox.value, cx, cy),
  meter,
})

const selectedPart = computed(() => (store.selectedId ? store.partsById.get(store.selectedId) : undefined))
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
const fitDoc = () => view.fitContent(store.doc.parts, 70, dockInset())
// Another language wraps the texts around the bench differently, which on a phone resizes the bench: it is measured again, but the view
// stays where the child left it. A second covers a slow tablet's re-render.
let keepViewUntil = 0
watch(locale, () => { keepViewUntil = performance.now() + 1000 })
async function remeasure() {
  await view.measure()
  if (performance.now() >= keepViewUntil) fitDoc()
}
// Window resizes and every observed box report the same change: measure once per frame.
let remeasureFrame: number | null = null
function scheduleRemeasure() {
  if (remeasureFrame !== null) return
  remeasureFrame = requestAnimationFrame(() => { remeasureFrame = null; void remeasure() })
}
let resizeObs: ResizeObserver | null = null
// The fast-forward button and its hint: only their height is noted, for the probes that rest below them. This box is watched on its own
// so that a change in it (another state, another language) never refits the view.
const ffSlot = ref<HTMLElement | null>(null)
const ffHeight = ref(0)
let ffObs: ResizeObserver | null = null
onMounted(() => {
  void remeasure()
  window.addEventListener('resize', scheduleRemeasure)
  window.addEventListener('blur', keys.releaseAll)
  if (typeof ResizeObserver === 'function' && svg.value) {
    resizeObs = new ResizeObserver(scheduleRemeasure)
    resizeObs.observe(svg.value)
    if (dockSlot.value) resizeObs.observe(dockSlot.value)
    if (ffSlot.value) {
      ffObs = new ResizeObserver(() => { ffHeight.value = ffSlot.value?.offsetHeight ?? 0 })
      ffObs.observe(ffSlot.value)
    }
  }
})
watch(() => store.doc, fitDoc)
onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleRemeasure)
  if (remeasureFrame !== null) cancelAnimationFrame(remeasureFrame)
  resizeObs?.disconnect()
  ffObs?.disconnect()
  window.removeEventListener('blur', keys.releaseAll)
  stopActions()
  meter.reset() // the meter is per screen: it is off again next time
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

const ffState = computed(() => fastForwardState(store.netlist))
// Keyed on content: re-solve only when the circuit really changed.
watch(() => store.netlistKey, () => sim.request(store.netlist), { immediate: true })
// The player checks goals against the same result the bench shows (and the netlist it answers).
watch(sim.result, (r) => emit('result', r, sim.solvedNet(), sim.time.value, sim.flicker.value, sim.jumped.value))
// First light: the current races once around the loop and lit parts flash (~1 s; reduced: flash fade only).
const racing = ref(false)
watch(() => props.celebrate, () => {
  racing.value = true
  later(1000, () => { racing.value = false })
})
const batteryHot = computed(() => store.doc.parts.some((p) => visual(p).state === 'hot'))
// The solver could not answer even on the main thread: say so kindly, once, for a few seconds.
const confusedToast = ref(false)
watch(sim.confused, (c) => {
  if (!c) return
  confusedToast.value = true
  later(5000, () => { confusedToast.value = false })
})

// What each part still in the circuit (popped ones are not) is doing, according to the latest result.
const derived = computed(() => {
  const out = new Map<string, PartVisual>()
  const r = sim.result.value
  if (!r?.ok) return out
  for (const q of store.netlist.parts) {
    const res = r.parts[q.id]
    if (res) out.set(q.id, derive(q, res))
  }
  return out
})
function visual(p: PlacedPart) {
  const v = derived.value.get(p.id) ?? UNLIT
  const state = store.health[p.id]?.popped ? 'popped' : v.hot ? 'hot' : v.overloaded ? 'overloaded' : 'ok'
  return { lit: v.lit, charge: v.charge, out: v.out, active: v.active, state, spin: p.kind === 'motor' ? v.spin : undefined } as const
}

// Buzzers sound by their level; one that is popped or removed drops out of the levels and goes quiet.
// A frame of a charging capacitor rebuilds `derived` every ~33 ms: the same levels keep the same object, so the tones are not re-synced.
const buzzerLevels = computed<Record<string, number>>((prev) => keepIfSame(prev, Object.fromEntries(
  store.netlist.parts.filter((q) => q.kind === 'buzzer').map((q) => [q.id, derived.value.get(q.id)?.lit ?? 0]),
)))
useBuzzerSound(() => buzzerLevels.value, () => props.muted)
// Motors with enough volts for long enough throw their propeller.
const readyMotors = computed<string[]>((prev) => keepIfSame(prev, [...derived.value].filter(([, v]) => v.launchReady).map(([id]) => id)))
const launch = useLaunchClock(() => readyMotors.value)
/** Propeller off the shaft: in the air, or, with reduced motion, tagged as launched while the power lasts. */
const flying = (p: PlacedPart) =>
  !store.health[p.id]?.popped && (launch.flying.value.has(p.id) || (reduced.value && launch.launched.value.has(p.id)))

function wireGeom(wire: Wire) {
  const end = (tid: TerminalId) => {
    const t = terminalOf(store.partsById, tid)
    if (!t) return null
    const { part: p, pos } = t
    const dx = pos.x - p.x, dy = pos.y - p.y
    const len = Math.hypot(dx, dy) || 1
    return { pos, dir: { x: dx / len, y: dy / len } }
  }
  const a = end(wire.from), b = end(wire.to)
  return a && b ? { from: a.pos, to: b.pos, fromDir: a.dir, toDir: b.dir } : null
}
// Each wire's geometry, computed once per change (wires whose part or pin is gone are skipped).
const wires = computed(() => store.doc.wires.flatMap((w) => {
  const geom = wireGeom(w)
  return geom ? [{ id: w.id, geom }] : []
}))

// Terminal labels for screen readers ("plus of the battery"), built here once instead of per terminal.
function terminalLabel(p: PlacedPart, tid: TerminalId) {
  const pin = pinOf(tid)
  const pole = tr(`terminal.${terminalKey(p.kind, pin)}`)
  return tr('terminal.label', { pole, part: tr(`parts.${p.kind}`) })
}

function wireCurrent(id: string) {
  return wireAmps(sim.result.value, id) ?? 0
}

// The multimeter: probe state lives in its own store, never in the doc. What it shows follows the latest result.
const meterOn = computed(() => props.meter && meter.on)
watch(() => props.meter, (m) => { if (!m) meter.reset() }, { immediate: true })
// A probe on a part that is gone (deleted, undone away) or a tapped wire that is gone comes off.
watch(() => [store.doc.parts, store.doc.wires], () => meter.prune(
  (tid) => terminalOf(store.partsById, tid) !== null,
  (id) => store.doc.wires.some((w) => w.id === id),
), { deep: false })
const reading = computed<Reading | null>(() => {
  if (!meterOn.value) return null
  const r = sim.result.value
  if (meter.wireId) {
    const value = wireAmps(r, meter.wireId)
    return value === null ? null : { quantity: 'amps', value }
  }
  const value = meter.red && meter.black ? voltsBetween(r, meter.red, meter.black) : null
  return value === null ? null : { quantity: 'volts', value }
})
watch(reading, (r, old) => {
  if (r?.quantity !== old?.quantity || r?.value !== old?.value) emit('reading', r)
})
const probePlaced = computed(() => {
  const at = (tid: TerminalId | null) => (tid ? terminalOf(store.partsById, tid)?.pos ?? null : null)
  return { red: at(meter.red), black: at(meter.black) }
})
// Unplaced probes rest side by side at the top right of what is on screen, below the fast-forward button and its hint when they are up:
// the bottom is where the player's banner and Chispa's peek dock, and the meter panel takes the top-left.
// Gaps are in screen px, like the button and the panel, so they hold at any zoom.
const probeR = computed(() => Math.max(view.hitR.value * 0.85, 18))
const probeRest = computed(() => {
  const v = view.visible.value
  const px = 1 / (view.scale.value * view.zoom.value)
  const r = probeR.value
  const x = v.x + v.w - r - 8 * px
  // The slot starts 8 px down (`top-2`); the probes come 8 px below it, or take its place while it is empty.
  const y = v.y + r + (ffHeight.value ? ffHeight.value + 16 : 8) * px
  return { red: { x: x - 2 * r - 8 * px, y }, black: { x, y } }
})
const probeLabels = computed(() => ({ red: tr('meter.red'), black: tr('meter.black') }))

// Discoveries made in the kid's own experiments (only where the screen says so: never in guided or challenge phases).
const profiles = useProfilesStore()
const discoveries = useDiscoveries({
  store,
  profiles,
  result: sim.result,
  solvedNet: sim.solvedNet,
  launched: () => launch.launched.value,
  reading: () => reading.value,
  time: () => sim.time.value,
  flicker: () => sim.flicker.value,
  jumped: () => sim.jumped.value,
  enabled: () => props.discover,
})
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
        <!-- Wires and part bodies: userSpaceOnUse, since percentage regions collapse for perfectly straight (zero-height) wires. -->
        <filter id="neon" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1600" height="1000">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <!-- Round shapes (glows, shadows, terminal dots) get a region around their own box, past 3σ of the blur:
             far fewer pixels to filter than the canvas-sized region above. -->
        <filter id="soft" x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="14" /></filter>
        <filter id="neon-dot" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <!-- The knob's lit arc: nearly flat near the start of its travel, so a fixed region around the dial. -->
        <filter id="neon-arc" filterUnits="userSpaceOnUse" x="-48" y="-48" width="96" height="96">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <pattern id="bench-dots" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="2" fill="#2C2B78" />
        </pattern>
      </defs>
      <g data-canvas-layer :transform="view.transform.value">
        <rect x="-3000" y="-3000" width="7000" height="7000" fill="url(#bench-dots)" />
        <WireView
          v-for="w in wires" :key="w.id"
          :id="w.id" v-bind="w.geom" :current="wireCurrent(w.id)" :reduced="reduced" :race="racing" :selected="store.selectedId === w.id"
          :focusable="meterOn" :label="tr('meter.wire')" :metered="meterOn && meter.wireId === w.id"
        />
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
          :cap-r="view.capR.value"
          :flying="flying(p)"
          :caught="store.caught.has(p.id)"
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
            v-for="tid in terminalsOf(p)"
            :key="tid"
            :part="p"
            :tid="tid"
            :label="terminalLabel(p, tid)"
            :near="drag.near.value.has(tid)"
            :pending="keys.pending.value === tid"
            :flash="flash.has(tid)"
            :reduced="reduced"
            :hit-r="view.hitR.value"
          />
        </template>
        <MeterProbes
          v-if="meterOn"
          :placed="probePlaced"
          :rest="probeRest"
          :drag="drag.probeDrag.value"
          :labels="probeLabels"
          :r="probeR"
        />
        <SelectionActions
          v-if="selectedPart"
          :part="selectedPart"
          :r="view.hitR.value"
          :vr="view.visR.value"
          :side="side"
          :popped="store.health[selectedPart.id]?.popped === true"
          :bounds="view.visible.value"
          :to-canvas="view.toCanvas"
          @repair="store.repair(selectedPart.id)"
          @rotate="store.rotatePart(selectedPart.id)"
          @cycle="store.cycleValue(selectedPart.id)"
          @discharge="sim.discharge(selectedPart.id)"
          @delete="store.removePart(selectedPart.id)"
        />
      </g>
    </svg>
    <!-- The dock: a zero-height anchor on the tray's top edge. Its content (the delete-wire button, the
         player's banner) grows upward over the canvas and only catches taps on itself. -->
    <div class="relative h-0">
      <div class="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center gap-2 px-2" data-dock>
        <DiscoveryToast :id="discoveries.current.value" :name="profiles.active?.name ?? ''" :muted="muted" :reduced="reduced" @dismiss="discoveries.dismiss" />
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
    <!-- The meter's button and, under it, its panel. Only those two catch taps; the full-width column lets the rest through. -->
    <div v-if="props.meter" class="pointer-events-none absolute inset-x-0 top-2 z-[25] flex flex-col items-start gap-2">
      <button
        type="button"
        data-action="meter"
        :aria-pressed="meterOn"
        class="pointer-events-auto ml-2 flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-2xl border-2 px-3 text-base font-bold focus-visible:outline-3 focus-visible:outline-white"
        :class="meterOn ? 'border-yellow bg-yellow text-night' : 'border-yellow bg-panel text-yellow'"
        @click="meter.on = !meter.on"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17a8 8 0 0 1 16 0" /><path d="M12 17l4-6" /><path d="M3 20h18" /></svg>
        <span class="max-[599px]:sr-only">{{ $t('meter.button') }}</span>
      </button>
      <MeterPanel v-if="meterOn" class="pointer-events-auto ml-2" :reading="reading" @clear="meter.clearProbes()" />
    </div>
    <div ref="ffSlot" class="pointer-events-none absolute right-2 top-2 z-[25]">
      <FastForwardButton :state="ffState" @press="sim.fastForward()" />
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
