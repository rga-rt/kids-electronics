<script setup lang="ts">
import { computed } from 'vue'
import { dotSpeed } from '~/engine/derive'

type Pt = { x: number; y: number }
const props = defineProps<{ id: string; from: Pt; to: Pt; fromDir: Pt; toDir: Pt; current: number; reduced: boolean }>()

const DASH_PERIOD = 18
const d = computed(() => {
  const k = Math.min(90, Math.hypot(props.to.x - props.from.x, props.to.y - props.from.y) / 2)
  const c1 = { x: props.from.x + props.fromDir.x * k, y: props.from.y + props.fromDir.y * k }
  const c2 = { x: props.to.x + props.toDir.x * k, y: props.to.y + props.toDir.y * k }
  return `M${props.from.x} ${props.from.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${props.to.x} ${props.to.y}`
})
const speed = computed(() => dotSpeed(props.current))
const animating = computed(() => !props.reduced && speed.value > 0)
const style = computed(() => ({
  '--flow-dur': `${DASH_PERIOD / Math.max(speed.value, 1)}s`,
  '--flow-dir': props.current >= 0 ? 'normal' : 'reverse',
}))
</script>

<template>
  <g :data-wire-id="id">
    <path :d="d" fill="none" stroke="var(--cyan)" stroke-width="7" stroke-linecap="round" filter="url(#neon)" />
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
  </g>
</template>

<style scoped>
.flow-animating {
  animation: flow-dash var(--flow-dur) linear infinite;
  animation-direction: var(--flow-dir);
}
@keyframes flow-dash {
  to { stroke-dashoffset: -18; }
}
</style>
