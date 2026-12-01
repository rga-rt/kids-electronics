<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <rect x="-44" y="-22" width="88" height="44" rx="24" fill="var(--cyan)" fill-opacity=".38" stroke="var(--cyan)" stroke-width="4" filter="url(#neon)" />
  <rect x="-36" y="-17" width="72" height="11" rx="5.5" fill="#fff" opacity=".35" />
  <circle cx="0" cy="2" :r="closed ? 11 : 13" fill="#fff" fill-opacity=".85" stroke="var(--cyan)" stroke-width="3" />
</template>
