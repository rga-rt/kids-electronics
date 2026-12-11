<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineEmits<{ yes: []; no: [] }>()
const { t } = useI18n()
const button = 'flex min-h-12 w-full items-center justify-center rounded-2xl px-4 py-2 text-center text-lg font-extrabold shadow-[0_4px_0_var(--edge)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto'
</script>

<template>
  <section
    role="region"
    :aria-label="t('map.skip.title')"
    data-skip-offer
    class="mx-auto mb-4 w-full max-w-md rounded-2xl border-2 border-cyan bg-panel p-4 shadow-[0_4px_0_var(--edge)] min-[900px]:max-w-3xl"
  >
    <h3 class="text-xl font-extrabold text-cyan">{{ t('map.skip.title') }}</h3>
    <p class="mt-1 text-lg text-white">{{ t('map.skip.body') }}</p>
    <div class="mt-3 flex flex-col gap-2 sm:flex-row">
      <button type="button" data-skip="yes" :class="[button, 'bg-lime text-night']" @click="$emit('yes')">{{ t('map.skip.yes') }}</button>
      <button type="button" data-skip="no" :class="[button, 'border-2 border-edge bg-night text-white']" @click="$emit('no')">{{ t('map.skip.no') }}</button>
    </div>
  </section>
</template>
