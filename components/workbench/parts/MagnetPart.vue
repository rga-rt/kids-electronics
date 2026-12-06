<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <!-- A horseshoe magnet with its two tips painted: no pins, it works by being close. -->
  <rect x="-28" y="-28" width="56" height="56" rx="16" fill="var(--magenta)" fill-opacity=".18" stroke="var(--magenta)" stroke-width="3" stroke-dasharray="3 7" />
  <path d="M-14 -16 V6 A14 14 0 0 0 14 6 V-16" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="butt" />
  <path d="M-14 -16 V-4 M14 -16 V-4" fill="none" stroke="var(--magenta)" stroke-width="9" />
</template>
