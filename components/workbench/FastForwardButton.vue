<script setup lang="ts">
import { useId } from 'vue'
import type { FastForwardState } from '~/lib/fastForward'

defineProps<{ state: FastForwardState }>()
defineEmits<{ press: [] }>()
const hintId = useId()
</script>

<template>
  <div v-if="state !== 'hidden'" class="pointer-events-none flex flex-col items-end gap-1">
    <button
      type="button"
      data-testid="fast-forward"
      :disabled="state !== 'ready'"
      :aria-describedby="state === 'disabled-clocked' ? hintId : undefined"
      class="pointer-events-auto flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-2xl border-2 px-3 text-base font-bold focus-visible:outline-3 focus-visible:outline-white"
      :class="state === 'ready' ? 'border-yellow bg-panel text-yellow' : 'border-white/30 bg-panel text-white/50'"
      @click="$emit('press')"
    >
      <svg viewBox="0 0 24 24" class="size-6" fill="currentColor" aria-hidden="true"><path d="M4 5l8 7-8 7z" /><path d="M12 5l8 7-8 7z" /></svg>
      <span class="max-[599px]:sr-only">{{ $t('fastForward.button') }}</span>
    </button>
    <p v-if="state === 'disabled-clocked'" :id="hintId" data-fast-forward-hint class="max-w-56 max-[599px]:max-w-[7.5rem] rounded-xl bg-panel px-3 py-1 text-right text-sm font-bold text-white">
      {{ $t('fastForward.clocked') }}
    </p>
  </div>
</template>
