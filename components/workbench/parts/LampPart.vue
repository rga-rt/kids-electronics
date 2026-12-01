<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <circle class="glow" cx="0" cy="0" r="62" fill="var(--magenta)" :opacity="lit * 0.55" filter="url(#soft)" />
  <rect x="-44" y="-22" width="88" height="44" rx="24" fill="var(--magenta)" fill-opacity=".38" stroke="var(--magenta)" stroke-width="4" filter="url(#neon)" />
  <rect x="-36" y="-17" width="72" height="11" rx="5.5" fill="#fff" opacity=".35" />
  <circle cx="0" cy="0" r="14" fill="none" stroke="#fff" stroke-width="3" />
  <path d="M-8 6 L-4 -4 L0 6 L4 -4 L8 6" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
</template>
