<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlacedPart } from '~/lib/circuit/doc'
import type { Pt } from '~/composables/useCanvasView'
import { knobPosition } from '~/engine/parts/potentiometer'
import { useWorkbenchStore } from '~/stores/workbench'

// The selected knob's big slider, drawn on the canvas beside it. (x, y) is its centre and r half its touch
// height, in canvas units; `width` is in screen px, which k turns into canvas units (like the selection buttons).
// Its keys are handled with the knob's own (useWorkbenchKeys).
const props = defineProps<{ part: PlacedPart; x: number; y: number; width: number; r: number; k: number; toCanvas: (cx: number, cy: number) => Pt }>()
const store = useWorkbenchStore()
const { t } = useI18n()

const position = computed(() => knobPosition(props.part))
const percent = computed(() => Math.round(position.value * 100))
const w = computed(() => props.width * props.k)
// The thumb's travel stops a thumb's width short of each end of the pill.
const x1 = computed(() => props.x - w.value / 2 + 22 * props.k)
const x2 = computed(() => props.x + w.value / 2 - 22 * props.k)
const thumb = computed(() => x1.value + position.value * (x2.value - x1.value))

let sliding: number | null = null
const slideTo = (e: PointerEvent) =>
  store.setPosition(props.part.id, (props.toCanvas(e.clientX, e.clientY).x - x1.value) / (x2.value - x1.value), false)
function onDown(e: PointerEvent) {
  if (sliding !== null || e.button > 0) return
  sliding = e.pointerId
  try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId) } catch { /* synthetic pointer */ }
  slideTo(e)
}
function onMove(e: PointerEvent) {
  if (e.pointerId === sliding) slideTo(e)
}
function end() {
  if (sliding === null) return
  sliding = null
  store.commitPosition(props.part.id)
}
const onEnd = (e: PointerEvent) => { if (e.pointerId === sliding) end() }
// Deselected mid-slide: the lift would never arrive.
onBeforeUnmount(end)
</script>

<template>
  <!-- Its pointer events stop here: the canvas must not read them as its own gestures. -->
  <g
    data-sel-action
    :data-knob-slider="part.id"
    role="slider"
    tabindex="0"
    class="group cursor-ew-resize touch-none outline-none"
    :aria-label="t('workbench.knobSlider')"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="percent"
    :aria-valuetext="`${percent} %`"
    @pointerdown.stop="onDown"
    @pointermove.stop="onMove"
    @pointerup.stop="onEnd"
    @pointercancel.stop="onEnd"
    @lostpointercapture="onEnd"
  >
    <rect data-hit :x="x - w / 2" :y="y - r" :width="w" :height="2 * r" fill="transparent" />
    <g class="pointer-events-none">
      <rect
        :x="x - w / 2 - 3 * k" :y="y - 21 * k" :width="w + 6 * k" :height="42 * k" :rx="21 * k"
        fill="none" stroke="#fff" :stroke-width="2 * k" class="opacity-0 group-focus-visible:opacity-100"
      />
      <rect :x="x - w / 2" :y="y - 18 * k" :width="w" :height="36 * k" :rx="18 * k" fill="var(--panel)" stroke="var(--yellow)" :stroke-width="2 * k" />
      <line data-knob-track :x1="x1" :y1="y" :x2="x2" :y2="y" stroke="var(--night-3)" :stroke-width="10 * k" stroke-linecap="round" />
      <line v-if="position > 0" :x1="x1" :y1="y" :x2="thumb" :y2="y" stroke="var(--yellow)" :stroke-width="6 * k" stroke-linecap="round" />
      <circle :cx="thumb" :cy="y" :r="13 * k" fill="var(--yellow)" stroke="#fff" :stroke-width="3 * k" />
    </g>
  </g>
</template>
