<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import { AVATAR_IDS, AVATARS, avatarName, avatarWhat } from '~/components/avatars/avatars'
import type { AvatarId, Reaction } from '~/components/avatars/avatars'
import LanguageSwitch from '~/components/LanguageSwitch.vue'
import { sanitizeName } from '~/lib/name'
import { vTap } from '~/lib/tap'
import { useProfilesStore } from '~/stores/profiles'

const { t, locale } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()

const step = ref(0)
const back = ref(false)
const rawName = ref('')
const age = ref<number | null>(null)
const avatar = ref<AvatarId>('chispa')
const reaction = ref<Reaction>('idle')
const saving = ref(false)

const name = computed(() => sanitizeName(rawName.value))
// 7 and 15 stand for "Menos de 8" and "Más de 14".
const ages = [7, 8, 9, 10, 11, 12, 13, 14, 15]
const ageLabel = (a: number) => (a === 7 ? t('onboarding.ageUnder') : a === 15 ? t('onboarding.ageOver') : String(a))
const canNext = computed(() => (step.value === 0 ? !!name.value : step.value === 1 ? age.value !== null : true))

let timer: ReturnType<typeof setTimeout> | undefined
function react(r: Reaction, ms: number) {
  clearTimeout(timer)
  reaction.value = r
  timer = setTimeout(() => (reaction.value = 'idle'), ms)
}
onBeforeUnmount(() => clearTimeout(timer))
const nameInput = ref<HTMLInputElement | null>(null)
onMounted(() => {
  profiles.load()
  nameInput.value?.focus()
})

// Keep keyboard / screen-reader focus with the step that just slid in.
function focusStep(el: Element) {
  nextTick(() => (el.querySelector('input, button[aria-pressed="true"], button') as HTMLElement | null)?.focus())
}

watch(name, (n, old) => {
  if (n && !old) react('wave', 1000)
})

function chooseAge(a: number) {
  age.value = a
  react('cheer', 800)
}
function next() {
  if (!canNext.value || step.value >= 2) return
  back.value = false
  step.value++
}
function prev() {
  if (step.value === 0) return
  back.value = true
  step.value--
}
async function go() {
  if (saving.value || !name.value || age.value === null) return
  saving.value = true
  await profiles.load()
  const p = await profiles.create(name.value, age.value, avatar.value)
  if (p) await router.replace('/mapa')
  else saving.value = false
}
</script>

