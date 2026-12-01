<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <rect x="-44" y="-18" width="88" height="36" rx="18" fill="var(--yellow)" fill-opacity=".38" stroke="var(--yellow)" stroke-width="4" filter="url(#neon)" />
  <rect x="-36" y="-14" width="72" height="9" rx="4.5" fill="#fff" opacity=".35" />
  <rect v-for="i in 3" :key="i" :x="-27 + (i - 1) * 18" y="-18" width="9" height="36" fill="var(--yellow)" opacity=".7" />
</template>
