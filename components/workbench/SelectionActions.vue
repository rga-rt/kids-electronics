<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlacedPart } from '~/lib/circuit/doc'
import { PART_SIZE } from '~/lib/circuit/geometry'

// Rotate / delete buttons floating beside the selected part, on the canvas (so they follow pan and zoom).
// `r` is in canvas units and already scaled so the buttons stay at least 44 px across.
const props = defineProps<{ part: PlacedPart; r: number; side: 'left' | 'right' }>()
const emit = defineEmits<{ rotate: []; delete: [] }>()
const { t } = useI18n()

const reach = computed(() => Math.max(PART_SIZE[props.part.kind].w, PART_SIZE[props.part.kind].h) / 2 + 2 * props.r + 4)
const cx = computed(() => props.part.x + (props.side === 'right' ? reach.value : -reach.value))
const items = computed(() => [
  { action: 'rotate' as const, glyph: '↻', cy: props.part.y - props.r - 4, color: 'var(--cyan)' },
  { action: 'delete' as const, glyph: '✕', cy: props.part.y + props.r + 4, color: 'var(--magenta)' },
])
</script>

<template>
  <g>
    <g
      v-for="it in items"
      :key="it.action"
      :data-action="it.action"
      data-sel-action
      role="button"
      tabindex="0"
      class="group cursor-pointer outline-none"
      :aria-label="t(`actions.${it.action}`)"
      @click="emit(it.action)"
      @keydown.enter.stop.prevent="emit(it.action)"
      @keydown.space.stop.prevent="emit(it.action)"
    >
      <circle :cx="cx" :cy="it.cy" :r="r" fill="var(--panel)" :stroke="it.color" stroke-width="3" />
      <circle :cx="cx" :cy="it.cy" :r="r + 4" fill="none" stroke="#fff" stroke-width="3" class="opacity-0 group-focus-visible:opacity-100" />
      <text :x="cx" :y="it.cy" text-anchor="middle" dominant-baseline="central" :font-size="r * 1.1" :fill="it.color" class="pointer-events-none font-sans font-bold">{{ it.glyph }}</text>
    </g>
  </g>
</template>
