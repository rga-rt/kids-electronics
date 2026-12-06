<script setup lang="ts">
import { computed } from 'vue'
import { dotSpeed } from '~/engine/derive'

type Pt = { x: number; y: number }
const props = defineProps<{ id: string; from: Pt; to: Pt; fromDir: Pt; toDir: Pt; current: number; reduced: boolean; selected?: boolean; race?: boolean; focusable?: boolean; label?: string; metered?: boolean }>()

const DASH_PERIOD = 18
const d = computed(() => {
  const k = Math.min(90, Math.hypot(props.to.x - props.from.x, props.to.y - props.from.y) / 2)
  const c1 = { x: props.from.x + props.fromDir.x * k, y: props.from.y + props.fromDir.y * k }
  const c2 = { x: props.to.x + props.toDir.x * k, y: props.to.y + props.toDir.y * k }
  return `M${props.from.x} ${props.from.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${props.to.x} ${props.to.y}`
})
// The multimeter's arrow sits mid-wire, pointing from the wire's first end to its second when the current runs that way.
const arrow = computed(() => {
  if (!props.metered || Math.abs(props.current) < 1e-9) return null
  const k = Math.min(90, Math.hypot(props.to.x - props.from.x, props.to.y - props.from.y) / 2)
  const c1 = { x: props.from.x + props.fromDir.x * k, y: props.from.y + props.fromDir.y * k }
  const c2 = { x: props.to.x + props.toDir.x * k, y: props.to.y + props.toDir.y * k }
  const x = (props.from.x + 3 * c1.x + 3 * c2.x + props.to.x) / 8
  const y = (props.from.y + 3 * c1.y + 3 * c2.y + props.to.y) / 8
  let tx = props.to.x + c2.x - c1.x - props.from.x
  let ty = props.to.y + c2.y - c1.y - props.from.y
  if (Math.hypot(tx, ty) < 1e-6) { tx = props.to.x - props.from.x; ty = props.to.y - props.from.y }
  const deg = (Math.atan2(ty, tx) * 180) / Math.PI + (props.current < 0 ? 180 : 0)
  return `translate(${x} ${y}) rotate(${deg})`
})
const speed = computed(() => dotSpeed(props.current))
const animating = computed(() => !props.reduced && speed.value > 0)
const style = computed(() => ({
  '--flow-dur': `${DASH_PERIOD / Math.max(speed.value, 1)}s`,
  '--flow-dir': props.current >= 0 ? 'normal' : 'reverse',
}))
</script>

<template>
  <g
    :data-wire-id="id"
    :tabindex="focusable ? 0 : undefined"
    :role="focusable ? 'button' : undefined"
    :aria-label="focusable ? label : undefined"
    class="outline-none [&:focus-visible>[data-wire-focus]]:opacity-100"
  >
    <path v-if="focusable" data-wire-focus :d="d" fill="none" stroke="#fff" stroke-width="15" stroke-linecap="round" opacity="0" class="pointer-events-none" />
    <path v-if="selected" :d="d" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".7" />
    <path :d="d" fill="none" stroke="var(--cyan)" stroke-width="7" stroke-linecap="round" filter="url(#neon)" />
    <path :d="d" fill="none" stroke="transparent" stroke-width="30" stroke-linecap="round" pointer-events="stroke" class="cursor-pointer" />
    <path
      v-if="animating"
      :d="d"
      fill="none"
      stroke="#fff"
      stroke-width="4"
      stroke-linecap="round"
      :stroke-dasharray="`0.1 ${DASH_PERIOD - 0.1}`"
      class="flow-animating"
      :style="style"
    />
    <!-- First light: one bright pulse races along the wire, once, in the current's direction. -->
    <path
      v-if="race && animating"
      :d="d"
      data-race
      pathLength="100"
      fill="none"
      stroke="#fff"
      stroke-width="8"
      stroke-linecap="round"
      stroke-dasharray="14 200"
      filter="url(#neon)"
      class="wire-race"
      :style="{ animationDirection: props.current >= 0 ? 'normal' : 'reverse' }"
    />
    <polygon
      v-if="arrow"
      data-meter-arrow
      :transform="arrow"
      points="-14,-12 14,0 -14,12"
      fill="var(--yellow)"
      stroke="#000"
      stroke-width="3"
      stroke-linejoin="round"
      class="pointer-events-none"
    />
  </g>
</template>

<style scoped>
.flow-animating {
  animation: flow-dash var(--flow-dur) linear infinite;
  animation-direction: var(--flow-dir);
}
.wire-race { animation: wire-race 900ms ease-in-out 1 both; }
@keyframes wire-race {
  from { stroke-dashoffset: 14; }
  to { stroke-dashoffset: -100; }
}
@keyframes flow-dash {
  to { stroke-dashoffset: -18; }
}
</style>
