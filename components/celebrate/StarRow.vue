<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { playSound } from '~/lib/sound'

// Stars fill one by one, 250 ms apart, each with a ding and (unless reduced motion) a small bounce.
const props = defineProps<{ stars: number; muted: boolean; reduced: boolean; skip?: boolean; small?: boolean }>()
const { t } = useI18n()

const STEP_MS = 250
const filled = ref(0)
const bouncing = ref<number | null>(null)
const timers: Array<ReturnType<typeof setTimeout>> = []
const later = (ms: number, fn: () => void) => { timers.push(setTimeout(fn, ms)) }

function fill(n: number) {
  filled.value = n
  playSound('ding', props.muted)
  if (!props.reduced) {
    bouncing.value = n
    later(400, () => { if (bouncing.value === n) bouncing.value = null })
  }
}
function stopAll() {
  for (const h of timers) clearTimeout(h)
  timers.length = 0
}

onMounted(() => {
  if (props.skip) { filled.value = props.stars; return }
  for (let n = 1; n <= props.stars; n++) later(STEP_MS * n, () => fill(n))
})
watch(() => props.skip, (s) => {
  if (!s) return
  stopAll()
  filled.value = props.stars
  bouncing.value = null
})
onBeforeUnmount(stopAll)
</script>

<template>
  <div class="flex items-end justify-center" :class="small ? 'gap-1' : 'gap-3'" role="img" :aria-label="t('play.stars', { n: stars })">
    <svg
      v-for="n in 3"
      :key="n"
      viewBox="0 0 24 24"
      data-star
      :data-filled="n <= filled ? 'true' : 'false'"
      class="overflow-visible transition-opacity duration-200"
      :class="[small ? (n === 2 ? 'size-8' : 'size-7') : n === 2 ? 'size-20' : 'size-16', bouncing === n ? 'bounce' : '', n <= filled ? (small ? 'drop-shadow-[0_0_5px_rgba(255,225,77,0.8)]' : 'drop-shadow-[0_0_10px_rgba(255,225,77,0.85)]') : '']"
      aria-hidden="true"
    >
      <path
        d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
        :fill="n <= filled ? 'var(--yellow)' : 'var(--night-3)'"
        :stroke="n <= filled ? '#fff6b8' : 'var(--edge)'"
        stroke-width="1.4" stroke-linejoin="round"
      />
    </svg>
  </div>
</template>

<style scoped>
.bounce { animation: star-bounce 400ms cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes star-bounce {
  0% { transform: scale(0.5); }
  60% { transform: scale(1.2); }
  100% { transform: scale(1); }
}
</style>
