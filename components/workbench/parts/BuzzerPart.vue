<script setup lang="ts">
import { computed } from 'vue'

// A glassy lime sounder. While it sounds, rings spread above and below it (clear of the two ends):
// bigger and brighter the louder it is, pulsing unless motion is reduced.
const props = defineProps<{ lit: number; closed?: boolean; reduced?: boolean }>()

const SPAN = (50 * Math.PI) / 180
/** An arc of radius `r` centred on straight up. */
function arc(r: number) {
  const x = (r * Math.sin(SPAN)).toFixed(2)
  const y = (-r * Math.cos(SPAN)).toFixed(2)
  return `M-${x} ${y} A${r} ${r} 0 0 1 ${x} ${y}`
}
/** Inner and outer ring. */
const RINGS = [37, 48].map(arc)
const scale = computed(() => (0.82 + 0.28 * props.lit).toFixed(3))
const opacity = computed(() => (0.55 + 0.45 * props.lit).toFixed(3))
</script>

<template>
  <circle class="glow" r="52" fill="var(--lime)" :opacity="lit * 0.4" filter="url(#soft)" />
  <g v-if="lit > 0" data-sound-rings :transform="`scale(${scale})`" :opacity="opacity" class="pointer-events-none">
    <g v-for="(d, i) in RINGS" :key="i" :class="reduced ? '' : 'ring-pulse'" :style="reduced ? undefined : { animationDelay: `${i * 160}ms` }">
      <path v-for="flip in [1, -1]" :key="flip" :d="d" :transform="`scale(1 ${flip})`" fill="none" stroke="var(--lime)" :stroke-width="6 - i * 2" stroke-linecap="round" />
    </g>
  </g>
  <path d="M-25 0 L-44 0 M25 0 L44 0" fill="none" stroke="var(--lime)" stroke-width="7" stroke-linecap="round" />
  <circle r="26" fill="var(--lime)" fill-opacity=".38" stroke="var(--lime)" stroke-width="4" filter="url(#neon-dot)" />
  <ellipse cx="-9" cy="-15" rx="10" ry="5" transform="rotate(-30 -9 -15)" fill="#fff" opacity=".35" />
  <circle r="15" fill="none" stroke="#fff" stroke-width="2" opacity=".55" />
  <circle r="7.5" fill="var(--night-3)" stroke="#fff" stroke-width="3" />
</template>

<style scoped>
.ring-pulse { animation: ring-pulse 640ms ease-in-out infinite; }
@keyframes ring-pulse {
  0%, 100% { transform: scale(0.94); opacity: 0.5; }
  50% { transform: scale(1.05); opacity: 1; }
}
</style>
