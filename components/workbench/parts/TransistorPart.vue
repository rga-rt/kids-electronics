<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <!-- A round lime case holding the NPN symbol: the base (B) comes in from the left, the collector (C) leaves at
       the top right and the emitter (E), with its arrow pointing out, at the bottom right. -->
  <circle r="34" fill="var(--lime)" fill-opacity=".3" stroke="var(--lime)" stroke-width="4" filter="url(#neon-dot)" />
  <ellipse cx="-12" cy="-20" rx="10" ry="5" transform="rotate(-36 -12 -20)" fill="#fff" opacity=".3" />
  <path
    d="M-44 0 H-8 M-8 -18 V18 M-8 -8 L22 -26 V-44 M-8 8 L22 26 V44"
    fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"
  />
  <path d="M19 15 L22 26 L10.5 27 Z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round" />
  <g class="font-sans" font-size="15" font-weight="800" fill="#fff" text-anchor="middle" dominant-baseline="central">
    <text data-pin-label="b" x="-28" y="-12">B</text>
    <text data-pin-label="c" x="36" y="-34">C</text>
    <text data-pin-label="e" x="36" y="34">E</text>
  </g>
</template>
