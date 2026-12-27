<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { NuxtLink } from '#components'
import type { Project } from '~/content/schema'
import { recommendedProject, type World } from '~/content/worlds'
import type { ProjectProgress } from '~/lib/storage'
import { useMotion } from '~/composables/useMotion'
import { useTimers } from '~/composables/useTimers'
import { setZoomOrigin } from '~/lib/flight'
import { localized } from '~/lib/locale'
import { mapLayout, segmentPath, segmentPoints, segmentWorld } from './layout'

const props = defineProps<{ worlds: World[]; progress: Record<string, ProjectProgress>; justCompleted?: string | null; skipWorld1?: boolean }>()
const emit = defineEmits<{ back: [] }>()
const { t, locale } = useI18n()
const { reduced } = useMotion()

// Narrow screens get a tall, scrolling layout; wide ones a row per world. Read right away, so the first paint
// (and the pulse and the page's scroll) already use the right one.
const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 899px)') : null
const narrow = ref(mq?.matches === true)
const onMq = () => { narrow.value = mq?.matches === true }
onMounted(() => mq?.addEventListener?.('change', onMq))
onBeforeUnmount(() => mq?.removeEventListener?.('change', onMq))

const projects = computed(() => props.worlds.flatMap((w) => w.projects))
const layout = computed(() => mapLayout(narrow.value, props.worlds.map((w) => w.projects.length)))
const stars = (id: string) => props.progress[id]?.stars ?? 0
const completed = (id: string) => stars(id) >= 2
const recommended = computed(() => recommendedProject(props.progress, props.skipWorld1 === true))
const title = (p: Project) => localized(p.title, locale.value)

// Each world glows in its own colour; the wire joining two worlds has a third.
const JOIN_WIRE = 'var(--lilac)'
const segments = computed(() =>
  projects.value.slice(0, -1).map((p, i) => {
    const { world, join } = segmentWorld(layout.value, i)
    return { d: segmentPath(layout.value, i), lit: completed(p.id), join, color: join ? JOIN_WIRE : props.worlds[world]!.tone.wire }
  }),
)
const worldBlocks = computed(() =>
  layout.value.sections.map((s, k) => {
    const { title, tone, projects } = props.worlds[k]!
    return { ...s, title, tone, nodes: projects.map((p, j) => ({ p, at: layout.value.nodes[s.start + j]! })) }
  }),
)
const pos = (pt: { x: number; y: number }) => ({ left: `${(pt.x / layout.value.w) * 100}%`, top: `${(pt.y / layout.value.h) * 100}%` })

// After a completion, a pulse of current runs along the wire to the next node (transform only).
const pulseFrom = computed(() => {
  const i = projects.value.findIndex((p) => p.id === props.justCompleted)
  return !reduced.value && i >= 0 && i < projects.value.length - 1 ? i : -1
})
const showPulse = ref(true)
const pulse = ref<SVGGElement | null>(null)
const { later } = useTimers()
onMounted(async () => {
  if (pulseFrom.value < 0) return
  await nextTick()
  const pts = segmentPoints(layout.value, pulseFrom.value, 16)
  pulse.value?.animate?.(pts.map((p) => ({ transform: `translate(${p.x}px, ${p.y}px)` })), { duration: 1000, easing: 'ease-in-out', fill: 'forwards' })
  later(1100, () => { showPulse.value = false })
})

function remember(e: MouseEvent) {
  const disc = (e.currentTarget as HTMLElement).querySelector('[data-disc]')
  setZoomOrigin(disc?.getBoundingClientRect() ?? null)
}
</script>

