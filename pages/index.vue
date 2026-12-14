<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import { AVATARS, avatarName } from '~/components/avatars/avatars'
import ConfirmDialog from '~/components/ConfirmDialog.vue'
import LanguageSwitch from '~/components/LanguageSwitch.vue'
import { setFlightOrigin } from '~/lib/flight'
import { prefersReducedMotion } from '~/lib/motion'
import { vTap } from '~/lib/tap'
import type { Profile } from '~/lib/storage'
import { useProfilesStore } from '~/stores/profiles'

const { t, locale } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()
const ready = ref(false)
const picked = ref<string | null>(null)
const removing = ref<Profile | null>(null)
const tiles = ref<Record<string, HTMLElement | null>>({})

onMounted(async () => {
  await profiles.load()
  if (profiles.profiles.length === 0) {
    await router.replace('/bienvenida')
    return
  }
  ready.value = true
})

async function pick(p: Profile) {
  if (picked.value) return
  picked.value = p.id
  await profiles.select(p.id)
  const el = tiles.value[p.id]
  if (el) setFlightOrigin(el.getBoundingClientRect())
  // Let the avatar grow for a beat, then fly to the top bar on the map.
  if (!prefersReducedMotion()) await new Promise((r) => setTimeout(r, 160))
  await router.push('/mapa')
}

async function confirmRemove() {
  const p = removing.value
  removing.value = null
  if (!p) return
  await profiles.remove(p.id)
  if (profiles.profiles.length === 0) await router.replace('/bienvenida')
}
</script>

<template>
  <main v-if="ready" class="relative mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-4 py-6">
    <div class="fixed right-3 top-3 z-10"><LanguageSwitch /></div>
    <h2 class="text-center text-3xl font-extrabold md:text-4xl">{{ t('picker.title') }}</h2>

    <ul class="mt-5 flex w-full flex-wrap justify-center gap-4">
      <li v-for="p in profiles.profiles" :key="p.id" class="relative w-36 sm:w-40">
        <button
          type="button"
          :aria-label="t('picker.play', { name: p.name })"
          class="group flex w-full flex-col items-center gap-1 rounded-3xl p-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
          v-tap="() => pick(p)"
        >
          <span
            :ref="(el) => (tiles[p.id] = el as HTMLElement | null)"
            class="grid aspect-square w-full max-w-36 place-items-center rounded-full border-4 bg-panel transition-transform duration-150 ease-out group-hover:scale-105 group-active:scale-95"
            :class="picked === p.id ? 'scale-110' : ''"
            :style="{ borderColor: AVATARS[p.avatar].color + '88', boxShadow: `inset 0 -10px 30px -10px ${AVATARS[p.avatar].color}66` }"
          >
            <span class="block size-[84%]"><AvatarArt :id="p.avatar" :reaction="picked === p.id ? 'cheer' : 'idle'" /></span>
          </span>
          <span class="max-w-full truncate text-xl font-extrabold" :style="{ color: AVATARS[p.avatar].color }">{{ p.name }}</span>
          <span class="sr-only">{{ avatarName(p.avatar, locale) }}</span>
        </button>
        <button
          type="button"
          data-remove
          :aria-label="t('picker.remove', { name: p.name })"
          class="absolute right-1 top-1 grid size-11 place-items-center rounded-full bg-night/70 text-xl font-bold text-white/80 focus-visible:outline-3 focus-visible:outline-white"
          @click="removing = p"
        >×</button>
      </li>
      <li class="w-36 sm:w-40">
        <button
          type="button"
          data-testid="new-player"
          class="flex w-full flex-col items-center gap-1 rounded-3xl p-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
          v-tap="() => router.push('/bienvenida')"
        >
          <span class="grid aspect-square w-full max-w-36 place-items-center rounded-full border-4 border-dashed border-lime/60 text-6xl font-extrabold leading-none text-lime" aria-hidden="true">+</span>
          <span class="text-xl font-extrabold text-lime">{{ t('picker.add') }}</span>
        </button>
      </li>
    </ul>

    <button
      type="button"
      data-testid="have-code"
      class="mt-4 flex min-h-12 items-center justify-center rounded-2xl px-5 text-lg font-bold text-cyan underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
      v-tap="() => router.push('/restaurar')"
    >{{ t('backup.restore.link') }}</button>

    <p v-if="!profiles.storageOk" class="mt-6 rounded-2xl bg-panel px-4 py-2 text-center text-yellow">{{ t('storage.notSaved') }}</p>

    <ConfirmDialog
      v-if="removing"
      :title="t('picker.removeTitle', { name: removing.name })"
      :body="t('picker.removeBody')"
      :confirm-label="t('picker.removeConfirm')"
      :cancel-label="t('picker.cancel')"
      @confirm="confirmRemove"
      @cancel="removing = null"
    />
  </main>
</template>
