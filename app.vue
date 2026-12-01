<script setup lang="ts">
import { NuxtPage } from '#components'
</script>

<template>
  <div class="min-h-screen font-sans text-white">
    <h1 class="text-lime">{{ $t('app.title') }}</h1>
    <NuxtPage />
  </div>
</template>
