<script setup lang="ts">
import { computed } from 'vue'
import type { Pt } from '~/composables/useCanvasView'
import type { ProbeColor, ProbeDrag } from '~/composables/usePointerDrag'

// The two probes, drawn above the terminals. A probe on a terminal hovers up and to the side of it with a lead
// to the terminal; one that is not placed rests at the edge of the screen. Dragging is handled by usePointerDrag
// (it finds `[data-probe]`), so this component only draws.
const props = defineProps<{
  /** Where each probe is placed (the terminal's canvas position), or null. */
  placed: Record<ProbeColor, Pt | null>
  /** Resting spots in canvas coordinates. */
  rest: Record<ProbeColor, Pt>
  drag: ProbeDrag | null
  labels: Record<ProbeColor, string>
  /** Radius of a probe, in canvas units. */
  r: number
}>()

const COLORS: Record<ProbeColor, { fill: string; sign: string }> = {
  red: { fill: 'var(--magenta)', sign: '+' },
  black: { fill: '#0B0A2E', sign: '−' },
}
const SIDE: Record<ProbeColor, number> = { red: -1, black: 1 }

const probes = computed(() => (['red', 'black'] as const).map((color) => {
  const tip = props.drag?.color === color ? props.drag.at : props.placed[color]
  // Held or resting probes are the handle itself; placed ones hover beside their terminal.
  const handle = props.drag?.color === color
    ? { x: props.drag.at.x + SIDE[color] * 4, y: props.drag.at.y - 30 }
    : tip ? { x: tip.x + SIDE[color] * 30, y: tip.y - 34 } : props.rest[color]
  return { color, tip, handle, ...COLORS[color] }
}))
</script>

<template>
  <g data-meter-probes>
    <template v-for="p in probes" :key="p.color">
      <line v-if="p.tip" :x1="p.handle.x" :y1="p.handle.y" :x2="p.tip.x" :y2="p.tip.y" :stroke="p.fill" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="pointer-events-none" />
      <line v-if="p.tip" :x1="p.handle.x" :y1="p.handle.y" :x2="p.tip.x" :y2="p.tip.y" stroke="#fff" stroke-width="1.5" stroke-linecap="round" class="pointer-events-none" />
      <g :transform="`translate(${p.handle.x} ${p.handle.y})`">
        <circle
          :r="r" :fill="p.fill" stroke="#fff" stroke-width="3"
          class="cursor-grab"
          role="img" :aria-label="labels[p.color]" :data-probe="p.color"
          :data-placed="p.tip && !drag ? 'true' : undefined"
        />
        <text text-anchor="middle" dominant-baseline="central" font-size="22" font-weight="800" fill="#fff" class="pointer-events-none select-none" aria-hidden="true">{{ p.sign }}</text>
      </g>
    </template>
  </g>
</template>
