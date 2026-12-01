<script setup lang="ts">
import { computed } from 'vue'
import type { PlacedPart } from '~/lib/circuit/doc'
import { PART_SIZE } from '~/lib/circuit/geometry'
import { partArt as art } from './partArt'

const props = defineProps<{
  part: PlacedPart
  lit: number
  state: 'ok' | 'overloaded' | 'popped' | 'hot'
  lifted?: boolean
  settling?: boolean
  selected?: boolean
  reduced?: boolean
}>()

const litAttr = computed(() => Number(props.lit.toFixed(2)).toString())
const transform = computed(() => `translate(${props.part.x} ${props.part.y}) rotate(${props.part.rotation})`)
const size = computed(() => PART_SIZE[props.part.kind])
// Lift: scale 1.08 over 150 ms; settle: spring over 300 ms. Reduced motion: fade/highlight only.
const bodyClass = computed(() => {
  if (props.reduced) return props.lifted ? 'opacity-80' : ''
  if (props.lifted) return 'scale-[1.08] transition-transform duration-150 ease-out'
  if (props.settling) return 'part-settle'
  return 'transition-transform duration-150'
})
const baseOpacity = computed(() => (props.state === 'popped' ? 0.3 : 1))
</script>

<template>
  <g
    role="button"
    tabindex="0"
    class="group cursor-grab outline-none"
    :aria-label="$t(`parts.${part.kind}`)"
    :data-part-id="part.id"
    :data-kind="part.kind"
    :data-lit="litAttr"
    :data-state="state"
    :transform="transform"
    :opacity="baseOpacity"
  >
    <ellipse cx="4" cy="16" rx="52" ry="26" fill="#000" filter="url(#soft)" class="pointer-events-none transition-opacity duration-150" :opacity="lifted && !reduced ? 0.4 : 0" />
    <circle r="60" fill="#fff" filter="url(#soft)" class="pointer-events-none transition-opacity duration-150" :opacity="lifted ? 0.22 : 0" />
    <g :class="bodyClass">
      <component :is="art[part.kind]" :lit="lit" :closed="part.params.closed === true" />
    </g>
    <rect
      :x="-size.w / 2 - 8" :y="-size.h / 2 - 8" :width="size.w + 16" :height="size.h + 16" rx="22"
      fill="none" stroke="#fff" stroke-width="3" :stroke-dasharray="selected ? '8 6' : undefined"
      class="pointer-events-none transition-opacity duration-150"
      :class="selected ? 'opacity-90' : 'opacity-0 group-focus-visible:opacity-100'"
    />
  </g>
</template>

<style scoped>
.part-settle {
  animation: part-settle 300ms cubic-bezier(0.3, 1.6, 0.5, 1) both;
}
@keyframes part-settle {
  0% { transform: scale(1.08); }
  45% { transform: scale(0.96); }
  75% { transform: scale(1.02); }
  100% { transform: scale(1); }
}
</style>
