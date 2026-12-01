<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <rect x="-44" y="-22" width="88" height="44" rx="24" fill="var(--cyan)" fill-opacity=".38" stroke="var(--cyan)" stroke-width="4" filter="url(#neon)" />
  <rect x="-36" y="-17" width="72" height="11" rx="5.5" fill="#fff" opacity=".35" />
  <circle cx="-24" cy="0" r="6" fill="#fff" />
  <circle cx="24" cy="0" r="6" fill="#fff" />
  <line x1="-24" y1="0" :x2="24" :y2="closed ? -2 : -18" stroke="#fff" stroke-width="6" stroke-linecap="round" />
</template>
