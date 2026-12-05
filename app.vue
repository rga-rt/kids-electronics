<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useHead } from '#imports'
import { NuxtPage, NuxtPwaManifest } from '#components'
import { useProfilesStore } from '~/stores/profiles'

const { locale } = useI18n()
const profiles = useProfilesStore()
// <html lang> follows the UI language (Latin American Spanish or English) and updates on a switch.
useHead({ title: 'Chispa', htmlAttrs: { lang: computed(() => (locale.value === 'en' ? 'en' : 'es-419')) } })
</script>

<template>
  <div class="min-h-screen font-sans text-white">
    <NuxtPwaManifest />
    <h1 class="sr-only">{{ $t('app.title') }}</h1>
    <!-- While an older Chispa tab holds the database, every page waits for storage behind this message. -->
    <div :inert="profiles.blocked || undefined">
      <NuxtPage />
    </div>
    <div
      v-if="profiles.blocked"
      data-blocked
      role="alert"
      class="fixed inset-0 z-[100] grid place-items-center bg-night px-6"
    >
      <div class="max-w-md text-center">
        <h2 class="text-3xl font-extrabold text-yellow">{{ $t('storage.blockedTitle') }}</h2>
        <p class="mt-4 text-xl font-bold">{{ $t('storage.blocked') }}</p>
        <p class="mt-3 text-lg text-white/80">{{ $t('storage.blockedWait') }}</p>
      </div>
    </div>
  </div>
</template>
