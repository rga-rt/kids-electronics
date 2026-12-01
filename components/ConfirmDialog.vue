<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'

defineProps<{ title: string; body: string; confirmLabel: string; cancelLabel: string }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const cancelBtn = ref<HTMLButtonElement | null>(null)
onMounted(() => nextTick(() => cancelBtn.value?.focus()))
</script>

<template>
  <div class="fixed inset-0 z-50 grid place-items-center bg-night/80 p-4" @click.self="emit('cancel')" @keydown.esc="emit('cancel')">
    <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" class="w-full max-w-sm rounded-3xl border-2 border-magenta bg-panel p-5 shadow-2xl">
      <h2 id="confirm-title" class="text-2xl font-extrabold">{{ title }}</h2>
      <p class="mt-1 leading-snug text-white/80">{{ body }}</p>
      <div class="mt-5 flex gap-3">
        <button
          ref="cancelBtn"
          type="button"
          class="min-h-12 flex-1 rounded-2xl border-2 border-white/30 px-4 text-lg font-bold focus-visible:outline-3 focus-visible:outline-white"
          @click="emit('cancel')"
        >{{ cancelLabel }}</button>
        <button
          type="button"
          data-testid="remove-confirm"
          class="min-h-12 flex-1 rounded-2xl bg-magenta px-4 text-lg font-extrabold text-night focus-visible:outline-3 focus-visible:outline-white"
          @click="emit('confirm')"
        >{{ confirmLabel }}</button>
      </div>
    </div>
  </div>
</template>
