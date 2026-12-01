<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { COMPONENT_CARDS } from '~/content/components'
import type { PlaceableKind } from '~/lib/circuit/doc'

const props = defineProps<{ kind: PlaceableKind; showUnits: boolean }>()
defineEmits<{ rotate: []; delete: []; close: [] }>()
const { locale } = useI18n()
const card = computed(() => COMPONENT_CARDS[props.kind])
const lang = computed<'es' | 'en'>(() => (locale.value === 'en' ? 'en' : 'es'))
const btn = 'min-h-12 min-w-12 rounded-2xl border-2 px-4 text-base font-bold focus-visible:outline-3 focus-visible:outline-white'
</script>

<template>
  <!-- Bottom sheet below 760 px, floating card above. -->
  <aside
    data-component-card
    class="absolute inset-x-0 bottom-0 z-20 max-h-[60%] overflow-y-auto rounded-t-3xl border-2 border-night-2 bg-panel p-4 shadow-2xl min-[760px]:inset-x-auto min-[760px]:right-4 min-[760px]:top-4 min-[760px]:bottom-auto min-[760px]:w-80 min-[760px]:rounded-3xl"
  >
    <h2 class="text-2xl font-extrabold text-lime">{{ card.name[lang] }}</h2>
    <p class="mt-2"><span class="block text-sm font-bold text-cyan">{{ $t('card.what') }}</span>{{ card.what[lang] }}</p>
    <p class="mt-2"><span class="block text-sm font-bold text-cyan">{{ $t('card.does') }}</span>{{ card.does[lang] }}</p>
    <p class="mt-2 font-bold text-yellow">{{ card.try[lang] }}</p>
    <p v-if="showUnits && card.unitsNote" class="mt-2 text-sm"><span class="block font-bold text-cyan">{{ $t('card.units') }}</span>{{ card.unitsNote[lang] }}</p>
    <div class="mt-4 flex gap-2">
      <button type="button" data-action="rotate" :class="[btn, 'border-cyan text-cyan']" @click="$emit('rotate')">{{ $t('actions.rotate') }}</button>
      <button type="button" data-action="delete" :class="[btn, 'border-magenta text-magenta']" @click="$emit('delete')">{{ $t('actions.delete') }}</button>
      <button type="button" data-action="close" :class="[btn, 'ml-auto border-night-2 text-white']" @click="$emit('close')">{{ $t('actions.close') }}</button>
    </div>
  </aside>
</template>
