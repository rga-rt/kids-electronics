<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import { NuxtLink } from '#components'
import TopBar from '~/components/TopBar.vue'
import SkipOffer from '~/components/map/SkipOffer.vue'
import BackupReminder from '~/components/backup/BackupReminder.vue'
import WorldMap from '~/components/map/WorldMap.vue'
import WrenchIcon from '~/components/icons/WrenchIcon.vue'
import AlbumIcon from '~/components/icons/AlbumIcon.vue'
import { DISCOVERY_COUNT } from '~/content/discoveries'
import { WORLDS, WORLD_1_IDS } from '~/content/worlds'
import type { World1Choice } from '~/lib/storage'
import { takeLeaving, zoomOut } from '~/lib/flight'
import { isIosSafari } from '~/lib/ios'
import { reminderDismissed } from '~/lib/reminder'
import { useProfilesStore } from '~/stores/profiles'

/** The node the map points at. */
const RECOMMENDED = '[data-recommended="true"]'
const { t } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()
const root = ref<HTMLElement | null>(null)
const justCompleted = ref<string | null>(null)
const ios = ref(false)
// Taken at setup, before the map renders, so the pulse is decided on the first paint.
const leaving = takeLeaving()
if (leaving?.completed) justCompleted.value = leaving.projectId

onMounted(async () => {
  ios.value = isIosSafari()
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) {
    await router.replace('/')
    return
  }
  await nextTick()
  const map = root.value
  if (!map) return
  const node = map.querySelector(leaving ? `[data-node="${leaving.projectId}"]` : RECOMMENDED)
  // A tall map scrolls: start at the project the kid just left (where the pulse starts), or the recommended one.
  // While the skip offer is showing, stay at the top so the whole banner is on screen; answering re-centres.
  if (node && (leaving || !profiles.offerSkip)) centre(map, node)
  // Coming back from a project: zoom out of its node (reduced motion: a short fade).
  if (leaving) zoomOut(map, node?.querySelector('[data-disc]')?.getBoundingClientRect() ?? null)
})

const action = 'flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-lg font-extrabold text-night shadow-[0_4px_0_var(--edge)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white'

/** Saves the answer, then brings the node `selector` picks into view and moves focus to it: the control that was pressed is gone. */
async function answer(choice: World1Choice, selector: string) {
  await profiles.chooseWorld1(choice)
  await nextTick()
  const map = root.value
  const node = map?.querySelector<HTMLElement>(selector)
  if (!map || !node) return
  centre(map, node)
  node.focus({ preventScroll: true })
}
const firstNode = `[data-node="${[...WORLD_1_IDS][0]}"]`

/** Scrolls only `box` (never the window) so that `el` sits in its middle. */
function centre(box: HTMLElement, el: Element) {
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect()
  box.scrollTop += r.top + r.height / 2 - (b.top + b.height / 2)
}
</script>

<template>
  <div v-if="profiles.active" class="flex h-dvh flex-col overflow-hidden">
    <!-- Only the map below scrolls, so the two buttons are always on screen. Phones: they share their own row. -->
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name" class="flex-wrap">
      <h2 class="truncate text-2xl font-extrabold text-lime">{{ t('map.hello', { name: profiles.active.name }) }}</h2>
      <template #actions>
        <div class="flex shrink-0 flex-wrap gap-2 max-[767px]:order-last max-[767px]:mb-1 max-[767px]:basis-full">
          <NuxtLink
            to="/taller"
            data-action="sandbox"
            :class="[action, 'bg-cyan']"
          >
            <WrenchIcon class="size-6" />
            {{ t('map.sandbox') }}
          </NuxtLink>
          <NuxtLink
            to="/descubrimientos"
            data-action="discoveries"
            :aria-label="t('album.button', { n: profiles.found.size, total: DISCOVERY_COUNT })"
            :class="[action, 'bg-yellow']"
          >
            <AlbumIcon class="size-6" />
            {{ t('album.count', { n: profiles.found.size, total: DISCOVERY_COUNT }) }}
          </NuxtLink>
          <NuxtLink
            to="/respaldo"
            data-action="backup"
            :class="[action, 'bg-lime max-[767px]:basis-full']"
          >
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></svg>
            {{ t('backup.button') }}
          </NuxtLink>
        </div>
      </template>
    </TopBar>
    <main ref="root" class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-2">
      <SkipOffer v-if="profiles.loaded && profiles.offerSkip" @yes="answer('skip', RECOMMENDED)" @no="answer('start', RECOMMENDED)" />
      <BackupReminder v-if="profiles.loaded && ios && !reminderDismissed && profiles.needsBackupReminder(true)" />
      <WorldMap
        :worlds="WORLDS"
        :progress="profiles.progress?.projects ?? {}"
        :just-completed="justCompleted"
        :skip-world1="profiles.world1Choice === 'skip'"
        @back="answer('start', firstNode)"
      />
    </main>
  </div>
</template>
