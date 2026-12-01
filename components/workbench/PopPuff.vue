<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

// One-shot puff over a part that just popped: scale + fade for 400 ms (reduced motion: fade only).
const props = defineProps<{ reduced: boolean }>()
const emit = defineEmits<{ done: [] }>()
let timer: ReturnType<typeof setTimeout> | null = null
onMounted(() => { timer = setTimeout(() => emit('done'), 400) })
onBeforeUnmount(() => { if (timer) clearTimeout(timer) })
</script>

<template>
  <g data-pop-puff class="pointer-events-none" :class="props.reduced ? 'puff-fade' : 'puff-grow'">
    <circle cx="-18" cy="-6" r="26" fill="#fff" opacity=".85" />
    <circle cx="20" cy="-14" r="22" fill="#ddd" opacity=".8" />
    <circle cx="2" cy="16" r="28" fill="#fff" opacity=".7" />
    <circle cx="-4" cy="-26" r="18" fill="#ccc" opacity=".8" />
  </g>
</template>

<style scoped>
.puff-grow, .puff-fade {
  transform-box: fill-box;
  transform-origin: center;
  animation-duration: 400ms;
  animation-timing-function: ease-out;
  animation-fill-mode: both;
}
.puff-grow { animation-name: puff-grow; }
.puff-fade { animation-name: puff-fade; }
@keyframes puff-grow {
  from { transform: scale(0.4); opacity: 1; }
  to { transform: scale(1.7); opacity: 0; }
}
@keyframes puff-fade {
  from { opacity: 0.9; }
  to { opacity: 0; }
}
</style>
