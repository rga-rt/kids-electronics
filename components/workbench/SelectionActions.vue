<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlacedPart } from '~/lib/circuit/doc'
import type { Box, Pt } from '~/composables/useCanvasView'
import PartSlider from './PartSlider.vue'
import { PART_DEFS } from '~/lib/circuit/parts'
import { hasValue, valueLabel } from '~/lib/circuit/values'

// Rotate / value / delete buttons floating beside the selected part, on the canvas (so they follow pan and zoom),
// plus a slider for a knob or a light sensor.
// `r` (canvas units) is the invisible hit radius, at least 44 px across on screen; `vr` is the drawn radius
// (32 px across). Each button is drawn in screen-px units (a 16 px radius) and scaled by vr / 16.
// `bounds` is the visible canvas, and `toCanvas` maps a pointer onto it.
const props = defineProps<{ part: PlacedPart; r: number; vr: number; side: 'left' | 'right'; popped?: boolean; bounds: Box; toCanvas: (cx: number, cy: number) => Pt }>()
const emit = defineEmits<(e: 'rotate' | 'delete' | 'repair' | 'cycle' | 'discharge') => void>()
const { t, locale } = useI18n()

const label = computed(() => valueLabel(t, locale.value, props.part.kind, props.part.params))
const withValue = computed(() => hasValue(props.part.kind) && label.value !== null)
const k = computed(() => props.vr / 16)

// Value pill: drawn 52 px wide, hit target at least that wide and 44 px tall.
const pillHitHalf = computed(() => Math.max(props.r, 26 * k.value))
const half = computed(() => {
  const { w, h } = PART_DEFS[props.part.kind].size
  return Math.max(w, h) / 2
})
// Hit areas never overlap the part's terminal hit circles (they reach `half + r` from the centre).
const cx = computed(() => props.part.x + (props.side === 'right' ? 1 : -1) * (half.value + props.r + pillHitHalf.value + 4))
const pitch = computed(() => 2 * props.r + 2)
type Action = 'rotate' | 'value' | 'empty' | 'delete'
const COLOR: Record<Action, string> = { rotate: 'var(--cyan)', value: 'var(--yellow)', empty: 'var(--lime)', delete: 'var(--magenta)' }
const EVENT = { rotate: 'rotate', value: 'cycle', empty: 'discharge', delete: 'delete' } as const
const rows = computed(() => {
  const y = props.part.y
  const p = pitch.value
  // A capacitor also has a button that empties it (not while popped: a popped part is out of the circuit).
  const actions: Action[] = ['rotate', ...(withValue.value ? ['value' as const] : []), ...(props.part.kind === 'capacitor' && !props.popped ? ['empty' as const] : []), 'delete']
  const top = y - ((actions.length - 1) * p) / 2
  return actions.map((action, i) => ({ action, cy: top + i * p, color: COLOR[action] }))
})
const VALUE_ARIA: Partial<Record<PlacedPart['kind'], string>> = { battery: 'actions.voltage', capacitor: 'actions.capacitance' }
const ariaFor = (a: Action) =>
  a === 'value' ? t(VALUE_ARIA[props.part.kind] ?? 'actions.resistance', { value: label.value }) : t(`actions.${a}`)
const fire = (a: Action) => emit(EVENT[a])
// Repair pill (popped parts only): the next row down, anchored on the buttons' inner edge and growing outward.
const REPAIR_W = 70
const repairHit = computed(() => Math.max(props.r, (REPAIR_W / 2) * k.value))
const repairCy = computed(() => rows.value[rows.value.length - 1]!.cy + pitch.value)
const repairCx = computed(() => cx.value + (props.side === 'right' ? 1 : -1) * (repairHit.value - pillHitHalf.value))
const tx = (x: number, y: number) => `translate(${x} ${y}) scale(${k.value})`

