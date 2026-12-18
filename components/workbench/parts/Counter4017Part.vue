<script setup lang="ts">
// A 4017 counter chip seen from above: a wide body with a notch at the left. Along the top, left to right: GND, VCC,
// CLK, RST. Along the bottom: Q0 to Q5. The leg of the output that is on glows, and `data-active` says which one.
// Nothing moves, so reduced motion needs no change.
withDefaults(defineProps<{ lit?: number; closed?: boolean; active?: number }>(), { active: 0 })
const top = ['GND', 'VCC', 'CLK', 'RST']
const topX = [-102, -34, 34, 102]
const bottomX = [-170, -102, -34, 34, 102, 170]
</script>

<template>
  <path d="M-102 -60 V-48 M-34 -60 V-48 M34 -60 V-48 M102 -60 V-48 M-170 60 V48 M-102 60 V48 M-34 60 V48 M34 60 V48 M102 60 V48 M170 60 V48" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" />
  <rect x="-186" y="-48" width="372" height="96" rx="10" fill="var(--yellow)" fill-opacity=".18" stroke="var(--yellow)" stroke-width="4" filter="url(#neon)" />
  <path d="M-186 -12 A12 12 0 0 1 -186 12" fill="var(--night)" stroke="var(--yellow)" stroke-width="4" />
  <g :data-active="active">
    <circle v-for="(x, i) in bottomX" :key="i" data-q-glow :cx="x" cy="60" r="13" fill="var(--lime)" filter="url(#neon-dot)" :opacity="i === active ? 0.9 : 0" />
  </g>
  <text x="0" y="8" text-anchor="middle" class="font-sans" font-size="26" font-weight="800" fill="#fff">4017</text>
  <g class="font-sans" font-size="15" font-weight="800" fill="#fff" text-anchor="middle" dominant-baseline="central">
    <text v-for="(n, i) in top" :key="n" :x="topX[i]" y="-32">{{ n }}</text>
    <text v-for="(x, i) in bottomX" :key="i" :x="x" y="32">Q{{ i }}</text>
  </g>
</template>
