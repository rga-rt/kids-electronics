<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmDialog from '~/components/ConfirmDialog.vue'
import CircuitThumb from './CircuitThumb.vue'
import { vTap } from '~/lib/tap'
import type { SavedCircuit } from '~/lib/storage'

// "Mis circuitos": a sheet that slides up over the Taller libre (reduced motion: it fades). Each circuit
// shows a picture drawn from its doc, its name and when it last changed. Tap to open; rename in place;
// delete only after the ConfirmDialog. Escape or the backdrop closes it, and focus goes back where it was.
const props = defineProps<{ circuits: SavedCircuit[]; currentId: string | null; reduced: boolean }>()
const emit = defineEmits<{ close: []; open: [id: string]; new: []; rename: [id: string, name: string]; remove: [id: string] }>()
const { t, locale } = useI18n()

const heading = ref<HTMLElement | null>(null)
const renaming = ref<string | null>(null)
const draft = ref('')
const input = ref<HTMLInputElement | null>(null)
const removing = ref<SavedCircuit | null>(null)
let trigger: HTMLElement | null = null

onMounted(() => {
  trigger = document.activeElement as HTMLElement | null
  heading.value?.focus({ preventScroll: true })
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  if (trigger?.isConnected) trigger.focus({ preventScroll: true })
})
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || removing.value) return
  e.preventDefault()
  if (renaming.value) renaming.value = null
  else emit('close')
}

const when = (ms: number) =>
  new Intl.DateTimeFormat(locale.value === 'en' ? 'en' : 'es-419', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(ms)

async function startRename(c: SavedCircuit) {
  renaming.value = c.id
  draft.value = c.name
  await nextTick()
  input.value?.focus()
  input.value?.select()
}
function finishRename() {
  const id = renaming.value
  if (!id) return
  renaming.value = null
  emit('rename', id, draft.value)
}
function confirmRemove() {
  const c = removing.value
  removing.value = null
  if (c) emit('remove', c.id)
}

const round = 'grid size-11 shrink-0 place-items-center rounded-full border-2 border-edge bg-night/85 text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white'
</script>

<template>
  <div class="fixed inset-0 z-40 flex items-end justify-center" data-sheet="circuits">
    <Transition appear enter-from-class="opacity-0" enter-active-class="transition-opacity duration-200">
      <div class="absolute inset-0 bg-night/75" aria-hidden="true" @click="emit('close')" />
    </Transition>
    <Transition
      appear
      :enter-from-class="reduced ? 'opacity-0' : 'translate-y-full'"
      :enter-active-class="reduced ? 'transition-opacity duration-200' : 'transition-transform duration-300 ease-out'"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="circuits-title"
        class="relative flex max-h-[88dvh] w-full max-w-4xl flex-col rounded-t-[2rem] border-2 border-b-0 border-edge bg-panel shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.7)]"
      >
        <div class="mx-auto mt-2 h-1.5 w-12 rounded-full bg-edge" aria-hidden="true" />
        <header class="flex items-center gap-2 px-4 pb-3 pt-2 sm:px-5">
          <h2 id="circuits-title" ref="heading" tabindex="-1" class="min-w-0 flex-1 truncate text-2xl font-extrabold text-yellow outline-none">{{ t('sandbox.myCircuits') }}</h2>
          <button
            type="button"
            data-action="new-circuit"
            :aria-label="t('sandbox.new')"
            class="flex min-h-12 shrink-0 items-center gap-1.5 rounded-2xl bg-lime px-4 text-base font-extrabold text-night shadow-[0_4px_0_var(--lime-deep)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
            v-tap="() => emit('new')"
          >
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            <span class="max-[479px]:hidden">{{ t('sandbox.new') }}</span>
            <span class="min-[480px]:hidden">{{ t('sandbox.newShort') }}</span>
          </button>
          <button type="button" data-action="close-sheet" :aria-label="t('sandbox.close')" :class="round" class="size-12 text-2xl leading-none" v-tap="() => emit('close')">×</button>
        </header>
        <ul class="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto overscroll-contain px-4 pb-5 sm:grid-cols-3 sm:px-5 lg:grid-cols-4">
          <li
            v-for="c in props.circuits"
            :key="c.id"
            :data-circuit-item="c.id"
            :data-current="c.id === currentId ? 'true' : undefined"
            class="relative flex flex-col rounded-3xl border-2 bg-night"
            :class="c.id === currentId ? 'border-lime shadow-[0_0_18px_-6px_var(--lime)]' : 'border-night-2'"
          >
            <button
              type="button"
              data-action="open"
              :aria-label="t('sandbox.open', { name: c.name })"
              :aria-current="c.id === currentId ? 'true' : undefined"
              class="flex flex-col gap-1 rounded-3xl p-2 text-left transition-transform duration-150 active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-white"
              v-tap="() => emit('open', c.id)"
            >
              <CircuitThumb :doc="c.doc" />
              <template v-if="renaming !== c.id">
                <span class="truncate px-1 text-lg font-extrabold leading-tight text-white">{{ c.name }}</span>
                <span class="px-1 text-sm leading-tight text-mist/80">{{ when(c.updatedAt) }}</span>
              </template>
            </button>
            <form v-if="renaming === c.id" data-rename-form class="flex items-center gap-1.5 px-2 pb-2" @submit.prevent="finishRename">
              <label :for="`rename-${c.id}`" class="sr-only">{{ t('sandbox.renameLabel') }}</label>
              <input
                :id="`rename-${c.id}`"
                :ref="(el) => (input = el as HTMLInputElement | null)"
                v-model="draft"
                data-rename-input
                type="text"
                maxlength="60"
                enterkeyhint="done"
                autocomplete="off"
                class="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-cyan bg-night-3 px-2 text-base font-bold text-white outline-none focus:border-lime"
                @keydown.esc.stop.prevent="renaming = null"
                @blur="finishRename"
              />
              <button type="submit" class="min-h-11 shrink-0 rounded-xl bg-cyan px-3 text-base font-extrabold text-night focus-visible:outline-3 focus-visible:outline-white">{{ t('sandbox.renameDone') }}</button>
            </form>
            <span
              v-if="c.id === currentId"
              class="pointer-events-none absolute left-3 top-3 rounded-full bg-lime px-2 text-xs font-extrabold leading-5 text-night"
            >{{ t('sandbox.current') }}</span>
            <div class="absolute right-3 top-3 flex gap-1">
              <button type="button" data-action="rename" :aria-label="t('sandbox.rename', { name: c.name })" :class="round" v-tap="() => startRename(c)">
                <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
              </button>
              <button type="button" data-action="delete" :aria-label="t('sandbox.delete', { name: c.name })" :class="round" class="text-magenta" v-tap="() => (removing = c)">
                <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /></svg>
              </button>
            </div>
          </li>
        </ul>
      </section>
    </Transition>
    <ConfirmDialog
      v-if="removing"
      :title="t('sandbox.deleteTitle', { name: removing.name })"
      :body="t('sandbox.deleteBody')"
      :confirm-label="t('sandbox.deleteConfirm')"
      :cancel-label="t('sandbox.cancel')"
      @confirm="confirmRemove"
      @cancel="removing = null"
    />
  </div>
</template>
