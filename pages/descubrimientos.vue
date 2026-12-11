<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import TopBar from '~/components/TopBar.vue'
import NotSavedNotice from '~/components/NotSavedNotice.vue'
import BackButton from '~/components/BackButton.vue'
import DiscoveryIcon from '~/components/discover/DiscoveryIcon.vue'
import { DISCOVERIES, DISCOVERY_COUNT } from '~/content/discoveries'
import { localized } from '~/lib/locale'
import { useProfilesStore } from '~/stores/profiles'

// The album is read-only: it shows what the kid found and a riddle for the rest. A badge not found yet
// never puts its name (or icon) on the page.
const { t, locale } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()

const cards = computed(() => DISCOVERIES.map((d) => ({ d, found: profiles.found.has(d.id) })))

onMounted(async () => {
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) await router.replace('/')
})
</script>

<template>
  <div v-if="profiles.loaded && profiles.active" class="flex h-dvh flex-col overflow-hidden">
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name">
      <BackButton @back="router.push('/mapa')" />
    </TopBar>
    <NotSavedNotice v-if="!profiles.storageOk" />
    <main class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-6 pt-2">
      <div class="flex flex-wrap items-baseline gap-x-3">
        <h2 class="text-3xl font-extrabold leading-tight text-lime">{{ t('album.title') }}</h2>
        <p data-album-count class="text-2xl font-extrabold text-yellow">{{ t('album.count', { n: profiles.found.size, total: DISCOVERY_COUNT }) }}</p>
      </div>
      <p class="mb-3 text-lg text-mist">{{ t('album.hint') }}</p>
      <ul :aria-label="t('album.list')" class="grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
        <li
          v-for="{ d, found } in cards"
          :key="d.id"
          :data-discovery="d.id"
          :data-found="found ? 'true' : 'false'"
          class="flex min-h-24 items-center gap-3 rounded-2xl border-2 p-3"
          :class="found ? 'border-yellow/60 bg-panel' : 'border-edge bg-night-3'"
        >
          <template v-if="found">
            <DiscoveryIcon :id="d.id" class="size-14 shrink-0" />
            <div class="min-w-0">
              <h3 class="text-xl font-extrabold text-yellow">{{ localized(d.name, locale) }}</h3>
              <p class="text-lg leading-snug text-mist">{{ localized(d.found, locale) }}</p>
              <p class="sr-only">{{ t('album.found') }}</p>
            </div>
          </template>
          <template v-else>
            <span aria-hidden="true" class="grid size-14 shrink-0 place-items-center rounded-full border-2 border-dashed border-edge text-3xl font-extrabold text-lilac">?</span>
            <div class="min-w-0">
              <p class="text-lg leading-snug text-mist">{{ localized(d.riddle, locale) }}</p>
              <p class="sr-only">{{ t('album.missing') }}</p>
            </div>
          </template>
        </li>
      </ul>
    </main>
  </div>
</template>