<template>
  <main class="relative mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center gap-4 px-4 py-4 md:flex-row md:items-center md:gap-8">
    <div class="fixed right-3 top-3 z-10"><LanguageSwitch /></div>
    <section class="flex items-center gap-3 md:w-2/5 md:flex-col">
      <div class="size-20 shrink-0 md:size-44"><AvatarArt id="chispa" :reaction="reaction" /></div>
      <p class="rounded-2xl rounded-bl-sm border-2 border-yellow bg-panel px-3 py-2 text-lg font-bold leading-tight md:text-xl">{{ t('onboarding.greet') }}</p>
    </section>

    <section class="flex flex-1 flex-col gap-3 rounded-3xl bg-night/60 p-4 md:p-6">
      <p aria-live="polite" class="text-sm font-bold text-white/60">{{ t('onboarding.step', { n: step + 1 }) }}</p>
      <div class="relative min-h-52 overflow-hidden md:min-h-60">
        <Transition :name="back ? 'step-back' : 'step'" mode="out-in" @after-enter="focusStep">
          <div v-if="step === 0" key="name" class="flex flex-col gap-2">
            <label for="name" class="text-xl font-extrabold">{{ t('onboarding.nameLabel') }}</label>
            <input
              id="name"
              ref="nameInput"
              v-model="rawName"
              type="text"
              maxlength="40"
              autocomplete="off"
              enterkeyhint="next"
              :placeholder="t('onboarding.namePlaceholder')"
              class="min-h-14 rounded-2xl border-[3px] border-cyan bg-night-3 px-4 text-2xl font-bold shadow-[0_0_14px_-4px_var(--color-cyan)] outline-none placeholder:text-white/30 focus-visible:border-white"
              @keydown.enter.prevent="next"
            />
          </div>
          <div v-else-if="step === 1" key="age" class="flex flex-col gap-3">
            <span id="age-label" class="text-xl font-extrabold">{{ t('onboarding.ageLabel') }}</span>
            <div class="flex flex-wrap gap-2" role="group" aria-labelledby="age-label">
              <button
                v-for="a in ages"
                :key="a"
                type="button"
                :data-age="a"
                :aria-pressed="age === a"
                class="min-h-11 min-w-11 rounded-2xl border-2 px-3 text-lg font-extrabold transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white"
                :class="age === a ? 'border-lime bg-lime text-night shadow-[0_0_16px_-2px_var(--color-lime)]' : 'border-edge text-mist'"
                v-tap="() => chooseAge(a)"
              >{{ ageLabel(a) }}</button>
            </div>
          </div>
          <div v-else key="avatar" class="flex flex-col gap-3">
            <span id="avatar-label" class="text-xl font-extrabold">{{ t('onboarding.avatarLabel') }}</span>
            <div class="grid grid-cols-3 gap-2 sm:grid-cols-6" role="group" aria-labelledby="avatar-label">
              <button
                v-for="id in AVATAR_IDS"
                :key="id"
                type="button"
                :data-avatar="id"
                :aria-pressed="avatar === id"
                :aria-label="avatarName(id, locale)"
                class="grid aspect-square place-items-center rounded-full border-[3px] bg-panel transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white"
                :class="avatar === id ? 'border-magenta shadow-[0_0_14px_-2px_var(--color-magenta)]' : 'border-transparent'"
                v-tap="() => { avatar = id }"
              >
                <span class="block size-[86%]"><AvatarArt :id="id" :reaction="avatar === id ? 'cheer' : 'idle'" /></span>
              </button>
            </div>
            <p class="text-center leading-tight" aria-live="polite">
              <span class="font-extrabold" :style="{ color: AVATARS[avatar].color }">{{ avatarName(avatar, locale) }}</span>,
              <span class="text-mist">{{ avatarWhat(avatar, locale) }}</span>
            </p>
          </div>
        </Transition>
      </div>

      <p v-if="!profiles.storageOk" class="rounded-2xl bg-panel px-3 py-1 text-center text-sm text-yellow">{{ t('storage.notSaved') }}</p>

      <div class="flex gap-3">
        <button
          v-if="step > 0"
          type="button"
          class="min-h-12 rounded-2xl border-2 border-white/30 px-5 text-lg font-bold focus-visible:outline-3 focus-visible:outline-white"
          @click="prev"
        >{{ t('onboarding.back') }}</button>
        <button
          v-if="step < 2"
          type="button"
          data-testid="next"
          :disabled="!canNext"
          class="min-h-12 flex-1 rounded-2xl bg-lime px-5 text-xl font-extrabold text-night shadow-[0_5px_0_var(--color-lime-deep)] transition-transform active:translate-y-1 disabled:opacity-40 disabled:shadow-none focus-visible:outline-3 focus-visible:outline-white"
          v-tap="next"
        >{{ t('onboarding.next') }}</button>
        <button
          v-else
          type="button"
          data-testid="go"
          :disabled="saving"
          class="min-h-14 flex-1 rounded-2xl bg-yellow px-5 text-xl font-extrabold text-night shadow-[0_6px_0_var(--color-yellow-deep),0_0_24px_-6px_var(--color-yellow)] transition-transform active:translate-y-1 disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-white"
          v-tap="go"
        >{{ t('onboarding.go', { name }) }}</button>
      </div>
      <button
        type="button"
        data-testid="have-code"
        class="flex min-h-12 items-center justify-center rounded-2xl px-5 text-lg font-bold text-cyan underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-white"
        v-tap="() => router.push('/restaurar')"
      >{{ t('backup.restore.link') }}</button>
    </section>
  </main>
</template>

<style>
.step-enter-active, .step-leave-active, .step-back-enter-active, .step-back-leave-active { transition: transform 0.25s ease, opacity 0.25s ease; }
.step-enter-from { transform: translateX(40px); opacity: 0; }
.step-leave-to { transform: translateX(-40px); opacity: 0; }
.step-back-enter-from { transform: translateX(-40px); opacity: 0; }
.step-back-leave-to { transform: translateX(40px); opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .step-enter-from, .step-leave-to, .step-back-enter-from, .step-back-leave-to { transform: none; }
  .step-enter-active, .step-leave-active, .step-back-enter-active, .step-back-leave-active { transition: opacity 0.15s ease; }
}
</style>
