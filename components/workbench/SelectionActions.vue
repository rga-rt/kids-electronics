<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlacedPart } from '~/lib/circuit/doc'
import { PART_SIZE } from '~/lib/circuit/geometry'

// Rotate / delete buttons floating beside the selected part, on the canvas (so they follow pan and zoom).
// `r` is in canvas units and already scaled so the buttons stay at least 44 px across.
const props = defineProps<{ part: PlacedPart; r: number; side: 'left' | 'right'; popped?: boolean }>()
const emit = defineEmits<{ rotate: []; delete: []; repair: [] }>()
const { t } = useI18n()

const reach = computed(() => Math.max(PART_SIZE[props.part.kind].w, PART_SIZE[props.part.kind].h) / 2 + 2 * props.r + 4)
const cx = computed(() => props.part.x + (props.side === 'right' ? reach.value : -reach.value))
const items = computed(() => [
  { action: 'rotate' as const, glyph: '↻', cy: props.part.y - props.r - 4, color: 'var(--cyan)' },
  { action: 'delete' as const, glyph: '✕', cy: props.part.y + props.r + 4, color: 'var(--magenta)' },
])
function fire(a: 'rotate' | 'delete') {
  if (a === 'rotate') emit('rotate')
  else emit('delete')
}
// Repair pill (popped parts only): below the circles, anchored on the circles' inner edge and growing outward.
const pillW = computed(() => props.r * 5)
const pillX = computed(() => (props.side === 'right' ? cx.value - props.r : cx.value + props.r - pillW.value))
const pillCy = computed(() => props.part.y + 3 * props.r + 12)
</script>

<template>
  <g>
    <g
      v-if="popped"
      data-action="repair"
      data-sel-action
      role="button"
      tabindex="0"
      class="group cursor-pointer outline-none"
      :aria-label="t('workbench.repair')"
      @click="emit('repair')"
      @keydown.enter.stop.prevent="emit('repair')"
      @keydown.space.stop.prevent="emit('repair')"
    >
      <rect data-repair-hit :x="pillX" :y="pillCy - r" :width="pillW" :height="2 * r" :rx="r" fill="var(--panel)" stroke="var(--lime)" stroke-width="3" />
      <rect :x="pillX - 4" :y="pillCy - r - 4" :width="pillW + 8" :height="2 * r + 8" :rx="r + 4" fill="none" stroke="#fff" stroke-width="3" class="opacity-0 group-focus-visible:opacity-100" />
      <text :x="pillX + pillW / 2" :y="pillCy" text-anchor="middle" dominant-baseline="central" :font-size="r * 0.75" fill="var(--lime)" class="pointer-events-none font-sans font-bold">{{ t('workbench.repair') }}</text>
    </g>
    <g
      v-for="it in items"
      :key="it.action"
      :data-action="it.action"
      data-sel-action
      role="button"
      tabindex="0"
      class="group cursor-pointer outline-none"
      :aria-label="t(`actions.${it.action}`)"
      @click="fire(it.action)"
      @keydown.enter.stop.prevent="fire(it.action)"
      @keydown.space.stop.prevent="fire(it.action)"
    >
      <circle :cx="cx" :cy="it.cy" :r="r" fill="var(--panel)" :stroke="it.color" stroke-width="3" />
      <circle :cx="cx" :cy="it.cy" :r="r + 4" fill="none" stroke="#fff" stroke-width="3" class="opacity-0 group-focus-visible:opacity-100" />
      <text :x="cx" :y="it.cy" text-anchor="middle" dominant-baseline="central" :font-size="r * 1.1" :fill="it.color" class="pointer-events-none font-sans font-bold">{{ it.glyph }}</text>
    </g>
  </g>
</template>
