<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isNavigationFailure, NavigationFailureType, onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from '#imports'
import TopBar from '~/components/TopBar.vue'
import Workbench from '~/components/workbench/Workbench.vue'
import MisCircuitos from '~/components/sandbox/MisCircuitos.vue'
import { FREE_PLAY_TRAY } from '~/content/parts'
import { useMotion } from '~/composables/useMotion'
import { useTimers } from '~/composables/useTimers'
import { toLocale } from '~/lib/locale'
import { vTap } from '~/lib/tap'
import { useProfilesStore } from '~/stores/profiles'
import { useSandboxStore } from '~/stores/sandbox'

// Taller libre: an empty workbench with every Worlds 1–2 part. The open circuit saves itself a second after
// the last change (stores/sandbox.ts); leaving the page, hiding it or closing the tab saves at once.
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const profiles = useProfilesStore()
const sandbox = useSandboxStore()
const { reduced } = useMotion()
const timers = useTimers()

const ready = ref(false)
const sheet = ref(false)
const busy = ref(false)
const muted = computed(() => profiles.active?.muted === true)
const showUnits = computed(() => (profiles.active?.age ?? 0) >= 11)
const current = computed(() => sandbox.circuits.find((c) => c.id === sandbox.currentId) ?? null)

let stopTracking: (() => void) | null = null
const save = () => { void sandbox.flush() }
const onVisibility = () => { if (document.visibilityState === 'hidden') save() }
// Mounting awaits storage: if the kid leaves meanwhile, everything after an await must stand down.
let alive = true
// The bench is the open circuit's only while the confirmed route is still /taller: through a pending or
// cancelled leave edits keep saving, and from the moment a leave is confirmed (the next page may set up its
// bench before this one unmounts) nothing more is recorded or loaded.
// Compared by the matched route, not the path text: the router matches /Taller and /TALLER/ to this page too.
const ownRoute = route.name
const onTaller = () => router.currentRoute.value.name === ownRoute
const token = sandbox.attach(() => alive && onTaller())
// Is a navigation under way (a leave included)? Then the address is left alone: a replace now would cancel it.
// A navigation cancelled by a newer one leaves that newer one pending; any other ending settles the router.
let navigating = false
const stopBeforeEach = router.beforeEach(() => { navigating = true })
const stopAfterEach = router.afterEach((_to, _from, failure) => {
  if (isNavigationFailure(failure, NavigationFailureType.cancelled)) return
  navigating = false
  if (alive && onTaller()) nameInAddress()
})
function stopWatching() {
  stopTracking?.()
  stopTracking = null
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', save)
}

onMounted(async () => {
  if (!profiles.loaded) await profiles.load()
  if (!alive) return
  const kid = profiles.active
  if (!kid) {
    await router.replace('/')
    return
  }
  sandbox.locale = toLocale(locale.value)
  await sandbox.load(kid.id)
  if (!alive) return
  // ?c=<id> opens that circuit if it is this kid's; otherwise the most recent, or a fresh one.
  const wanted = typeof route.query.c === 'string' ? route.query.c : null
  const target = sandbox.circuits.find((c) => c.id === wanted) ?? sandbox.circuits[0]
  if (target) await sandbox.open(target.id)
  else await sandbox.newCircuit()
  if (!alive) return
  stopTracking = sandbox.track()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', save)
  ready.value = true
  nameInAddress()
})
onBeforeRouteLeave(async () => {
  await sandbox.flush()
})
onBeforeUnmount(() => {
  alive = false
  stopBeforeEach()
  stopAfterEach()
  stopWatching()
  sandbox.release(token)
  save()
})

watch(locale, (l) => { sandbox.locale = toLocale(l) })
// The address names the open circuit, so a reload comes back to it.
function nameInAddress() {
  const id = sandbox.currentId
  // Never while a navigation is pending (a leave, say): the router settles first, then this runs again.
  if (ready.value && !navigating && id && router.currentRoute.value.query.c !== id) void router.replace({ query: { ...router.currentRoute.value.query, c: id } })
}
watch(() => sandbox.currentId, nameInAddress)

