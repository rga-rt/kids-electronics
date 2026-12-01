<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <rect x="-30" y="-48" width="60" height="96" rx="24" fill="var(--lime)" fill-opacity=".38" stroke="var(--lime)" stroke-width="4" filter="url(#neon)" />
  <rect x="-22" y="-42" width="44" height="12" rx="6" fill="#fff" opacity=".35" />
  <rect x="-12" y="-58" width="24" height="12" rx="4" fill="none" stroke="var(--lime)" stroke-width="2" />
  <text x="0" y="-8" text-anchor="middle" class="font-sans" font-size="26" font-weight="800" fill="var(--lime)">+</text>
  <text x="0" y="32" text-anchor="middle" class="font-sans" font-size="26" font-weight="800" fill="var(--lime)">−</text>
</template>
