<script setup lang="ts">
import { computed } from 'vue'
import type { PlacedPart } from '~/lib/circuit/doc'
import BatteryPart from './parts/BatteryPart.vue'
import SwitchPart from './parts/SwitchPart.vue'
import ButtonPart from './parts/ButtonPart.vue'
import ResistorPart from './parts/ResistorPart.vue'
import LedPart from './parts/LedPart.vue'
import LampPart from './parts/LampPart.vue'

const props = defineProps<{ part: PlacedPart; lit: number; state: 'ok' | 'overloaded' | 'popped' | 'hot' }>()

const art = { battery: BatteryPart, switch: SwitchPart, button: ButtonPart, resistor: ResistorPart, led: LedPart, lamp: LampPart }
const litAttr = computed(() => Number(props.lit.toFixed(2)).toString())
// Terminal offsets in the part's local (unrotated) frame; must match lib/circuit/geometry.ts.
const terms = computed(() =>
  props.part.kind === 'battery'
    ? { a: { x: 0, y: -50 }, b: { x: 0, y: 50 } }
    : { a: { x: -44, y: 0 }, b: { x: 44, y: 0 } },
)
const transform = computed(() => `translate(${props.part.x} ${props.part.y}) rotate(${props.part.rotation})`)
</script>

<template>
  <g
    role="img"
    :aria-label="$t(`parts.${part.kind}`)"
    :data-part-id="part.id"
    :data-lit="litAttr"
    :data-state="state"
    :transform="transform"
    :opacity="state === 'popped' ? 0.3 : 1"
  >
    <component :is="art[part.kind]" :lit="lit" :closed="part.params.closed === true" />
    <g v-for="t in (['a', 'b'] as const)" :key="t">
      <circle :cx="terms[t].x" :cy="terms[t].y" r="10" fill="var(--cyan)" stroke="#fff" stroke-width="3" filter="url(#neon)" />
      <circle :cx="terms[t].x" :cy="terms[t].y" r="24" fill="transparent" :data-terminal="`${part.id}:${t}`" />
    </g>
  </g>
</template>