// "Guardado" fades in after each autosave and goes again after a moment.
const savedNote = ref(false)
let savedTimer: ReturnType<typeof setTimeout> | null = null
watch(() => sandbox.savedAt, (at) => {
  if (at === null) return
  savedNote.value = true
  timers.cancel(savedTimer)
  savedTimer = timers.later(1800, () => { savedNote.value = false })
})

async function run(fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  try {
    await fn()
  } finally {
    busy.value = false
  }
}
// Save first, so the open circuit's picture in the list is up to date.
function openSheet() {
  save()
  sheet.value = true
}
const fresh = () => run(async () => {
  sheet.value = false
  await sandbox.newCircuit()
})
const pick = (id: string) => run(async () => {
  sheet.value = false
  if (id !== sandbox.currentId) await sandbox.open(id)
})
const rename = (id: string, name: string) => run(() => sandbox.rename(id, name))
const remove = (id: string) => run(() => sandbox.remove(id))

const headBtn = 'flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl px-4 text-lg font-extrabold transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white'
</script>

<template>
  <div v-if="ready && profiles.active" data-taller :data-circuit="sandbox.currentId ?? undefined" class="flex h-dvh flex-col overflow-hidden">
    <!-- Phones: the two actions take their own row under the name. -->
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name" class="flex-wrap">
      <button
        type="button"
        data-action="back"
        :aria-label="t('topbar.back')"
        class="grid size-12 shrink-0 place-items-center rounded-full border-2 border-edge bg-panel text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white"
        v-tap="() => router.push('/mapa')"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <div class="min-w-0">
        <p class="text-sm font-extrabold uppercase leading-none tracking-wide text-cyan">{{ t('sandbox.title') }}</p>
        <div class="flex min-w-0 items-baseline gap-2">
          <h2 class="min-w-0 truncate text-lg font-extrabold leading-tight text-yellow min-[600px]:text-xl min-[760px]:text-2xl">{{ current?.name }}</h2>
          <Transition enter-from-class="opacity-0" leave-to-class="opacity-0" enter-active-class="transition-opacity duration-150" leave-active-class="transition-opacity duration-300">
            <span v-if="savedNote" data-saved class="flex shrink-0 items-center gap-1 text-sm font-bold text-mint">
              <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              <span class="max-[599px]:sr-only">{{ t('sandbox.saved') }}</span>
            </span>
          </Transition>
        </div>
      </div>
      <template #actions>
        <div class="flex shrink-0 gap-2 max-[599px]:order-last max-[599px]:mb-1 max-[599px]:basis-full">
          <button
            type="button"
            data-action="my-circuits"
            :class="headBtn"
            class="border-2 border-cyan bg-night text-cyan max-[599px]:flex-1"
            aria-haspopup="dialog"
            v-tap="openSheet"
          >
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>
            {{ t('sandbox.myCircuits') }}
          </button>
          <button
            type="button"
            data-action="new-circuit"
            :class="headBtn"
            class="bg-lime text-night shadow-[0_4px_0_var(--lime-deep)] max-[599px]:flex-1"
            :aria-label="t('sandbox.new')"
            v-tap="fresh"
          >
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            {{ t('sandbox.newShort') }}
          </button>
        </div>
      </template>
    </TopBar>
    <p v-if="!profiles.storageOk" data-notice="not-saved" class="mx-2 mb-1.5 rounded-2xl bg-panel px-3 py-1 text-center text-sm font-bold text-yellow">{{ t('storage.notSaved') }}</p>
    <div class="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-3xl border border-edge/40 bg-night/40">
      <Workbench :tray="FREE_PLAY_TRAY" :muted="muted" :show-units="showUnits" />
    </div>
    <Transition leave-active-class="transition-opacity duration-150" leave-to-class="opacity-0">
      <MisCircuitos
        v-if="sheet"
        :circuits="sandbox.circuits"
        :current-id="sandbox.currentId"
        :reduced="reduced"
        @close="sheet = false"
        @open="pick"
        @new="fresh"
        @rename="rename"
        @remove="remove"
      />
    </Transition>
  </div>
</template>
