<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useNuxtApp } from '#imports'
import { LOCALE_STORAGE_KEY } from '~/lib/locale'

// Español ⇄ English, switchable anytime (top bar, picker, onboarding). The choice is remembered.
const { t, locale } = useI18n()
const nuxtApp = useNuxtApp()

async function switchLanguage() {
  const next = locale.value === 'en' ? 'es' : 'en'
  await (nuxtApp.$i18n as unknown as { setLocale(l: string): Promise<void> }).setLocale(next)
  try { localStorage.setItem(LOCALE_STORAGE_KEY, next) } catch { /* storage unavailable: the switch still works this session */ }
}
</script>

<template>
  <button
    type="button"
    data-action="language"
    class="grid size-12 shrink-0 place-items-center rounded-full border-2 border-edge bg-panel text-base font-extrabold text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white"
    :aria-label="t('topbar.language')"
    @click="switchLanguage"
  >
    {{ t('topbar.languageCode') }}
  </button>
</template>
