<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import TopBar from '~/components/TopBar.vue'
import BackButton from '~/components/BackButton.vue'
import NotSavedNotice from '~/components/NotSavedNotice.vue'
import Workbench from '~/components/workbench/Workbench.vue'
import AvatarPeek from '~/components/celebrate/AvatarPeek.vue'
import SparkBurst from '~/components/celebrate/SparkBurst.vue'
import type { Peek } from '~/components/celebrate/AvatarPeek.vue'
import PlayerPanel from './PlayerPanel.vue'
import DoneBanner from './DoneBanner.vue'
import { createProjectPlayer, hasPop, nudgeKey, weakKey } from '~/composables/useProjectPlayer'
import type { PlayerEvent } from '~/composables/useProjectPlayer'
import { useMotion } from '~/composables/useMotion'
import { useTimers } from '~/composables/useTimers'
import { useWorkbenchStore } from '~/stores/workbench'
import { useProfilesStore } from '~/stores/profiles'
import { useSandboxStore } from '~/stores/sandbox'
import { nextProject, worldOf } from '~/content/worlds'
import type { Localized, Project } from '~/content/schema'
import { FROM_PROJECT } from '~/content/sandbox'
import { playSound } from '~/lib/sound'
import { localized } from '~/lib/locale'
import { PART_DEFS } from '~/lib/circuit/parts'

const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ next: [id: string]; map: []; completed: []; workshop: [circuitId: string] }>()
const { t, locale } = useI18n()
const { reduced } = useMotion()
const store = useWorkbenchStore()
const profiles = useProfilesStore()

const name = computed(() => profiles.active?.name ?? '')
const avatar = computed(() => profiles.active?.avatar ?? 'chispa')
/** Localized content in the UI language, with `{name}` filled in. */
const L = (x: Localized) => localized(x, locale.value).replaceAll('{name}', name.value)
const steps = computed(() => props.project.guided.map((s) => L(s.text)))
const next = computed(() => nextProject(props.project.id) ?? null)
const tools = computed(() => worldOf(props.project)?.tools)

// Speech from the avatar: hints, cheers and "¡Uy!". Stored as i18n keys / hint numbers and translated
// on render, so a language switch updates an open bubble. Cheers fade out on their own; hints wait for a tap.
// shallowRef: the timeout compares the raw object it was given (a deep ref would hand back a proxy).
type Msg = { key: string } | { hint: number }
interface Said { kind: Peek['kind']; reaction: Peek['reaction']; label?: Msg; text: Msg }
const said = shallowRef<Said | null>(null)
const celebrate = ref(0)
/** The challenge-met burst over the canvas: brief, and it never takes a tap. */
const CELEBRATION_MS = 1200
const party = ref(false)
const timers = useTimers()
let peekTimer: ReturnType<typeof setTimeout> | null = null
let partyTimer: ReturnType<typeof setTimeout> | null = null
/** Shown when the current bubble is closed (a challenge pop: repair guidance first, then the hint). */
let followUp: Said | null = null
function say(p: Said | null, ms = 0) {
  timers.cancel(peekTimer)
  peekTimer = null
  followUp = null
  said.value = p
  if (p && ms) peekTimer = timers.later(ms, () => { if (said.value === p) said.value = null })
}
const close = () => say(followUp)
const hintText = (n: number) => L(props.project.challenge.hints[Math.max(0, n - 1)]!)
const resolve = (m: Msg) => ('hint' in m ? hintText(m.hint) : t(m.key, { name: name.value }))
const peek = computed<Peek | null>(() => {
  const s = said.value
  return s ? { kind: s.kind, reaction: s.reaction, label: s.label && resolve(s.label), text: resolve(s.text) } : null
})
const hint = (n: number): Said => ({ kind: 'hint', reaction: 'curious', label: { key: 'play.hint' }, text: { hint: Math.max(1, n) } })
/** "Try your switch/button/knob": not a hint (no label, no star cost). It goes when the goal moves on. */
let nudgeSaid: Said | null = null
function sayNudge(e: Extract<PlayerEvent, { type: 'nudge' | 'weak' }>) {
  nudgeSaid = { kind: 'hint', reaction: 'curious', text: { key: e.type === 'weak' ? weakKey(e) : nudgeKey(e) } }
  if (said.value?.kind === 'oops') followUp = nudgeSaid
  else say(nudgeSaid)
}
const dropNudge = () => { if (nudgeSaid && said.value === nudgeSaid) say(null) }

function onEvent(e: PlayerEvent) {
  if (e.type === 'firstLight') {
    celebrate.value++
    playSound('cheer', profiles.muted)
    say({ kind: 'cheer', reaction: 'cheer', text: { key: 'play.firstLight' } }, 3500)
  } else if (e.type === 'hint') say(hint(e.n))
  else if (e.type === 'nudge' || e.type === 'weak') sayNudge(e)
  else if (e.type === 'step' || e.type === 'challenge') {
    dropNudge()
    if (e.type === 'step') playSound('ding', profiles.muted)
  } else if (e.type === 'done') {
    say(null)
    emit('completed')
    playSound('cheer', profiles.muted)
    party.value = true
    timers.cancel(partyTimer)
    partyTimer = timers.later(CELEBRATION_MS, () => { party.value = false })
  }
}

