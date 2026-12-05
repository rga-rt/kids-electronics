<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { vTap } from '~/lib/tap'

// The round "back to the map" button at the left of the top bar.
const emit = defineEmits<{ back: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    data-action="back"
    :aria-label="t('topbar.back')"
    class="grid size-12 shrink-0 place-items-center rounded-full border-2 border-edge bg-panel text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white"
    v-tap="() => emit('back')"
  >
    <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
</template>
