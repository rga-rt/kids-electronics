<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DiscoveryIcon from './DiscoveryIcon.vue'
import { DISCOVERIES } from '~/content/discoveries'
import type { DiscoveryId } from '~/content/discoveries'
import { localized } from '~/lib/locale'
import { playSound } from '~/lib/sound'
import { vTap } from '~/lib/tap'
import { useTimers } from '~/composables/useTimers'

// A new discovery drops in at the top of the bench for 4 s (or until tapped): a spring bounce and a shine sweep,
// with reduced motion a fade. The live region is always there so screen readers hear each card; it never takes
// focus, and only the card catches taps, so the bench underneath stays playable.
// It lives in the bench's dock (above the tray, over the canvas's bottom edge), first in the column so the delete-wire
// button and the player's banner keep their place beneath it. It is the one thing in the dock above Chispa's bubble
// (z-30 in the player): the dock itself makes no layer, so this z-40 reaches over the peek while the banner stays
// under it. The top of the bench belongs to the meter (button, panel, resting probes) and the heat and solver
// notices. A toast queued just before `discover` turns off may still show.
const props = defineProps<{ id: DiscoveryId | null; name: string; muted: boolean; reduced: boolean }>()
const emit = defineEmits<{ dismiss: [] }>()
const { t, locale } = useI18n()
const { later, cancel } = useTimers()
const SHOW_MS = 4000

const title = computed(() => {
  const d = DISCOVERIES.find((x) => x.id === props.id)
  return d ? localized(d.name, locale.value) : ''
})
let timer: ReturnType<typeof setTimeout> | null = null
watch(() => props.id, (id) => {
  cancel(timer)
  timer = null
  if (!id) return
  playSound('cheer', props.muted)
  timer = later(SHOW_MS, () => emit('dismiss'))
}, { immediate: true })
onBeforeUnmount(() => cancel(timer))
</script>

<template>
  <div
    role="status" aria-live="polite"
    class="pointer-events-none relative z-40 w-full max-w-72"
    :class="id ? '' : '-mb-2'"
  >
    <Transition
      mode="out-in"
      :enter-active-class="reduced ? 'transition-opacity duration-200' : 'discovery-drop'"
      leave-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-to-class="opacity-0"
    >
      <div
        v-if="id" :key="id" :data-discovery-toast="id" v-tap="() => emit('dismiss')"
        class="discovery-card pointer-events-auto relative flex min-h-12 cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border-2 border-yellow bg-panel/95 px-3 py-2 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.6),0_0_22px_-6px_rgba(255,225,77,0.6)]"
        :class="{ shine: !reduced }"
      >
        <DiscoveryIcon :id="id" class="size-10 shrink-0" />
        <div class="min-w-0">
          <p class="text-lg font-extrabold leading-tight text-yellow">{{ title }}</p>
          <p class="text-sm font-bold leading-tight text-white">{{ t('discover.cheer', { name }) }}</p>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.discovery-drop { animation: discovery-drop 520ms cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes discovery-drop {
  0% { transform: translateY(-140%); opacity: 0; }
  60% { opacity: 1; }
  100% { transform: translateY(0); }
}
.shine::after {
  content: '';
  position: absolute;
  inset-block: 0;
  left: -40%;
  width: 30%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, 0.35), transparent);
  transform: skewX(-20deg);
  animation: discovery-shine 900ms 450ms ease-out forwards;
  pointer-events: none;
}
@keyframes discovery-shine { to { left: 130%; } }
</style>
