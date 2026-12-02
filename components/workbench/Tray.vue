<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TrayItem } from '~/lib/circuit/doc'
import { useMotion } from '~/composables/useMotion'
import { artExtras, partArt } from './partArt'

const props = withDefaults(defineProps<{ items: TrayItem[]; highlight?: number[] }>(), { highlight: () => [] })
const { t, locale } = useI18n()
const { reduced } = useMotion()

// Value tag so kids can tell items apart ("3 V", "330 Ω", "1 kΩ"); numbers follow the UI language.
function value(item: TrayItem): string | null {
  const fmt = (n: number) => new Intl.NumberFormat(locale.value === 'en' ? 'en' : 'es-419', { maximumFractionDigits: 1 }).format(n)
  const p = item.params ?? {}
  if (item.kind === 'battery' && p.voltage) return t('units.volts', { value: fmt(p.voltage) })
  if (item.kind === 'resistor' && p.ohms) return p.ohms >= 1000 ? t('units.kohms', { value: fmt(p.ohms / 1000) }) : t('units.ohms', { value: fmt(p.ohms) })
  return null
}
function label(item: TrayItem) {
  const v = value(item) ?? (item.kind === 'led' && item.params?.color ? t(`colors.${item.params.color}`) : null)
  return v ? `${t(`parts.${item.kind}`)}, ${v}` : t(`parts.${item.kind}`)
}
// Free play offers every part: past this many items the tray turns compact (icon + value tag; the
// name stays in the aria-label) and wraps onto a second row on narrow screens.
const COMPACT_OVER = 6
const compact = computed(() => props.items.length > COMPACT_OVER)
const emit = defineEmits<{ drop: [item: TrayItem, cx: number, cy: number]; pick: [item: TrayItem] }>()

const THRESHOLD = 6
// Static class names so Tailwind can see them.
const border = { battery: 'border-lime', switch: 'border-cyan', button: 'border-cyan', lamp: 'border-magenta', led: 'border-magenta', resistor: 'border-yellow' }

const root = ref<HTMLElement | null>(null)
const ghost = ref<{ item: TrayItem; x: number; y: number } | null>(null)
let drag: { item: TrayItem; sx: number; sy: number; moved: boolean } | null = null
let suppressClick = false

function inside(cx: number, cy: number) {
  const r = root.value?.getBoundingClientRect()
  return !!r && r.width > 0 && r.height > 0 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom
}

function onDown(e: PointerEvent, item: TrayItem) {
  drag = { item, sx: e.clientX, sy: e.clientY, moved: false }
  try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId) } catch { /* synthetic pointer */ }
}
function onMove(e: PointerEvent) {
  if (!drag) return
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > THRESHOLD) drag.moved = true
  if (drag.moved) ghost.value = { item: drag.item, x: e.clientX, y: e.clientY }
}
function end(e: PointerEvent, cancelled: boolean) {
  const d = drag
  drag = null
  ghost.value = null
  if (!d?.moved) return
  suppressClick = true
  setTimeout(() => { suppressClick = false }, 0)
  if (!cancelled && !inside(e.clientX, e.clientY)) emit('drop', d.item, e.clientX, e.clientY)
}
function onClick(item: TrayItem) {
  if (!suppressClick) emit('pick', item)
}
</script>

<template>
  <div ref="root" role="toolbar" :aria-label="$t('tray.label')" :data-compact="compact ? 'true' : undefined"
    class="flex shrink-0 flex-wrap items-center justify-center border-t-2 border-night-2 bg-panel/90 py-2"
    :class="compact ? 'gap-x-1 gap-y-2.5 px-2 pt-3' : 'gap-3 px-3'">
    <button
      v-for="(item, i) in items"
      :key="i"
      type="button"
      :data-tray-item="item.kind"
      :data-highlight="props.highlight.includes(i) ? 'true' : undefined"
      :aria-label="label(item)"
      class="relative flex touch-none select-none flex-col items-center justify-center rounded-2xl border-2 bg-night text-xs font-bold focus-visible:outline-3 focus-visible:outline-white"
      :class="[border[item.kind], compact ? 'min-h-12 min-w-12 px-0.5' : 'min-h-14 min-w-14 px-2 py-1']"
      @pointerdown="onDown($event, item)"
      @pointermove="onMove"
      @pointerup="end($event, false)"
      @pointercancel="end($event, true)"
      @click="onClick(item)"
    >
      <svg viewBox="-60 -66 120 132" :class="compact ? 'h-9 w-10' : 'h-9 w-12'" aria-hidden="true">
        <component :is="partArt[item.kind]" :lit="0" :closed="false" v-bind="artExtras(item.kind, item.params)" />
      </svg>
      <span v-if="!compact">{{ $t(`parts.${item.kind}`) }}</span>
      <span
        v-if="value(item)" data-value
        class="absolute -right-2 -top-2 rounded-full bg-yellow px-1.5 text-[11px] font-extrabold leading-4 text-night"
      >{{ value(item) }}</span>
      <span
        v-if="props.highlight.includes(i)" aria-hidden="true"
        class="pointer-events-none absolute -inset-1.5 rounded-[1.2rem] border-4 border-white shadow-[0_0_16px_4px_rgba(255,255,255,0.55)]"
        :class="reduced ? '' : 'tray-ring'"
      />
    </button>
    <div
      v-if="ghost"
      class="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 scale-110 opacity-90"
      :style="{ left: `${ghost.x}px`, top: `${ghost.y}px` }"
    >
      <svg viewBox="-60 -66 120 132" class="h-16 w-20" aria-hidden="true">
        <component :is="partArt[ghost.item.kind]" :lit="0" :closed="false" v-bind="artExtras(ghost.item.kind, ghost.item.params)" />
      </svg>
    </div>
  </div>
</template>

<style scoped>
/* Hint ring: a soft breathing glow (opacity only). Reduced motion: the ring stays static. */
.tray-ring { animation: tray-ring 1.4s ease-in-out infinite; }
@keyframes tray-ring { 50% { opacity: 0.35; } }
</style>
