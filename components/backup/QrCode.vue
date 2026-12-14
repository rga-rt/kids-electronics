<script setup lang="ts">
import { computed } from 'vue'
import { qrMatrix } from '~/lib/qr'

// Drawn from the module matrix here: nothing from the library goes into the page as markup.
const props = defineProps<{ text: string }>()
const QUIET = 4
const matrix = computed(() => qrMatrix(props.text))
const size = computed(() => (matrix.value?.length ?? 0) + QUIET * 2)
const path = computed(() => {
  let d = ''
  matrix.value?.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`
  }))
  return d
})
</script>

<template>
  <svg v-if="matrix" data-qr :viewBox="`0 0 ${size} ${size}`" aria-hidden="true" shape-rendering="crispEdges" class="aspect-square w-full max-w-sm rounded-xl">
    <rect :width="size" :height="size" fill="#fff" />
    <path :d="path" fill="#000" />
  </svg>
</template>
