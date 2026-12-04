<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import StarRow from '~/components/celebrate/StarRow.vue'
import { vTap } from '~/lib/tap'

// Challenge met: a small banner docked above the tray. It never blocks the workbench: the kid keeps
// building, testing and playing around it. × folds it into a pill that still offers the next project.
// Focus: the heading takes focus only when the kid isn't busy on the canvas or the tray.
// Buttons act on the finger lifting, not on Chrome's synthesized click (v-tap, see lib/tap.ts).
// Layout follows the dock's width (container queries): one row on a wide canvas; on a narrow one the
// title and the small round buttons share the first row and the two big buttons the second.
const props = defineProps<{ name: string; stars: number; hasNext: boolean; muted: boolean; reduced: boolean; busy: boolean }>()
const emit = defineEmits<{ next: []; map: []; again: []; workshop: [] }>()
const { t } = useI18n()

const collapsed = ref(false)
const heading = ref<HTMLElement | null>(null)
const root = ref<HTMLElement | null>(null)

onMounted(() => {
  const a = document.activeElement
  if (props.busy || a?.closest('[data-workbench], [data-tray-box]')) return
  heading.value?.focus({ preventScroll: true })
})
async function fold(c: boolean) {
  collapsed.value = c
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-action="${c ? 'expand' : 'collapse'}"]`)?.focus({ preventScroll: true })
}

const btn = 'min-h-12 shrink-0 rounded-2xl px-4 text-base font-extrabold leading-tight transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white'
// The next and map buttons look the same expanded and collapsed.
const nextBtn = `${btn} bg-lime text-night shadow-[0_4px_0_var(--lime-deep)]`
const mapBtn = `${btn} border-2 border-cyan bg-night text-cyan`
const workshopBtn = `${btn} flex items-center gap-1.5 bg-cyan text-night shadow-[0_4px_0_var(--edge)]`
const round = 'grid size-12 shrink-0 place-items-center rounded-full text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white'
</script>

<template>
  <Transition
    appear
    :enter-from-class="reduced ? 'opacity-0' : 'opacity-0 translate-y-4'"
    :enter-active-class="reduced ? 'transition-opacity duration-200' : 'transition-[transform,opacity] duration-300 ease-out'"
  >
    <section
      ref="root"
      data-done
      :data-collapsed="collapsed ? 'true' : 'false'"
      aria-labelledby="done-title"
      class="pointer-events-auto relative flex max-w-full items-center rounded-3xl border-2 border-lime/70 bg-panel/95 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.6),0_0_24px_-8px_rgba(182,255,59,0.55)]"
      :class="collapsed ? 'gap-1 p-1' : 'flex-wrap justify-center gap-x-3 gap-y-2 py-2 pl-4 pr-2'"
    >
      <template v-if="!collapsed">
        <div class="order-1 flex min-w-0 flex-col items-center">
          <StarRow :stars="stars" :muted="muted" :reduced="reduced" small />
          <h3 id="done-title" ref="heading" tabindex="-1" class="text-center text-xl font-extrabold leading-tight text-lime outline-none">{{ t('play.doneTitle', { name }) }}</h3>
        </div>
        <div class="order-3 flex basis-full flex-wrap items-center justify-center gap-2 @min-[40rem]:order-2 @min-[40rem]:basis-auto">
          <button v-if="hasNext" type="button" data-action="next" :class="nextBtn" v-tap="() => emit('next')">
            {{ t('play.next') }}
          </button>
          <button type="button" data-action="map" :class="mapBtn" v-tap="() => emit('map')">
            {{ t('play.map') }}
          </button>
          <button type="button" data-action="workshop" :class="workshopBtn" v-tap="() => emit('workshop')">
            <svg viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 0-5.3 5.1L4 16.8 7.2 20l5.2-5.2a4 4 0 0 0 5.1-5.3L15 12l-3-3z" /></svg>
            {{ t('play.workshop') }}
          </button>
        </div>
        <div class="order-2 flex items-center gap-1 @min-[40rem]:order-3">
          <button type="button" data-action="again" :aria-label="t('play.again')" :title="t('play.again')" :class="round" class="border-2 border-edge bg-night" v-tap="() => emit('again')">
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" /></svg>
          </button>
          <button type="button" data-action="collapse" :aria-label="t('play.collapse')" :title="t('play.collapse')" :class="round" class="text-2xl leading-none" v-tap="() => fold(true)">×</button>
        </div>
      </template>
      <template v-else>
        <h3 id="done-title" class="sr-only">{{ t('play.doneTitle', { name }) }}</h3>
        <button type="button" data-action="expand" :aria-label="t('play.expand')" class="flex min-h-12 shrink-0 items-center gap-1 rounded-2xl px-2 transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white" v-tap="() => fold(false)">
          <StarRow :stars="stars" :muted="true" :reduced="reduced" small skip />
          <svg viewBox="0 0 24 24" class="size-5 text-mist" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
        </button>
        <button v-if="hasNext" type="button" data-action="next" :class="nextBtn" v-tap="() => emit('next')">
          {{ t('play.next') }}
        </button>
        <button v-else type="button" data-action="map" :class="mapBtn" v-tap="() => emit('map')">
          {{ t('play.map') }}
        </button>
      </template>
    </section>
  </Transition>
</template>
