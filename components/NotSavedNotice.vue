<script setup lang="ts">
import { useI18n } from 'vue-i18n'

// The slim "your progress will not be saved" line under the top bar.
const { t } = useI18n()
</script>

<template>
  <p data-notice="not-saved" role="status" class="mx-2 mb-1.5 rounded-2xl bg-panel px-3 py-1 text-center text-sm font-bold text-yellow">{{ t('storage.notSaved') }}</p>
</template>
