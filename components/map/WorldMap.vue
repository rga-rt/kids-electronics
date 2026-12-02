<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { NuxtLink } from '#components'
import type { Project } from '~/content/schema'
import type { ProjectProgress } from '~/lib/storage'
import { useMotion } from '~/composables/useMotion'
import { setZoomOrigin } from '~/lib/flight'
import { localized } from '~/lib/locale'
import { mapLayout, segmentPath, segmentPoints } from './layout'

const props = defineProps<{ projects: Project[]; progress: Record<string, ProjectProgress>; justCompleted?: string | null }>()
const { t, locale } = useI18n()
const { reduced } = useMotion()

// Narrow screens get a tall, scrolling layout; wide ones a winding left-to-right wire.
const narrow = ref(false)
let mq: MediaQueryList | null = null
const onMq = () => { narrow.value = !!mq?.matches }
onMounted(() => {
  if (typeof window.matchMedia !== 'function') return
  mq = window.matchMedia('(max-width: 759px)')
  onMq()
  mq.addEventListener?.('change', onMq)
})
onBeforeUnmount(() => mq?.removeEventListener?.('change', onMq))

const layout = computed(() => mapLayout(narrow.value))
const stars = (id: string) => props.progress[id]?.stars ?? 0
const completed = (id: string) => stars(id) >= 2
const recommended = computed(() => props.projects.find((p) => stars(p.id) < 2)?.id ?? null)
const title = (p: Project) => localized(p.title, locale.value)
const segments = computed(() =>
  props.projects.slice(0, -1).map((p, i) => ({ d: segmentPath(layout.value, i), lit: completed(p.id) })),
)
const pos = (i: number) => {
  const pt = layout.value.nodes[i]!
  return { left: `${(pt.x / layout.value.w) * 100}%`, top: `${(pt.y / layout.value.h) * 100}%` }
}

// After a completion, a pulse of current runs along the wire to the next node (transform only).
const pulseFrom = computed(() => {
  const i = props.projects.findIndex((p) => p.id === props.justCompleted)
  return !reduced.value && i >= 0 && i < props.projects.length - 1 ? i : -1
})
const showPulse = ref(true)
const pulse = ref<SVGGElement | null>(null)
let pulseTimer: ReturnType<typeof setTimeout> | null = null
onMounted(async () => {
  if (pulseFrom.value < 0) return
  await nextTick()
  const pts = segmentPoints(layout.value, pulseFrom.value, 16)
  pulse.value?.animate?.(pts.map((p) => ({ transform: `translate(${p.x}px, ${p.y}px)` })), { duration: 1000, easing: 'ease-in-out', fill: 'forwards' })
  pulseTimer = setTimeout(() => { showPulse.value = false }, 1100)
})
onBeforeUnmount(() => { if (pulseTimer) clearTimeout(pulseTimer) })

function remember(e: MouseEvent) {
  const disc = (e.currentTarget as HTMLElement).querySelector('[data-disc]')
  setZoomOrigin(disc?.getBoundingClientRect() ?? null)
}
</script>

