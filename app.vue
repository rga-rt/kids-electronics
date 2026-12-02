<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useHead } from '#imports'
import { NuxtPage, NuxtPwaManifest } from '#components'

const { locale } = useI18n()
// <html lang> follows the UI language (Latin American Spanish or English) and updates on a switch.
useHead({ title: 'Chispa', htmlAttrs: { lang: computed(() => (locale.value === 'en' ? 'en' : 'es-419')) } })
</script>

<template>
  <div class="min-h-screen font-sans text-white">
    <NuxtPwaManifest />
    <h1 class="sr-only">{{ $t('app.title') }}</h1>
    <NuxtPage />
  </div>
</template>
