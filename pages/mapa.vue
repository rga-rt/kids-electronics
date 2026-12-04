<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import { NuxtLink } from '#components'
import TopBar from '~/components/TopBar.vue'
import WorldMap from '~/components/map/WorldMap.vue'
import { WORLDS } from '~/content/worlds'
import { takeLeaving, zoomOut } from '~/lib/flight'
import { useProfilesStore } from '~/stores/profiles'

const { t } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()
const root = ref<HTMLElement | null>(null)
const justCompleted = ref<string | null>(null)
// Taken at setup, before the map renders, so the pulse is decided on the first paint.
const leaving = takeLeaving()
if (leaving?.completed) justCompleted.value = leaving.projectId

onMounted(async () => {
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) {
    await router.replace('/')
    return
  }
  await nextTick()
  const map = root.value
  if (!map) return
  const node = map.querySelector(leaving ? `[data-node="${leaving.projectId}"]` : '[data-recommended="true"]')
  // A tall map scrolls: start at the project the kid just left (where the pulse starts), or the recommended one.
  if (node) centre(map, node)
  // Coming back from a project: zoom out of its node (reduced motion: a short fade).
  if (leaving) zoomOut(map, node?.querySelector('[data-disc]')?.getBoundingClientRect() ?? null)
})

/** Scrolls only `box` (never the window) so that `el` sits in its middle. */
function centre(box: HTMLElement, el: Element) {
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect()
  box.scrollTop += r.top + r.height / 2 - (b.top + b.height / 2)
}
</script>

<template>
  <div v-if="profiles.active" class="flex h-dvh flex-col overflow-hidden">
    <!-- Only the map below scrolls, so the Taller libre button is always on screen. Phones: it takes its own row. -->
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name" class="flex-wrap">
      <h2 class="truncate text-2xl font-extrabold text-lime">{{ t('map.hello', { name: profiles.active.name }) }}</h2>
      <template #actions>
        <NuxtLink
          to="/taller"
          data-action="sandbox"
          class="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-cyan px-4 text-lg font-extrabold text-night shadow-[0_4px_0_var(--edge)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white max-[599px]:order-last max-[599px]:mb-1 max-[599px]:basis-full"
        >
          <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 0-5.3 5.1L4 16.8 7.2 20l5.2-5.2a4 4 0 0 0 5.1-5.3L15 12l-3-3z" /></svg>
          {{ t('map.sandbox') }}
        </NuxtLink>
      </template>
    </TopBar>
    <main ref="root" class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-2">
      <WorldMap :worlds="WORLDS" :progress="profiles.progress?.projects ?? {}" :just-completed="justCompleted" />
    </main>
  </div>
</template>
