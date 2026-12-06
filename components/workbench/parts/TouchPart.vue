<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <path d="M-44 0 H-26 M26 0 H44" fill="none" stroke="var(--cyan)" stroke-width="7" stroke-linecap="round" />
  <circle cx="0" cy="0" r="24" fill="var(--cyan)" :fill-opacity="closed ? 0.6 : 0.38" stroke="var(--cyan)" stroke-width="4" filter="url(#neon-dot)" />
  <ellipse cx="-8" cy="-12" rx="8" ry="4.5" transform="rotate(-36 -8 -12)" fill="#fff" opacity=".3" />
  <!-- A fingertip print: three arcs, bolder while touched. -->
  <g fill="none" stroke="#fff" stroke-linecap="round" stroke-width="3" :opacity="closed ? 1 : 0.55">
    <path d="M-12 8 A12 12 0 0 1 12 8" />
    <path d="M-6 8 A6 6 0 0 1 6 8" />
    <path d="M0 14 V6" />
  </g>
</template>
