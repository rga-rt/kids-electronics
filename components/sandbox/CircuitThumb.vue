<script setup lang="ts">
import { computed } from 'vue'
import { partArt, artExtras } from '~/components/workbench/partArt'
import { PART_DEFS } from '~/lib/circuit/parts'
import { terminalOf } from '~/lib/circuit/geometry'
import { caughtReeds } from '~/lib/circuit/magnet'
import type { CircuitDoc } from '~/lib/circuit/doc'

// A small picture of a saved circuit, drawn from its doc (nothing is stored): the parts in their own art,
// unlit and without the art's glow filters (a list of these has many), and the wires as plain cyan strokes.
// Scaled to fit; an empty circuit shows a dotted plus.
const props = defineProps<{ doc: CircuitDoc }>()

const PAD = 40
const caught = computed(() => caughtReeds(props.doc))
const parts = computed(() => props.doc.parts.filter((p) => PART_DEFS[p.kind]))
const byId = computed(() => new Map(parts.value.map((p) => [p.id, p])))
const wires = computed(() => props.doc.wires.flatMap((w) => {
  const a = terminalOf(byId.value, w.from), b = terminalOf(byId.value, w.to)
  return a && b ? [{ id: w.id, d: `M${a.pos.x} ${a.pos.y} L${b.pos.x} ${b.pos.y}` }] : []
}))
const viewBox = computed(() => {
  if (!parts.value.length) return '0 0 160 120'
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of parts.value) {
    const { w, h } = PART_DEFS[p.kind].size
    const [hw, hh] = p.rotation % 180 ? [h / 2, w / 2] : [w / 2, h / 2]
    x0 = Math.min(x0, p.x - hw); x1 = Math.max(x1, p.x + hw)
    y0 = Math.min(y0, p.y - hh); y1 = Math.max(y1, p.y + hh)
  }
  // At least a 4:3 box, so one lone part doesn't fill the whole picture.
  let w = x1 - x0 + 2 * PAD, h = y1 - y0 + 2 * PAD
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  w = Math.max(w, h * 4 / 3, 320)
  h = Math.max(h, w * 3 / 4)
  return `${cx - w / 2} ${cy - h / 2} ${w} ${h}`
})
</script>

<template>
  <div data-thumb class="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl border-2 border-night-2 bg-night-3">
    <svg :viewBox="viewBox" preserveAspectRatio="xMidYMid meet" class="size-full" aria-hidden="true">
      <template v-if="parts.length">
        <path v-for="w in wires" :key="w.id" :d="w.d" fill="none" stroke="var(--cyan)" stroke-width="8" stroke-linecap="round" />
        <g v-for="p in parts" :key="p.id" data-thumb-part :transform="`translate(${p.x} ${p.y}) rotate(${p.rotation})`">
          <component :is="partArt[p.kind]" :lit="0" :closed="p.params.closed === true || caught.has(p.id)" v-bind="artExtras(p.kind, p.params)" />
        </g>
      </template>
      <g v-else fill="none" stroke="var(--edge)" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 10">
        <rect x="50" y="30" width="60" height="60" rx="16" />
        <path d="M80 48v24M68 60h24" stroke-dasharray="none" stroke="var(--edge)" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
/* The art's SVG filters are not worth their paint cost at this size. Each also laid a glass body over its
   own blur, which made it denser: the two fill opacities the art uses are raised to match (1 − (1 − a)²). */
[data-thumb] :deep([filter]) { filter: none; }
[data-thumb] :deep([filter][fill-opacity=".38"]) { fill-opacity: 0.62; }
[data-thumb] :deep([filter][fill-opacity=".5"]) { fill-opacity: 0.75; }
</style>
