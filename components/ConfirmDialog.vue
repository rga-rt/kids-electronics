<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { vTap } from '~/lib/tap'

defineProps<{ title: string; body: string; confirmLabel: string; cancelLabel: string }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const cancelBtn = ref<HTMLButtonElement | null>(null)
let trigger: HTMLElement | null = null

// A native modal <dialog> makes the page behind it inert, traps focus and handles Escape from anywhere.
onMounted(() => {
  trigger = document.activeElement as HTMLElement | null
  const d = dialog.value
  if (d && typeof d.showModal === 'function') d.showModal()
  else d?.setAttribute('open', '')
  cancelBtn.value?.focus()
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  const d = dialog.value
  if (d?.open && typeof d.close === 'function') d.close()
  if (trigger?.isConnected) trigger.focus()
})

// Fallback for browsers/environments without native modal behaviour.
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('cancel')
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="confirm-title"
    class="m-auto w-full max-w-sm rounded-3xl border-2 border-magenta bg-panel p-0 text-white shadow-2xl backdrop:bg-night/80"
    @cancel.prevent="emit('cancel')"
    @click.self="emit('cancel')"
  >
    <div role="document" class="p-5">
      <h2 id="confirm-title" class="text-2xl font-extrabold">{{ title }}</h2>
      <p class="mt-1 leading-snug text-white/80">{{ body }}</p>
      <div class="mt-5 flex gap-3">
        <button
          ref="cancelBtn"
          type="button"
          class="min-h-12 flex-1 rounded-2xl border-2 border-white/30 px-4 text-lg font-bold focus-visible:outline-3 focus-visible:outline-white"
          v-tap="() => emit('cancel')"
        >{{ cancelLabel }}</button>
        <button
          type="button"
          data-testid="remove-confirm"
          class="min-h-12 flex-1 rounded-2xl bg-magenta px-4 text-lg font-extrabold text-night focus-visible:outline-3 focus-visible:outline-white"
          v-tap="() => emit('confirm')"
        >{{ confirmLabel }}</button>
      </div>
    </div>
  </dialog>
</template>
