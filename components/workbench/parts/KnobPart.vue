<script setup lang="ts">
import { computed } from 'vue'
import { CAP_R, DIAL_END, dialAngle } from '~/lib/circuit/knob'

// A round glowing dial: the ring lights up from end `a` to the pointer, which follows the position with no transition.
const props = withDefaults(defineProps<{ lit: number; closed?: boolean; position?: number }>(), { position: 0.5 })

const RING_R = 30
function ringPoint(deg: number) {
  const a = (deg * Math.PI) / 180
  return `${(RING_R * Math.sin(a)).toFixed(2)} ${(-RING_R * Math.cos(a)).toFixed(2)}`
}
/** The ring from the `a` end clockwise to `deg`. */
const ring = (deg: number) => `M${ringPoint(-DIAL_END)} A${RING_R} ${RING_R} 0 ${deg + DIAL_END > 180 ? 1 : 0} 1 ${ringPoint(deg)}`
const angle = computed(() => dialAngle(props.position))
</script>

<template>
  <!-- The whole square grabs the part, corners included (the turning cap's touch area sits on top, in PartView). -->
  <rect x="-44" y="-44" width="88" height="88" rx="22" fill="transparent" />
  <path d="M-33 16.5 L-44 22 M33 16.5 L44 22 M0 36 L0 44" fill="none" stroke="var(--yellow)" stroke-width="7" stroke-linecap="round" />
  <circle r="38" fill="var(--yellow)" fill-opacity=".38" stroke="var(--yellow)" stroke-width="4" filter="url(#neon)" />
  <path :d="ring(DIAL_END)" fill="none" stroke="var(--night-3)" stroke-width="8" stroke-linecap="round" />
  <path v-if="position > 0" data-knob-glow :d="ring(angle)" fill="none" stroke="var(--yellow)" stroke-width="8" stroke-linecap="round" filter="url(#neon)" />
  <circle :r="CAP_R - 1.5" fill="var(--panel)" stroke="#fff" stroke-width="3" />
  <ellipse cx="-7" cy="-10" rx="8" ry="4.5" transform="rotate(-36 -7 -10)" fill="#fff" opacity=".3" />
  <g data-knob-pointer :transform="`rotate(${angle})`">
    <line x1="0" y1="-2" x2="0" y2="-15" stroke="var(--yellow)" stroke-width="6" stroke-linecap="round" />
    <circle :cy="-RING_R" r="5.5" fill="#fff" />
  </g>
  <circle r="4.5" fill="var(--yellow)" />
</template>
