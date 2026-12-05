<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { vTap } from '~/lib/tap'

// The lime "new circuit" button of the Taller libre's header and of Mis circuitos. Each place gives it its
// layout classes and visible label; screen readers hear the full name in both.
defineProps<{ iconClass: string }>()
const emit = defineEmits<{ new: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    data-action="new-circuit"
    :aria-label="t('sandbox.new')"
    class="bg-lime text-night shadow-[0_4px_0_var(--lime-deep)]"
    v-tap="() => emit('new')"
  >
    <svg viewBox="0 0 24 24" :class="iconClass" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    <slot />
  </button>
</template>
