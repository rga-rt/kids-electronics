<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlacedPart } from '~/lib/circuit/doc'
import type { Pt } from '~/composables/useCanvasView'
import { PART_DEFS, slideValue } from '~/lib/circuit/parts'
import { capturePointer } from '~/lib/dom'
import { useWorkbenchStore } from '~/stores/workbench'

// The selected knob's (or light sensor's) big slider, drawn on the canvas beside it. (x, y) is its centre and r half its touch
// height, in canvas units; `width` is in screen px, which k turns into canvas units (like the selection buttons).
// Its keys are handled with the part's own (useWorkbenchKeys). A light sensor's has a moon and a sun at its ends.
const props = defineProps<{ part: PlacedPart; x: number; y: number; width: number; r: number; k: number; toCanvas: (cx: number, cy: number) => Pt }>()
const store = useWorkbenchStore()
const { t } = useI18n()

const isLight = computed(() => PART_DEFS[props.part.kind].slide === 'light')
const position = computed(() => slideValue(props.part) ?? 0)
const percent = computed(() => Math.round(position.value * 100))
const w = computed(() => props.width * props.k)
// The thumb's travel stops a thumb's width short of each end of the pill (two, for the moon and the sun).
const inset = computed(() => (isLight.value ? 42 : 22) * props.k)
const x1 = computed(() => props.x - w.value / 2 + inset.value)
const x2 = computed(() => props.x + w.value / 2 - inset.value)
const thumb = computed(() => x1.value + position.value * (x2.value - x1.value))

let sliding: number | null = null
const slideTo = (e: PointerEvent) =>
  store.setPosition(props.part.id, (props.toCanvas(e.clientX, e.clientY).x - x1.value) / (x2.value - x1.value))
function onDown(e: PointerEvent) {
  if (sliding !== null || e.button > 0) return
  sliding = e.pointerId
  capturePointer(e)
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
    :data-part-slider="part.id"
    :data-knob-slider="isLight ? undefined : part.id"
    :data-light-slider="isLight ? part.id : undefined"
    role="slider"
    tabindex="0"
    class="group cursor-ew-resize touch-none outline-none"
    :aria-label="t(isLight ? 'workbench.lightSlider' : 'workbench.knobSlider')"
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
      <line data-slider-track :data-knob-track="isLight ? undefined : ''" :x1="x1" :y1="y" :x2="x2" :y2="y" stroke="var(--night-3)" :stroke-width="10 * k" stroke-linecap="round" />
      <line v-if="position > 0" :x1="x1" :y1="y" :x2="thumb" :y2="y" stroke="var(--yellow)" :stroke-width="6 * k" stroke-linecap="round" />
      <template v-if="isLight">
        <path :transform="`translate(${x - w / 2 + 21 * k} ${y}) scale(${k * 1.6})`" data-icon="moon" d="M2 -6 A6.5 6.5 0 1 0 6 3 A5 5 0 0 1 2 -6 Z" fill="#fff" opacity=".85" />
        <g :transform="`translate(${x + w / 2 - 21 * k} ${y}) scale(${k * 1.6})`" data-icon="sun" stroke="var(--yellow)" stroke-width="1.6" stroke-linecap="round">
          <circle r="3.4" fill="var(--yellow)" />
          <line v-for="a in [0, 45, 90, 135, 180, 225, 270, 315]" :key="a" x1="0" y1="-5.4" x2="0" y2="-7.4" :transform="`rotate(${a})`" />
        </g>
      </template>
      <circle :cx="thumb" :cy="y" :r="13 * k" fill="var(--yellow)" stroke="#fff" :stroke-width="3 * k" />
    </g>
  </g>
</template>