// Is a finger (or the mouse) down right now? The banner must not grab focus mid-gesture.
const pointersDown = ref(0)
const onDown = () => { pointersDown.value++ }
const onUp = () => { pointersDown.value = Math.max(0, pointersDown.value - 1) }
onMounted(() => {
  window.addEventListener('pointerdown', onDown, true)
  window.addEventListener('pointerup', onUp, true)
  window.addEventListener('pointercancel', onUp, true)
})

const player = createProjectPlayer({
  project: props.project,
  store,
  record: (stars, hints) => { void profiles.recordProject(props.project.id, stars, hints) },
  onEvent,
})
store.loadDoc({ parts: [], wires: [] })

// "Llévalo al taller libre": copy the circuit on the bench into a new saved circuit (once, however
// many taps) and let the page open it.
// If the copy cannot be saved (no profile, storage failing), the kid stays here and is told so.
const sandbox = useSandboxStore()
const workshopFailed = ref(false)
let copying = false
async function toWorkshop() {
  if (copying) return
  copying = true
  try {
    const name = localized(FROM_PROJECT, locale.value).replace('{title}', localized(props.project.title, locale.value))
    emit('workshop', await sandbox.importDoc(store.doc, name))
  } catch {
    workshopFailed.value = true
  } finally {
    copying = false
  }
}

function onPopped(id: string) {
  if (hasPop(player.goal.value)) {
    say({ kind: 'cheer', reaction: 'cheer', text: { key: 'play.popGoal' } }, 3500)
    return
  }
  // Repair guidance first; in the challenge the current hint follows once the kid closes it.
  const kind = store.partsById.get(id)?.kind
  const key = (kind && PART_DEFS[kind].popHintKey) ?? 'play.oopsHint'
  say({ kind: 'oops', reaction: 'oops', label: { key: 'play.oops' }, text: { key } })
  if (player.phase.value === 'challenge') followUp = hint(player.hintsShown.value)
}

// Screen readers hear each new step and the challenge goal (hints and cheers are announced by AvatarPeek).
const announcement = computed(() => {
  const ph = player.phase.value
  if (ph === 'guided') return `${t('play.step', { n: player.step.value + 1, total: props.project.guided.length })}: ${L(props.project.guided[player.step.value]!.text)}`
  if (ph === 'challenge') return `${t('play.challenge')}: ${L(props.project.challenge.goal)}`
  if (ph === 'done') return t('play.doneTitle', { name: name.value })
  return ''
})

const topReaction = computed(() => (player.phase.value === 'done' ? 'cheer' : said.value?.reaction ?? 'idle'))
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onDown, true)
  window.removeEventListener('pointerup', onUp, true)
  window.removeEventListener('pointercancel', onUp, true)
})
</script>

<template>
  <div
    class="flex h-dvh flex-col overflow-hidden"
    :data-phase="player.phase.value"
    :data-step="player.phase.value === 'guided' ? player.step.value : undefined"
  >
    <p class="sr-only" aria-live="polite" data-live>{{ announcement }}</p>
    <TopBar :avatar="avatar" :name="name" :reaction="topReaction">
      <BackButton @back="emit('map')" />
      <h2 class="min-w-0 truncate text-xl font-extrabold text-yellow min-[760px]:text-2xl">{{ L(project.title) }}</h2>
    </TopBar>
    <NotSavedNotice v-if="workshopFailed" />
    <div class="flex min-h-0 flex-1 flex-col min-[760px]:flex-row">
      <PlayerPanel
        :phase="player.phase.value"
        :step="player.step.value"
        :order="project.order"
        :title="L(project.title)"
        :intro="L(project.intro)"
        :steps="steps"
        :goal="L(project.challenge.goal)"
        :hints-shown="player.hintsShown.value"
        :learned="L(project.learned)"
        @start="player.start()"
        @hint="say(hint(player.hintsShown.value))"
      />
      <div class="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-3xl border border-edge/40 bg-night/40 min-[760px]:ml-0">
        <Workbench
          :tray="player.phase.value === 'intro' ? [] : player.tray.value"
          :show-units="profiles.showUnits || tools?.units"
          :meter="tools?.meter"
          :muted="profiles.muted"
          :highlight="player.highlight.value"
          :celebrate="celebrate"
          :discover="player.phase.value === 'done'"
          @result="player.onResult"
          @reading="player.onReading"
          @part-popped="onPopped"
        >
          <template #dock>
            <DoneBanner
              v-if="player.phase.value === 'done'"
              :name="name"
              :stars="player.stars.value"
              :has-next="next !== null"
              :muted="profiles.muted"
              :reduced="reduced"
              :busy="pointersDown > 0"
              @next="next && emit('next', next.id)"
              @map="emit('map')"
              @again="player.replay()"
              @workshop="toWorkshop"
            />
          </template>
        </Workbench>
        <div v-if="party" class="pointer-events-none absolute inset-0 z-30" data-celebration aria-hidden="true">
          <SparkBurst :reduced="reduced" />
        </div>
        <AvatarPeek :avatar="avatar" :peek="peek" :reduced="reduced" :lift="player.phase.value === 'done'" @close="close" />
      </div>
    </div>
  </div>
</template>