<template>
  <!-- Wide: sized to fit the screen's height, but never so small that the labels collide (the page then scrolls). -->
  <div
    class="relative mx-auto"
    :class="narrow ? 'w-full max-w-md' : ''"
    :style="{ aspectRatio: `${layout.w} / ${layout.h}`, width: narrow ? undefined : `min(100%, max(54rem, calc((100dvh - 5.5rem) * ${layout.w / layout.h})))` }"
  >
    <svg data-map-wires :viewBox="`0 0 ${layout.w} ${layout.h}`" class="absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <defs>
        <!-- The wires: one map-sized region (flat wires have no box to size it by), filtered once per group. -->
        <filter id="map-neon" filterUnits="userSpaceOnUse" x="-100" y="-100" :width="layout.w + 200" :height="layout.h + 200">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <!-- The moving pulse's round dots: a region around their own box, so each frame filters few pixels. -->
        <filter id="map-neon-dot" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <rect
        v-for="w in worldBlocks" :key="w.title" x="0" :y="w.top" :width="layout.w" :height="w.bottom - w.top" rx="28"
        :fill="w.tone.wire" :stroke="w.tone.wire" fill-opacity=".06" stroke-opacity=".3" stroke-width="2"
      />
      <g filter="url(#map-neon)" opacity=".18">
        <path v-for="(s, i) in segments" :key="`halo${i}`" :d="s.d" fill="none" :stroke="s.color" stroke-width="6" stroke-linecap="round" />
      </g>
      <path
        v-for="(s, i) in segments" :key="`base${i}`" :d="s.d" fill="none" stroke="var(--edge)" stroke-width="10"
        stroke-linecap="round" stroke-dasharray="2 18" opacity=".9"
      />
      <g filter="url(#map-neon)">
        <path
          v-for="(s, i) in segments" v-show="s.lit" :key="`lit${i}`" :d="s.d" fill="none" :stroke="s.color" stroke-width="9"
          stroke-linecap="round" data-lit-segment :data-join-wire="s.join ? '' : undefined"
        />
      </g>
      <g v-if="pulseFrom >= 0 && showPulse" ref="pulse" data-path-pulse :style="{ transform: `translate(${layout.nodes[pulseFrom]!.x}px, ${layout.nodes[pulseFrom]!.y}px)` }">
        <circle r="22" :fill="segments[pulseFrom]!.color" opacity=".45" filter="url(#map-neon-dot)" />
        <circle r="10" fill="#fff" filter="url(#map-neon-dot)" />
      </g>
    </svg>

    <!-- Header, then that world's nodes: the reading order a screen reader follows. -->
    <template v-for="(w, wi) in worldBlocks" :key="w.title">
      <h3
        data-world-header
        class="absolute -translate-y-1/2 whitespace-nowrap rounded-full border-2 bg-night px-4 text-base font-extrabold leading-7 tracking-wide"
        :class="[w.tone.header, narrow ? '-translate-x-1/2' : '']"
        :style="pos(w.header)"
      >{{ t(w.title) }}</h3>
      <!-- Wide: the header's left end is the anchor and its width is its text, so `ml-60` (15rem) clears the longest, "World 1: The circuit". Narrow: centred just below it. -->
      <button
        v-if="skipWorld1 && wi === 0"
        type="button"
        data-action="back-to-world-1"
        class="absolute flex min-h-12 items-center whitespace-nowrap rounded-full px-3 text-base font-bold text-cyan underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
        :class="narrow ? '-translate-x-1/2 translate-y-4' : '-translate-y-1/2 ml-60'"
        :style="pos(w.header)"
        @click="emit('back')"
      >{{ t('map.skip.back') }}</button>
      <!-- Wide: eight nodes in a row sit about 95px apart on a small tablet, so their labels wrap sooner. -->
      <NuxtLink
        v-for="{ p, at } in w.nodes"
        :key="p.id"
        :to="`/proyecto/${p.id}`"
        :data-node="p.id"
        :data-stars="stars(p.id)"
        :data-recommended="recommended === p.id ? 'true' : undefined"
        :aria-label="`${t('map.node', { world: t(w.title), n: p.order, title: title(p) })}. ${t('map.starsOf', { n: stars(p.id) })}`"
        class="group absolute flex -translate-x-1/2 flex-col items-center gap-1 rounded-3xl text-center outline-none"
        :class="narrow ? 'w-36 -translate-y-[44px] sm:w-40' : [w.nodes.length > 7 ? 'w-22' : 'w-[8.25rem]', '-translate-y-[38px]']"
        :style="pos(at)"
        @click="remember"
      >
        <span v-if="recommended === p.id" class="absolute -top-9 whitespace-nowrap rounded-full bg-yellow px-3 text-sm font-extrabold leading-7 text-night">
          {{ t('map.next') }}
        </span>
        <span class="relative grid place-items-center" :class="narrow ? 'size-[88px]' : 'size-[76px]'">
          <template v-if="recommended === p.id">
            <span data-static-highlight class="absolute inset-[-10px] rounded-full border-4 border-yellow/70" />
            <span v-if="!reduced" class="node-pulse absolute inset-[-10px] rounded-full border-4 border-yellow" />
          </template>
          <span
            data-disc
            class="grid size-full place-items-center rounded-full border-4 bg-panel font-extrabold transition-transform duration-150 group-hover:scale-105 group-active:scale-95 group-focus-visible:outline-3 group-focus-visible:outline-offset-4 group-focus-visible:outline-white"
            :class="[
              narrow ? 'text-4xl' : 'text-3xl',
              completed(p.id)
                ? 'border-lime text-lime shadow-[0_0_28px_6px_rgba(182,255,59,0.45),inset_0_-12px_24px_-8px_rgba(182,255,59,0.45)]'
                : recommended === p.id
                  ? 'border-yellow text-yellow shadow-[0_0_22px_4px_rgba(255,225,77,0.35),inset_0_-12px_24px_-8px_rgba(255,225,77,0.35)]'
                  : 'border-edge text-mist shadow-[inset_0_-12px_24px_-8px_rgba(62,230,255,0.25)]',
            ]"
          >{{ p.order }}</span>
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
        <span class="line-clamp-2 text-balance text-base font-bold leading-tight text-white">{{ title(p) }}</span>
      </NuxtLink>
    </template>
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
