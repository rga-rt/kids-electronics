<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import { AVATARS, avatarName } from '~/components/avatars/avatars'
import BackButton from '~/components/BackButton.vue'
import LanguageSwitch from '~/components/LanguageSwitch.vue'
import NotSavedNotice from '~/components/NotSavedNotice.vue'
import { codeFromLink, decodeBackup } from '~/lib/backup'
import { prefersReducedMotion } from '~/lib/motion'
import { useProfilesStore } from '~/stores/profiles'

const { t, locale } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()
const ready = ref(false)
const text = ref('')
const busy = ref(false)
const done = ref('')
const failed = ref(false)
const field = ref<HTMLTextAreaElement | null>(null)
let unmounted = false
let timer: ReturnType<typeof setTimeout> | undefined

// The code may be typed, pasted as text or pasted as a whole restore link; both go through the same codec.
const result = computed(() => decodeBackup(codeFromLink(text.value) || text.value))
const data = computed(() => (result.value.ok ? result.value.data : null))
// Shorter than the `CHISPA1-` start the person is still typing or pasting: nothing is decidable yet, so say nothing.
const typing = computed(() => (codeFromLink(text.value) || text.value.trim()).length < 8)
const error = computed(() => (!result.value.ok && result.value.reason !== 'empty' && !typing.value ? result.value.reason : null))
const known = computed(() => !!data.value && profiles.profiles.some((p) => p.id === data.value!.id))
const counts = computed(() => ({
  projects: Object.values(data.value?.projects ?? {}).filter((p) => p.stars > 0).length,
  discoveries: Object.keys(data.value?.badges ?? {}).length,
}))

/** The QR link carries the code in the address: fill the field from it, and look again if it changes. */
function readHash() {
  const h = typeof location === 'undefined' ? '' : location.hash.slice(1)
  if (!h) return
  // A link mangled by a messaging app may hold a broken escape: the raw text still works, the codec cleans it.
  try { text.value = decodeURIComponent(h) } catch { text.value = h }
}

/** A pasted code is long: the field grows to show all of it instead of hiding most of it behind its own scrollbar. */
function fit() {
  const el = field.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
}
watch([text, ready], () => void nextTick(fit), { flush: 'post' })

onMounted(async () => {
  readHash()
  window.addEventListener('hashchange', readHash)
  window.addEventListener('resize', fit)
  try { await profiles.load() } finally { ready.value = true }
})
onBeforeUnmount(() => {
  unmounted = true
  window.removeEventListener('hashchange', readHash)
  window.removeEventListener('resize', fit)
  clearTimeout(timer)
})

async function restore() {
  const d = data.value
  if (!d || busy.value) return
  busy.value = true
  failed.value = false
  try {
    await profiles.mergeBackup(d)
  } catch {
    busy.value = false
    failed.value = true
    return
  }
  if (unmounted) return
  // The code must not stay in the address bar: a reload would offer it again.
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search)
  done.value = t('backup.restore.done', { name: d.name })
  // Without saved storage the notice must stay readable: no automatic leaving, the person goes on when ready.
  if (!profiles.storageOk) return
  timer = setTimeout(() => void router.replace('/mapa'), prefersReducedMotion() ? 600 : 1400)
}

function leave() {
  void router.push('/')
}
</script>

<template>
  <main v-if="ready" class="relative mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3 px-4 pb-8 pt-3">
    <div class="flex items-center justify-between">
      <BackButton @back="leave" />
      <LanguageSwitch />
    </div>
    <NotSavedNotice v-if="!profiles.storageOk && done" />
    <h2 class="text-3xl font-extrabold leading-tight text-lime">{{ t('backup.restore.title') }}</h2>

    <template v-if="!done">
      <label for="restore-code" class="text-lg text-mist">{{ t('backup.restore.hint') }}</label>
      <textarea
        id="restore-code"
        ref="field"
        v-model="text"
        data-restore="field"
        :readonly="busy"
        @input="failed = false"
        rows="4"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        :placeholder="t('backup.restore.placeholder')"
        class="w-full rounded-2xl border-[3px] border-cyan bg-night-3 p-3 font-mono text-xl font-bold leading-snug text-white outline-none placeholder:text-white/30 focus-visible:border-white"
      />
      <p v-if="failed" data-restore="failed" role="alert" class="text-lg font-bold text-yellow">{{ t('backup.restore.importFailed') }}</p>
      <p v-if="error" data-restore="error" role="alert" class="text-lg font-bold text-yellow">{{ t(`backup.restore.error.${error}`) }}</p>

      <section v-if="data" data-restore="preview" class="flex flex-col items-center gap-2 rounded-3xl border-2 border-edge bg-panel p-4 text-center">
        <span class="block size-24 rounded-full border-4 bg-night-3 p-1" :style="{ borderColor: AVATARS[data.avatar].color + '88' }"><AvatarArt :id="data.avatar" /></span>
        <span class="sr-only">{{ avatarName(data.avatar, locale) }}</span>
        <p data-restore="name" class="max-w-full truncate text-2xl font-extrabold" :style="{ color: AVATARS[data.avatar].color }">{{ data.name }}</p>
        <p data-restore="summary" class="text-lg font-bold">{{ t('backup.restore.age', data.age) }} · {{ t('backup.restore.projects', counts.projects) }} · {{ t('backup.restore.discoveries', counts.discoveries) }}</p>
        <p data-restore="mode" class="text-lg text-mist">{{ known ? t('backup.restore.known') : t('backup.restore.fresh') }}</p>
      </section>

      <button
        type="button"
        data-restore="go"
        :disabled="!data || busy"
        class="flex min-h-14 w-full items-center justify-center rounded-2xl bg-yellow px-4 text-xl font-extrabold text-night shadow-[0_5px_0_var(--color-yellow-deep)] transition-transform duration-150 active:scale-95 disabled:opacity-40 disabled:shadow-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
        @click="restore"
      >{{ t('backup.restore.button') }}</button>
      <p data-restore="homeScreen" class="text-base text-mist">{{ t('backup.restore.homeScreen') }}</p>
    </template>
    <template v-else>
      <p data-restore="done" role="status" class="rounded-3xl border-2 border-lime bg-panel p-4 text-center text-2xl font-extrabold text-lime">{{ done }}</p>
      <button
        v-if="!profiles.storageOk"
        type="button"
        data-restore="map"
        class="flex min-h-14 w-full items-center justify-center rounded-2xl bg-yellow px-4 text-xl font-extrabold text-night shadow-[0_5px_0_var(--color-yellow-deep)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
        @click="router.replace('/mapa')"
      >{{ t('backup.restore.toMap') }}</button>
    </template>
  </main>
</template>
