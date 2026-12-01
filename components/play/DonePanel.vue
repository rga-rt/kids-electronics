<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import type { AvatarId } from '~/components/avatars/avatars'
import SparkBurst from '~/components/celebrate/SparkBurst.vue'
import StarRow from '~/components/celebrate/StarRow.vue'

// Project complete: sparks + stars + cheer for ~1.2 s; a tap anywhere skips straight to the buttons.
const props = defineProps<{ name: string; avatar: AvatarId; stars: number; learned: string; hasNext: boolean; muted: boolean; reduced: boolean }>()
const emit = defineEmits<{ next: []; map: []; again: [] }>()
const { t } = useI18n()

const CELEBRATION_MS = 1200
const ready = ref(false)
const skipped = ref(false)
const sparks = ref(true)
const heading = ref<HTMLElement | null>(null)
const actions = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null

function finish() {
  if (ready.value) return
  if (timer) clearTimeout(timer)
  timer = null
  skipped.value = true
  sparks.value = false
  ready.value = true
  window.removeEventListener('pointerdown', finish, true)
  // The actions just appeared: put focus on the first one.
  void nextTick(() => actions.value?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }))
}
onMounted(() => {
  heading.value?.focus({ preventScroll: true })
  timer = setTimeout(finish, CELEBRATION_MS)
  window.addEventListener('pointerdown', finish, true)
})
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  window.removeEventListener('pointerdown', finish, true)
})

const btn = 'min-h-12 rounded-2xl px-5 text-lg font-extrabold transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white'
</script>

<template>
  <div class="pointer-events-none absolute inset-0 z-40 grid place-items-center bg-night/55 p-3" data-done>
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="done-title"
      class="pointer-events-auto relative flex w-full max-w-md flex-col items-center gap-2 rounded-[2rem] border-2 border-lime/70 bg-panel px-6 pb-5 pt-3 text-center shadow-[0_0_60px_-10px_rgba(182,255,59,0.5)]">
      <div class="-mt-16 size-28"><AvatarArt :id="avatar" reaction="cheer" /></div>
      <h3 id="done-title" ref="heading" tabindex="-1" class="text-3xl outline-none font-extrabold leading-tight text-lime">{{ t('play.doneTitle', { name }) }}</h3>
      <StarRow :stars="stars" :muted="muted" :reduced="reduced" :skip="skipped" />
      <div class="w-full rounded-2xl bg-night/70 px-4 py-2 text-left">
        <p class="text-sm font-extrabold uppercase tracking-wide text-cyan">{{ t('play.learned') }}</p>
        <p class="text-lg leading-snug text-white">{{ learned }}</p>
      </div>
      <div ref="actions" class="mt-1 flex min-h-12 w-full flex-wrap items-center justify-center gap-2">
        <template v-if="ready">
          <button v-if="hasNext" type="button" data-action="next" :class="btn" class="bg-lime text-night shadow-[0_4px_0_var(--lime-deep)]" @click="emit('next')">
            {{ t('play.next') }}
          </button>
          <button type="button" data-action="map" :class="btn" class="border-2 border-cyan bg-night text-cyan" @click="emit('map')">
            {{ t('play.map') }}
          </button>
          <button type="button" data-action="again" :class="btn" class="text-mist underline-offset-4 hover:underline" @click="emit('again')">
            {{ t('play.again') }}
          </button>
        </template>
        <p v-else class="text-base text-mist">{{ t('play.skip') }}</p>
      </div>
    </section>
    <SparkBurst v-if="sparks" :reduced="props.reduced" class="z-10" />
  </div>
</template>