// The knob's slider (drawn SLIDER_W screen px wide) sits above the knob and its buttons; near the top edge it
// goes below them and the terminals instead. Sideways it stays on screen.
const SLIDER_W = 184
const LIGHT_SLIDER_W = 230
const slider = computed(() => {
  const slide = PART_DEFS[props.part.kind].slide
  if (!slide) return null
  const { part, r, bounds } = props
  const width = slide === 'light' ? LIGHT_SLIDER_W : SLIDER_W
  const hw = (width / 2) * k.value
  const above = Math.min(rows.value[0]!.cy - r, part.y - half.value - 8) - 4 - r
  const lowest = props.popped ? repairCy.value : rows.value[rows.value.length - 1]!.cy
  const below = Math.max(lowest + r, part.y + half.value + r) + 4 + r
  const x = Math.max(bounds.x + hw + 4, Math.min(bounds.x + bounds.w - hw - 4, part.x))
  return { x, y: above - r >= bounds.y ? above : below, width }
})
</script>

<template>
  <g>
    <PartSlider v-if="slider" :key="part.id" :part="part" v-bind="slider" :r="r" :k="k" :to-canvas="toCanvas" />
    <g
      v-if="popped"
      data-action="repair"
      data-sel-action
      role="button"
      tabindex="0"
      class="group cursor-pointer outline-none"
      :aria-label="t('workbench.repair')"
      @click="emit('repair')"
      @keydown.enter.stop.prevent="emit('repair')"
      @keydown.space.stop.prevent="emit('repair')"
    >
      <rect data-hit data-repair-hit :data-hit-r="r" :x="repairCx - repairHit" :y="repairCy - r" :width="2 * repairHit" :height="2 * r" fill="transparent" />
      <g :transform="tx(repairCx, repairCy)" class="pointer-events-none" data-visible :data-visible-r="vr">
        <rect :x="-REPAIR_W / 2 - 3" y="-19" :width="REPAIR_W + 6" height="38" rx="19" fill="none" stroke="#fff" stroke-width="2" class="opacity-0 group-focus-visible:opacity-100" />
        <rect :x="-REPAIR_W / 2" y="-16" :width="REPAIR_W" height="32" rx="16" fill="var(--panel)" stroke="var(--lime)" stroke-width="2" />
        <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="13" fill="var(--lime)" class="font-sans font-semibold">{{ t('workbench.repair') }}</text>
      </g>
    </g>
    <g
      v-for="it in rows"
      :key="it.action"
      :data-action="it.action"
      data-sel-action
      role="button"
      tabindex="0"
      class="group cursor-pointer outline-none"
      :aria-label="ariaFor(it.action)"
      @click="fire(it.action)"
      @keydown.enter.stop.prevent="fire(it.action)"
      @keydown.space.stop.prevent="fire(it.action)"
    >
      <circle v-if="it.action !== 'value'" data-hit :data-hit-r="r" :cx="cx" :cy="it.cy" :r="r" fill="transparent" />
      <rect v-else data-hit :data-hit-r="r" :x="cx - pillHitHalf" :y="it.cy - r" :width="2 * pillHitHalf" :height="2 * r" fill="transparent" />
      <g :transform="tx(cx, it.cy)" class="pointer-events-none" data-visible :data-visible-r="vr" :stroke="it.color" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <template v-if="it.action === 'value'">
          <rect x="-29" y="-19" width="58" height="38" rx="19" stroke="#fff" class="opacity-0 group-focus-visible:opacity-100" />
          <rect data-face x="-26" y="-16" width="52" height="32" rx="16" fill="var(--panel)" />
          <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="13" :fill="it.color" stroke="none" class="font-sans font-semibold">{{ label }}</text>
        </template>
        <template v-else>
          <circle r="19" stroke="#fff" class="opacity-0 group-focus-visible:opacity-100" />
          <circle data-face r="16" fill="var(--panel)" />
          <template v-if="it.action === 'rotate'">
            <path d="M5.5 -3.2 A6.4 6.4 0 1 0 6.4 1" stroke-width="1.75" />
            <path d="M5.66 -7.2 L5.5 -3.2 L1.84 -5" stroke-width="1.75" />
          </template>
          <!-- Empty: a drop falling out of the part. -->
          <path v-else-if="it.action === 'empty'" d="M0 -7 C4 -2 5.5 1 5.5 3 A5.5 5.5 0 0 1 -5.5 3 C-5.5 1 -4 -2 0 -7 Z" stroke-width="1.75" />
          <path v-else d="M-5 -5 L5 5 M5 -5 L-5 5" stroke-width="1.75" />
        </template>
      </g>
    </g>
  </g>
</template>
