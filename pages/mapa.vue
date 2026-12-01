<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import TopBar from '~/components/TopBar.vue'
import WorldMap from '~/components/map/WorldMap.vue'
import { WORLD_1 } from '~/content/world-1'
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
  // Coming back from a project: zoom out of its node (reduced motion: a short fade).
  if (leaving && root.value) {
    const disc = root.value.querySelector(`[data-node="${leaving.projectId}"] [data-disc]`)
    zoomOut(root.value, disc?.getBoundingClientRect() ?? null)
  }
})
</script>

<template>
  <div v-if="profiles.active" class="flex min-h-dvh flex-col">
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name">
      <h2 class="truncate text-2xl font-extrabold text-lime">{{ t('map.hello', { name: profiles.active.name }) }}</h2>
    </TopBar>
    <main ref="root" class="flex flex-1 flex-col items-center px-4 pb-6">
      <h3 class="mb-2 text-lg font-bold tracking-wide text-cyan">{{ t('map.title') }}</h3>
      <div class="w-full flex-1 pt-6">
        <WorldMap :projects="WORLD_1" :progress="profiles.progress?.projects ?? {}" :just-completed="justCompleted" />
      </div>
    </main>
  </div>
</template>