<template>
  <div
    class="relative mx-auto"
    :class="narrow ? 'w-full max-w-md' : ''"
    :style="narrow ? { aspectRatio: `${layout.w} / ${layout.h}` } : { aspectRatio: `${layout.w} / ${layout.h}`, width: 'min(100%, calc((100dvh - 7.5rem) * 2))' }"
  >
    <svg :viewBox="`0 0 ${layout.w} ${layout.h}`" class="absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <defs>
        <filter id="map-neon" filterUnits="userSpaceOnUse" x="-100" y="-100" :width="layout.w + 200" :height="layout.h + 200">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <path
        v-for="(s, i) in segments" :key="`halo${i}`" :d="s.d" fill="none" stroke="var(--cyan)" stroke-width="6"
        stroke-linecap="round" opacity=".14" filter="url(#map-neon)"
      />
      <path
        v-for="(s, i) in segments" :key="`base${i}`" :d="s.d" fill="none" stroke="var(--edge)" stroke-width="10"
        stroke-linecap="round" stroke-dasharray="2 18" opacity=".7"
      />
      <path
        v-for="(s, i) in segments" v-show="s.lit" :key="`lit${i}`" :d="s.d" fill="none" stroke="var(--cyan)" stroke-width="9"
        stroke-linecap="round" filter="url(#map-neon)" data-lit-segment
      />
      <g v-if="pulseFrom >= 0 && showPulse" ref="pulse" data-path-pulse :style="{ transform: `translate(${layout.nodes[pulseFrom]!.x}px, ${layout.nodes[pulseFrom]!.y}px)` }">
        <circle r="22" fill="var(--cyan)" opacity=".35" filter="url(#map-neon)" />
        <circle r="10" fill="#fff" filter="url(#map-neon)" />
      </g>
    </svg>

    <NuxtLink
      v-for="(p, i) in projects"
      :key="p.id"
      :to="`/proyecto/${p.id}`"
      :data-node="p.id"
      :data-stars="stars(p.id)"
      :data-recommended="recommended === p.id ? 'true' : undefined"
      :aria-label="`${t('map.node', { n: i + 1, title: title(p) })}. ${t('map.starsOf', { n: stars(p.id) })}`"
      class="group absolute flex w-36 -translate-x-1/2 -translate-y-[44px] flex-col items-center gap-1 rounded-3xl text-center outline-none sm:w-40"
      :style="pos(i)"
      @click="remember"
    >
      <span v-if="recommended === p.id" class="absolute -top-9 whitespace-nowrap rounded-full bg-yellow px-3 text-sm font-extrabold leading-7 text-night">
        {{ t('map.next') }}
      </span>
      <span class="relative grid size-[88px] place-items-center">
        <template v-if="recommended === p.id">
          <span data-static-highlight class="absolute inset-[-10px] rounded-full border-4 border-yellow/70" />
          <span v-if="!reduced" class="node-pulse absolute inset-[-10px] rounded-full border-4 border-yellow" />
        </template>
        <span
          data-disc
          class="grid size-full place-items-center rounded-full border-4 bg-panel text-4xl font-extrabold transition-transform duration-150 group-hover:scale-105 group-active:scale-95 group-focus-visible:outline-3 group-focus-visible:outline-offset-4 group-focus-visible:outline-white"
          :class="completed(p.id)
            ? 'border-lime text-lime shadow-[0_0_28px_6px_rgba(182,255,59,0.45),inset_0_-12px_24px_-8px_rgba(182,255,59,0.45)]'
            : recommended === p.id
              ? 'border-yellow text-yellow shadow-[0_0_22px_4px_rgba(255,225,77,0.35),inset_0_-12px_24px_-8px_rgba(255,225,77,0.35)]'
              : 'border-edge text-mist shadow-[inset_0_-12px_24px_-8px_rgba(62,230,255,0.25)]'"
        >{{ i + 1 }}</span>
      </span>
      <span class="mt-2 flex gap-0.5" aria-hidden="true">
        <svg v-for="n in 3" :key="n" viewBox="0 0 24 24" class="size-6" :data-star-filled="n <= stars(p.id) ? 'true' : 'false'">
          <path
            d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
            :fill="n <= stars(p.id) ? 'var(--yellow)' : 'none'" :stroke="n <= stars(p.id) ? 'var(--yellow)' : 'var(--edge)'"
            stroke-width="2" stroke-linejoin="round"
          />
        </svg>
      </span>
      <span class="line-clamp-2 text-base font-bold leading-tight text-white">{{ title(p) }}</span>
    </NuxtLink>
  </div>
</template>

<style scoped>
/* The recommended node breathes: its ring grows and fades (transform + opacity only). */
.node-pulse { animation: node-pulse 1.8s ease-out infinite; }
@keyframes node-pulse {
  0% { transform: scale(0.92); opacity: 0.9; }
  100% { transform: scale(1.35); opacity: 0; }
}
</style>
