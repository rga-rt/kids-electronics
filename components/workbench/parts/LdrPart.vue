<script setup lang="ts">
import { TRACK_HALF, TRACK_Y } from '~/lib/circuit/slide'

// A round yellow sensor with a pin each side and a little track under it: moon at the dark end, sun at the bright one.
withDefaults(defineProps<{ lit: number; closed?: boolean; light?: number }>(), { light: 1 })
const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
</script>

<template>
  <path d="M-44 -12 H-24 M24 -12 H44" fill="none" stroke="var(--yellow)" stroke-width="7" stroke-linecap="round" />
  <circle cx="0" cy="-12" r="26" fill="var(--yellow)" fill-opacity=".38" stroke="var(--yellow)" stroke-width="4" filter="url(#neon-dot)" />
  <ellipse cx="-9" cy="-24" rx="8" ry="4.5" transform="rotate(-36 -9 -24)" fill="#fff" opacity=".3" />
  <!-- The zigzag of a resistor, brighter with more light. -->
  <path d="M-16 -12 L-10 -22 L-2 -2 L6 -22 L12 -2 L16 -12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" :opacity="0.4 + 0.6 * light" />
  <rect x="-44" :y="TRACK_Y - 12" width="88" height="24" rx="12" fill="var(--panel)" stroke="var(--yellow)" stroke-width="2" />
  <line :x1="-TRACK_HALF" :y1="TRACK_Y" :x2="TRACK_HALF" :y2="TRACK_Y" stroke="var(--night-3)" stroke-width="6" stroke-linecap="round" />
  <circle data-light-thumb :cx="-TRACK_HALF + 2 * TRACK_HALF * light" :cy="TRACK_Y" r="6.5" fill="var(--yellow)" stroke="#fff" stroke-width="2" />
  <path :transform="`translate(-34 ${TRACK_Y})`" d="M2 -6 A6.5 6.5 0 1 0 6 3 A5 5 0 0 1 2 -6 Z" fill="#fff" opacity=".85" />
  <g :transform="`translate(34 ${TRACK_Y})`" stroke="var(--yellow)" stroke-width="1.6" stroke-linecap="round">
    <circle r="3.4" fill="var(--yellow)" />
    <line v-for="a in SUN_RAYS" :key="a" x1="0" y1="-5.4" x2="0" y2="-7.4" :transform="`rotate(${a})`" />
  </g>
</template>
