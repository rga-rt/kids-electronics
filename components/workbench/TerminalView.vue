<script setup lang="ts">
import { computed } from 'vue'
import type { PlacedPart, TerminalId } from '~/lib/circuit/doc'
import { pinOf, terminalPosition } from '~/lib/circuit/geometry'

// `label` is the translated screen-reader name, built by the parent (one i18n lookup site for every terminal).
const props = defineProps<{ part: PlacedPart; tid: TerminalId; label: string; near: boolean; pending: boolean; reduced: boolean; hitR: number; flash?: boolean }>()

const pos = computed(() => terminalPosition(props.part, pinOf(props.tid)))
const grown = computed(() => props.near || props.pending)
</script>

<template>
  <g :transform="`translate(${pos.x} ${pos.y})`">
    <circle
      :r="hitR" fill="transparent" class="peer cursor-crosshair outline-none"
      tabindex="0" role="button" :aria-label="label" :data-terminal="tid"
    />
    <circle r="22" fill="none" stroke="#fff" stroke-width="3" class="pointer-events-none opacity-0 peer-focus-visible:opacity-100" />
    <circle
      r="26" fill="none" stroke="var(--lime)" stroke-width="5" :data-flash="flash ? tid : undefined"
      class="pointer-events-none transition-opacity duration-150" :class="flash ? 'opacity-100' : 'opacity-0'"
    />
    <circle v-if="near && !reduced" r="12" fill="none" stroke="var(--cyan)" stroke-width="3" class="term-pulse pointer-events-none" />
    <circle
      r="10" fill="var(--cyan)" stroke="#fff" filter="url(#neon-dot)"
      class="pointer-events-none origin-center transition-transform duration-150 [transform-box:fill-box]"
      :class="[grown && !reduced ? 'scale-150' : '']"
      :stroke-width="grown && reduced ? 6 : 3"
      :fill-opacity="pending ? 0.6 : 1"
    />
  </g>
</template>

<style scoped>
.term-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: term-pulse 900ms ease-out infinite;
}
@keyframes term-pulse {
  from { transform: scale(1); opacity: 0.8; }
  to { transform: scale(2); opacity: 0; }
}
</style>
