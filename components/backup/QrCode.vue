<script setup lang="ts">
import { computed } from 'vue'

// Drawn from the module matrix here: nothing from the library goes into the page as markup.
const props = defineProps<{ matrix: boolean[][] }>()
const QUIET = 4
const size = computed(() => props.matrix.length + QUIET * 2)
const path = computed(() => {
  let d = ''
  props.matrix.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`
  }))
  return d
})
</script>

<template>
  <svg data-qr :viewBox="`0 0 ${size} ${size}`" aria-hidden="true" shape-rendering="crispEdges" class="aspect-square w-full max-w-sm rounded-xl">
    <rect :width="size" :height="size" fill="#fff" />
    <path :d="path" fill="#000" />
  </svg>
</template>
