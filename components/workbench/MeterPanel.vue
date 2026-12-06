<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { METER_CARD } from '~/content/components'
import { formatReading, type Reading } from '~/lib/meter'
import { toLocale } from '~/lib/locale'

const props = defineProps<{ reading: Reading | null }>()
const emit = defineEmits<{ clear: [] }>()
const { locale, t } = useI18n()
const lang = computed(() => toLocale(locale.value))
const text = computed(() => formatReading(props.reading, locale.value))
</script>

<template>
  <section
    data-meter-panel
    :aria-label="t('meter.panel')"
    class="absolute left-2 top-2 z-[25] w-56 max-w-[60%] rounded-2xl border-2 border-yellow bg-panel p-3 text-white shadow-2xl"
  >
    <h2 class="text-sm font-extrabold uppercase tracking-wide text-yellow">{{ METER_CARD.name[lang] }}</h2>
    <p
      data-meter-reading
      role="status"
      :aria-label="t('meter.reading')"
      class="my-1 rounded-xl bg-night px-3 py-1 text-right font-mono text-3xl font-extrabold tabular-nums text-lime"
    >{{ text }}</p>
    <div class="flex gap-2">
      <button
        type="button"
        data-action="meter-clear"
        class="min-h-11 flex-1 rounded-xl border-2 border-cyan px-2 text-sm font-bold text-cyan focus-visible:outline-3 focus-visible:outline-white"
        @click="emit('clear')"
      >{{ t('meter.clear') }}</button>
    </div>
    <details data-meter-card class="mt-1 text-sm">
      <summary class="flex min-h-11 cursor-pointer items-center font-bold text-cyan focus-visible:outline-3 focus-visible:outline-white">{{ t('meter.help') }}</summary>
      <p>{{ METER_CARD.what[lang] }}</p>
      <p class="mt-1">{{ METER_CARD.does[lang] }}</p>
      <p class="mt-1 font-bold text-yellow">{{ METER_CARD.try[lang] }}</p>
      <p v-if="METER_CARD.unitsNote" class="mt-1">{{ METER_CARD.unitsNote[lang] }}</p>
    </details>
  </section>
</template>
