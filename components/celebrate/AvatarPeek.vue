<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import type { AvatarId, Reaction } from '~/components/avatars/avatars'

// The kid's avatar peeks in from the screen edge with a speech bubble (hint, cheer, "¡Uy!").
// It slides in (reduced motion: fades) and never blocks the workbench: only its close button takes taps.
// `lift` raises it clear of the challenge-met banner docked above the tray.
export interface Peek { kind: 'hint' | 'cheer' | 'oops'; reaction: Reaction; label?: string; text: string }
defineProps<{ avatar: AvatarId; peek: Peek | null; reduced: boolean; lift?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
</script>

<template>
  <!-- Always mounted, so screen readers announce each new message when only its text changes. -->
  <p class="sr-only" role="status" aria-live="polite" data-peek-live>{{ peek ? (peek.label ? `${peek.label}: ${peek.text}` : peek.text) : '' }}</p>
  <Transition
    :enter-from-class="reduced ? 'opacity-0' : 'translate-x-[120%]'"
    :leave-to-class="reduced ? 'opacity-0' : 'translate-x-[120%]'"
    :enter-active-class="reduced ? 'transition-opacity duration-150' : 'transition-transform duration-300 ease-out'"
    :leave-active-class="reduced ? 'transition-opacity duration-150' : 'transition-transform duration-200 ease-in'"
  >
    <div
      v-if="peek"
      :key="peek.kind + peek.text"
      :data-peek="peek.kind"
      class="pointer-events-none absolute right-0 z-30 flex max-w-[min(26rem,calc(100%-1rem))] items-end gap-1"
      :class="lift ? 'bottom-44' : 'bottom-24'"
    >
      <div
        class="relative mb-8 rounded-3xl border-2 bg-panel px-4 py-3 pr-12 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)]"
        :class="peek.kind === 'oops' ? 'border-magenta' : peek.kind === 'cheer' ? 'border-lime' : 'border-yellow'"
      >
        <p
          v-if="peek.label"
          aria-hidden="true"
          class="text-sm font-extrabold uppercase tracking-wide"
          :class="peek.kind === 'oops' ? 'text-magenta' : 'text-yellow'"
        >{{ peek.label }}</p>
        <p aria-hidden="true" class="text-lg font-bold leading-snug text-white" :class="peek.kind === 'cheer' ? 'text-2xl font-extrabold text-lime' : ''">{{ peek.text }}</p>
        <button
          type="button"
          data-action="close-peek"
          :aria-label="t('play.close')"
          class="pointer-events-auto absolute right-1 top-1 grid size-11 place-items-center rounded-full text-2xl leading-none text-mist focus-visible:outline-3 focus-visible:outline-white"
          @click="emit('close')"
        >×</button>
        <span class="absolute -right-2 bottom-5 size-4 rotate-45 border-r-2 border-t-2 bg-panel" :class="peek.kind === 'oops' ? 'border-magenta' : peek.kind === 'cheer' ? 'border-lime' : 'border-yellow'" />
      </div>
      <div class="size-28 shrink-0 translate-x-3" :data-reaction="peek.reaction"><AvatarArt :id="avatar" :reaction="peek.reaction" /></div>
    </div>
  </Transition>
</template>
