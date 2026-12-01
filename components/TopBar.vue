<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNuxtApp } from '#imports'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import type { AvatarId, Reaction } from '~/components/avatars/avatars'
import { flip, takeFlightOrigin } from '~/lib/flight'
import { LOCALE_STORAGE_KEY } from '~/lib/locale'
import { useProfilesStore } from '~/stores/profiles'

withDefaults(defineProps<{ avatar: AvatarId; name: string; reaction?: Reaction }>(), { reaction: 'idle' })
const { t, locale } = useI18n()
const nuxtApp = useNuxtApp()
const profiles = useProfilesStore()
const target = ref<HTMLElement | null>(null)
const muted = computed(() => profiles.active?.muted === true)

onMounted(() => {
  const from = takeFlightOrigin()
  if (from && target.value) flip(target.value, from)
})

function toggleMute() {
  void profiles.setMuted(!muted.value)
}
async function switchLanguage() {
  const next = locale.value === 'en' ? 'es' : 'en'
  await (nuxtApp.$i18n as unknown as { setLocale(l: string): Promise<void> }).setLocale(next)
  try { localStorage.setItem(LOCALE_STORAGE_KEY, next) } catch { /* storage unavailable: the switch still works this session */ }
}

const control = 'grid size-12 shrink-0 place-items-center rounded-full border-2 border-edge bg-panel text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white'
</script>

<template>
  <header class="flex min-h-16 items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
    <div class="flex min-w-0 flex-1 items-center gap-3"><slot /></div>
    <slot name="actions" />
    <button
      type="button"
      data-action="mute"
      :class="control"
      :aria-pressed="muted ? 'true' : 'false'"
      :aria-label="muted ? t('topbar.unmute') : t('topbar.mute')"
      @click="toggleMute"
    >
      <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke-width="1.6" />
        <template v-if="muted"><path d="M16 9.5l5 5M21 9.5l-5 5" /></template>
        <template v-else><path d="M15.5 9a4 4 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></template>
      </svg>
    </button>
    <button
      type="button"
      data-action="language"
      :class="control"
      class="text-base font-extrabold"
      :aria-label="t('topbar.language')"
      @click="switchLanguage"
    >
      {{ t('topbar.languageCode') }}
    </button>
    <div
      ref="target"
      data-topbar-avatar
      class="grid size-14 shrink-0 place-items-center rounded-full border-4 border-yellow/50 bg-panel"
      :aria-label="t('topbar.player', { name })"
      role="img"
    >
      <div class="size-10"><AvatarArt :id="avatar" :reaction="reaction" /></div>
    </div>
  </header>
</template>
