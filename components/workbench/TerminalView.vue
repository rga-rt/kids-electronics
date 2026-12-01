<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlacedPart } from '~/lib/circuit/doc'
import { terminalPosition } from '~/lib/circuit/geometry'

const props = defineProps<{ part: PlacedPart; t: 'a' | 'b'; near: boolean; pending: boolean; reduced: boolean; hitR: number; flash?: boolean }>()
const { t: tr } = useI18n()

const pos = computed(() => terminalPosition(props.part, props.t))
const polar = computed(() => props.part.kind === 'battery' || props.part.kind === 'led')
const pole = computed(() => tr(polar.value ? (props.t === 'a' ? 'terminal.plus' : 'terminal.minus') : `terminal.${props.t}`))
const label = computed(() => tr('terminal.label', { pole: pole.value, part: tr(`parts.${props.part.kind}`) }))
const grown = computed(() => props.near || props.pending)
</script>

<template>
  <g :transform="`translate(${pos.x} ${pos.y})`">
    <circle
      :r="hitR" fill="transparent" class="peer cursor-crosshair outline-none"
      tabindex="0" role="button" :aria-label="label" :data-terminal="`${part.id}:${t}`"
    />
    <circle r="22" fill="none" stroke="#fff" stroke-width="3" class="pointer-events-none opacity-0 peer-focus-visible:opacity-100" />
    <circle
      r="26" fill="none" stroke="var(--lime)" stroke-width="5" :data-flash="flash ? `${part.id}:${t}` : undefined"
      class="pointer-events-none transition-opacity duration-150" :class="flash ? 'opacity-100' : 'opacity-0'"
    />
    <circle v-if="near && !reduced" r="12" fill="none" stroke="var(--cyan)" stroke-width="3" class="term-pulse pointer-events-none" />
    <circle
      r="10" fill="var(--cyan)" stroke="#fff" filter="url(#neon)"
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
