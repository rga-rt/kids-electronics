<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Phase } from '~/composables/useProjectPlayer'
import { vTap } from '~/lib/tap'

// The project's words: intro, the guided steps (done ones ticked), the challenge goal, or (once it's
// met) what the kid learned and an invitation to keep playing with every part.
// Wide screens: a side column. Phones (< 760 px): a compact strip above the canvas.
const props = defineProps<{
  phase: Phase
  step: number
  order: number
  title: string
  intro: string
  steps: string[]
  goal: string
  hintsShown: number
  learned: string
}>()
const emit = defineEmits<{ start: []; hint: [] }>()
const { t } = useI18n()
const total = computed(() => props.steps.length)

// When the step or phase changes, the old text/button is gone: move focus to the new text so it is
// never dropped on <body>. (In the done phase the banner decides; the kid may be busy on the canvas.)
const root = ref<HTMLElement | null>(null)
watch(
  () => [props.phase, props.step],
  () => { root.value?.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true }) },
  { flush: 'post' },
)
</script>

<template>
  <aside ref="root" class="flex shrink-0 flex-col gap-3 overflow-y-auto px-4 pb-3 min-[760px]:w-80 min-[760px]:pb-4 min-[760px]:pr-2" data-player-panel>
    <template v-if="phase === 'intro'">
      <p class="text-sm font-extrabold uppercase tracking-widest text-cyan">{{ t('play.project', { n: order }) }}</p>
      <h3 class="text-3xl font-extrabold leading-tight text-yellow min-[760px]:text-4xl">{{ title }}</h3>
      <p class="text-lg leading-snug text-white">{{ intro }}</p>
      <button
        type="button"
        data-action="start"
        class="mt-1 min-h-14 rounded-2xl bg-lime px-6 text-2xl font-extrabold text-night shadow-[0_5px_0_var(--lime-deep)] transition-transform duration-150 active:translate-y-1 active:shadow-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
        v-tap="() => emit('start')"
      >{{ t('play.start') }}</button>
    </template>

    <template v-else-if="phase === 'guided'">
      <div class="flex items-center justify-between gap-2">
        <p class="text-sm font-extrabold uppercase tracking-widest text-cyan">{{ t('play.step', { n: step + 1, total }) }}</p>
        <span class="flex gap-1.5" aria-hidden="true">
          <span
            v-for="(_, i) in steps" :key="i"
            class="h-2.5 rounded-full transition-[width,background-color] duration-300"
            :class="i < step ? 'w-2.5 bg-lime' : i === step ? 'w-6 bg-yellow' : 'w-2.5 bg-edge'"
          />
        </span>
      </div>
      <ol class="flex flex-col gap-2">
        <li
          v-for="(s, i) in steps" :key="i"
          class="rounded-2xl border-2 px-3 py-2 leading-snug"
          :class="[
            i === step ? 'border-yellow bg-panel text-xl font-bold text-white outline-none focus-visible:outline-3 focus-visible:outline-white' : i < step ? 'hidden border-transparent text-base text-mist/70 line-through decoration-lime/60 min-[760px]:block' : 'hidden border-transparent text-base text-mist/50 min-[760px]:block',
          ]"
          :aria-current="i === step ? 'step' : undefined"
          :data-focus="i === step ? '' : undefined"
          :tabindex="i === step ? -1 : undefined"
        >
          <span v-if="i < step" class="mr-1 text-lime no-underline" aria-hidden="true">✓</span>{{ s }}
        </li>
      </ol>
    </template>

    <template v-else-if="phase === 'challenge'">
      <p class="text-sm font-extrabold uppercase tracking-widest text-magenta">{{ t('play.challenge') }}</p>
      <p data-focus tabindex="-1" class="rounded-2xl border-2 border-magenta bg-panel outline-none px-3 py-2 text-xl font-bold leading-snug text-white shadow-[0_0_24px_-6px_rgba(255,79,216,0.6)]">{{ goal }}</p>
      <button
        v-if="hintsShown > 0"
        type="button"
        data-action="show-hint"
        class="flex min-h-12 items-center gap-2 self-start rounded-2xl border-2 border-yellow px-4 text-lg font-bold text-yellow focus-visible:outline-3 focus-visible:outline-white"
        v-tap="() => emit('hint')"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" fill="currentColor" fill-opacity=".25" />
        </svg>
        {{ t('play.showHint') }}
      </button>
    </template>

    <template v-else-if="phase === 'done'">
      <p class="hidden text-sm font-extrabold uppercase tracking-widest text-lime min-[760px]:block">{{ t('play.challenge') }}</p>
      <p class="hidden rounded-2xl border-2 border-lime/60 px-3 py-2 text-base font-bold leading-snug text-mist min-[760px]:block">
        <span class="mr-1 text-lime" aria-hidden="true">✓</span>{{ goal }}
      </p>
      <div class="rounded-2xl bg-night/70 px-3 py-2" data-learned>
        <p class="text-sm font-extrabold uppercase tracking-wide text-cyan">{{ t('play.learned') }}</p>
        <p class="text-base leading-snug text-white min-[760px]:text-lg">{{ learned }}</p>
      </div>
      <p class="text-base font-bold leading-snug text-yellow" data-free-play>{{ t('play.freePlay') }}</p>
    </template>
  </aside>
</template>
