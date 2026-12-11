<script setup lang="ts">
// The moon or the sun that mark a light sensor's dark and bright ends, drawn around (0, 0); the caller places it.
defineProps<{ name: 'moon' | 'sun' }>()
const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
</script>

<template>
  <path v-if="name === 'moon'" d="M2 -6 A6.5 6.5 0 1 0 6 3 A5 5 0 0 1 2 -6 Z" fill="#fff" opacity=".85" />
  <g v-else stroke="var(--yellow)" stroke-width="1.6" stroke-linecap="round">
    <circle r="3.4" fill="var(--yellow)" />
    <line v-for="a in SUN_RAYS" :key="a" x1="0" y1="-5.4" x2="0" y2="-7.4" :transform="`rotate(${a})`" />
  </g>
</template>
