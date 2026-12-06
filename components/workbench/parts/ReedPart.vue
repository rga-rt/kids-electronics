<script setup lang="ts">
defineProps<{ lit: number; closed?: boolean }>()
</script>

<template>
  <path d="M-44 0 H-34 M34 0 H44" fill="none" stroke="var(--cyan)" stroke-width="7" stroke-linecap="round" />
  <!-- The glass capsule with two thin blades that touch when a magnet is near. -->
  <rect x="-34" y="-12" width="68" height="24" rx="12" fill="var(--cyan)" fill-opacity=".25" stroke="var(--cyan)" stroke-width="4" filter="url(#neon)" />
  <path :d="closed ? 'M-30 0 H30' : 'M-30 0 H-4 M4 -7 L30 -7'" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" />
</template>
