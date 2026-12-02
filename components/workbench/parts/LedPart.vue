<script setup lang="ts">
import { computed } from 'vue'
import type { LedColor } from '~/engine/types'

const props = defineProps<{ lit: number; closed?: boolean; color?: LedColor }>()
// Palette stand-ins for each LED colour (red keeps the original magenta glow).
const FILL: Record<LedColor, string> = { red: 'var(--magenta)', yellow: 'var(--yellow)', green: 'var(--lime)', blue: 'var(--cyan)' }
const fill = computed(() => FILL[props.color ?? 'red'])
</script>

<template>
  <circle class="glow" cx="0" cy="-30" r="62" :fill="fill" :opacity="lit * 0.55" filter="url(#soft)" />
  <path :data-led-color="color ?? 'red'" d="M-34 -4 A34 34 0 1 1 34 -4 L34 12 L-34 12 Z" :fill="fill" fill-opacity=".5" :stroke="fill" stroke-width="4" filter="url(#neon)" />
  <ellipse cx="-12" cy="-44" rx="9" ry="13" fill="#fff" opacity=".7" />
  <line x1="-28" y1="12" x2="-44" y2="0" stroke="#fff" stroke-width="5" stroke-linecap="round" />
  <line x1="28" y1="12" x2="44" y2="0" stroke="#fff" stroke-width="5" stroke-linecap="round" />
  <text x="-34" y="-10" text-anchor="middle" class="font-sans" font-size="18" font-weight="800" fill="#fff">+</text>
</template>
