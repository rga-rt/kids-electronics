<script setup lang="ts">
import { computed } from 'vue'

// An electrolytic capacitor seen from the side: a can with its + leg on the left (a) and its − leg on the right (b).
// `charge` (0..1) is how full it is: a fill rises inside the can. Nothing pulses, so reduced motion needs no change.
const props = defineProps<{ lit?: number; closed?: boolean; charge?: number }>()
const BODY_H = 36
const fillH = computed(() => BODY_H * Math.min(1, Math.max(0, props.charge ?? 0)))
</script>

<template>
  <line x1="-44" y1="0" x2="-30" y2="0" stroke="#fff" stroke-width="5" stroke-linecap="round" />
  <line x1="30" y1="0" x2="44" y2="0" stroke="#fff" stroke-width="5" stroke-linecap="round" />
  <rect x="-30" y="-18" width="60" height="36" rx="8" fill="var(--cyan)" fill-opacity=".18" stroke="var(--cyan)" stroke-width="4" filter="url(#neon)" />
  <rect data-capacitor-fill x="-26" :y="18 - 2 - fillH" width="52" :height="fillH" rx="4" fill="var(--cyan)" fill-opacity=".7" />
  <rect x="14" y="-18" width="16" height="36" rx="6" fill="#fff" opacity=".28" />
  <text x="-17" y="6" text-anchor="middle" class="font-sans" font-size="20" font-weight="800" fill="#fff">+</text>
  <text x="22" y="6" text-anchor="middle" class="font-sans" font-size="20" font-weight="800" fill="#fff">−</text>
</template>
