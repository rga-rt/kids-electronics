<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import TopBar from '~/components/TopBar.vue'
import Workbench from '~/components/workbench/Workbench.vue'
import AvatarPeek from '~/components/celebrate/AvatarPeek.vue'
import type { Peek } from '~/components/celebrate/AvatarPeek.vue'
import PlayerPanel from './PlayerPanel.vue'
import DonePanel from './DonePanel.vue'
import { createProjectPlayer, hasPop } from '~/composables/useProjectPlayer'
import type { PlayerEvent } from '~/composables/useProjectPlayer'
import { useMotion } from '~/composables/useMotion'
import { useWorkbenchStore } from '~/stores/workbench'
import { useProfilesStore } from '~/stores/profiles'
import { WORLD_1 } from '~/content/world-1'
import type { Localized, Project } from '~/content/schema'
import { playSound } from '~/lib/sound'

const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ next: [id: string]; map: []; completed: [] }>()
const { t, locale } = useI18n()
const { reduced } = useMotion()
const store = useWorkbenchStore()
const profiles = useProfilesStore()

const name = computed(() => profiles.active?.name ?? '')
const avatar = computed(() => profiles.active?.avatar ?? 'chispa')
const muted = computed(() => profiles.active?.muted === true)
const showUnits = computed(() => (profiles.active?.age ?? 0) >= 11)
/** Localized content in the UI language, with `{name}` filled in. */
const L = (x: Localized) => x[locale.value === 'en' ? 'en' : 'es'].replaceAll('{name}', name.value)
const next = computed(() => WORLD_1[WORLD_1.findIndex((p) => p.id === props.project.id) + 1] ?? null)

// Speech from the avatar: hints, cheers and "¡Uy!". Stored as i18n keys / hint numbers and translated
// on render, so a language switch updates an open bubble. Cheers fade out on their own; hints wait for a tap.
// shallowRef: the timeout compares the raw object it was given (a deep ref would hand back a proxy).
type Msg = { key: string } | { hint: number }
interface Said { kind: Peek['kind']; reaction: Peek['reaction']; label?: Msg; text: Msg }
const said = shallowRef<Said | null>(null)
const celebrate = ref(0)
let peekTimer: ReturnType<typeof setTimeout> | null = null
/** Shown when the current bubble is closed (a challenge pop: repair guidance first, then the hint). */
let followUp: Said | null = null
function say(p: Said | null, ms = 0) {
  if (peekTimer) clearTimeout(peekTimer)
  peekTimer = null
  followUp = null
  said.value = p
  if (p && ms) peekTimer = setTimeout(() => { if (said.value === p) said.value = null }, ms)
}
const close = () => say(followUp)
const hintText = (n: number) => L(props.project.challenge.hints[Math.max(0, n - 1)]!)
const resolve = (m: Msg) => ('hint' in m ? hintText(m.hint) : t(m.key, { name: name.value }))
const peek = computed<Peek | null>(() => {
  const s = said.value
  return s ? { kind: s.kind, reaction: s.reaction, label: s.label && resolve(s.label), text: resolve(s.text) } : null
})
const hint = (n: number): Said => ({ kind: 'hint', reaction: 'curious', label: { key: 'play.hint' }, text: { hint: Math.max(1, n) } })

function onEvent(e: PlayerEvent) {
  if (e.type === 'firstLight') {
    celebrate.value++
    playSound('cheer', muted.value)
    say({ kind: 'cheer', reaction: 'cheer', text: { key: 'play.firstLight' } }, 3500)
  } else if (e.type === 'hint') say(hint(e.n))
  else if (e.type === 'step') playSound('ding', muted.value)
  else if (e.type === 'done') {
    say(null)
    emit('completed')
    playSound('cheer', muted.value)
  }
}

const player = createProjectPlayer({
  project: props.project,
  store,
  record: (stars, hints) => { void profiles.recordProject(props.project.id, stars, hints) },
  onEvent,
})
store.loadDoc({ parts: [], wires: [] })

function onPopped() {
  if (hasPop(player.goal.value)) {
    say({ kind: 'cheer', reaction: 'cheer', text: { key: 'play.popGoal' } }, 3500)
    return
  }
  // Repair guidance first; in the challenge the current hint follows once the kid closes it.
  say({ kind: 'oops', reaction: 'oops', label: { key: 'play.oops' }, text: { key: 'play.oopsHint' } })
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
onBeforeUnmount(() => { if (peekTimer) clearTimeout(peekTimer) })
</script>

<template>
  <div
    class="flex h-dvh flex-col overflow-hidden"
    :data-phase="player.phase.value"
    :data-step="player.phase.value === 'guided' ? player.step.value : undefined"
  >
    <p class="sr-only" aria-live="polite" data-live>{{ announcement }}</p>
    <TopBar :avatar="avatar" :name="name" :reaction="topReaction">
      <button
        type="button"
        data-action="back"
        :aria-label="t('topbar.back')"
        class="grid size-12 shrink-0 place-items-center rounded-full border-2 border-edge bg-panel text-mist transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-white"
        @click="emit('map')"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <h2 class="min-w-0 truncate text-xl font-extrabold text-yellow min-[760px]:text-2xl">{{ L(project.title) }}</h2>
    </TopBar>
    <div class="flex min-h-0 flex-1 flex-col min-[760px]:flex-row">
      <PlayerPanel
        :phase="player.phase.value"
        :step="player.step.value"
        :order="project.order"
        :title="L(project.title)"
        :intro="L(project.intro)"
        :steps="project.guided.map((s) => L(s.text))"
        :goal="L(project.challenge.goal)"
        :hints-shown="player.hintsShown.value"
        @start="player.start()"
        @hint="say(hint(player.hintsShown.value))"
      />
      <div class="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-3xl border border-edge/40 bg-night/40 min-[760px]:ml-0">
        <Workbench
          :tray="player.phase.value === 'intro' ? [] : player.tray.value"
          :show-units="showUnits"
          :muted="muted"
          :highlight="player.highlight.value"
          :celebrate="celebrate"
          @result="player.onResult"
          @part-popped="onPopped"
        />
        <AvatarPeek :avatar="avatar" :peek="player.phase.value === 'done' ? null : peek" :reduced="reduced" @close="close" />
        <DonePanel
          v-if="player.phase.value === 'done'"
          :name="name"
          :avatar="avatar"
          :stars="player.stars.value"
          :learned="L(project.learned)"
          :has-next="next !== null"
          :muted="muted"
          :reduced="reduced"
          @next="next && emit('next', next.id)"
          @map="emit('map')"
          @again="player.replay()"
        />
      </div>
    </div>
  </div>
</template>
