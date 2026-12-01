<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import TopBar from '~/components/TopBar.vue'
import Workbench from '~/components/workbench/Workbench.vue'
import AvatarPeek from '~/components/celebrate/AvatarPeek.vue'
import type { Peek } from '~/components/celebrate/AvatarPeek.vue'
import PlayerPanel from './PlayerPanel.vue'
import DonePanel from './DonePanel.vue'
import { createProjectPlayer } from '~/composables/useProjectPlayer'
import type { PlayerEvent } from '~/composables/useProjectPlayer'
import { useMotion } from '~/composables/useMotion'
import { useWorkbenchStore } from '~/stores/workbench'
import { useProfilesStore } from '~/stores/profiles'
import { WORLD_1 } from '~/content/world-1'
import type { Check, Localized, Project } from '~/content/schema'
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

// Speech from the avatar: hints, cheers and "¡Uy!". Cheers fade out on their own; hints wait for a tap.
const peek = ref<Peek | null>(null)
const celebrate = ref(0)
let peekTimer: ReturnType<typeof setTimeout> | null = null
function say(p: Peek | null, ms = 0) {
  if (peekTimer) clearTimeout(peekTimer)
  peekTimer = null
  peek.value = p
  if (p && ms) peekTimer = setTimeout(() => { if (peek.value === p) peek.value = null }, ms)
}
const hint = (n: number): Peek => ({ kind: 'hint', reaction: 'curious', label: t('play.hint'), text: L(props.project.challenge.hints[Math.max(0, n - 1)]!) })

function onEvent(e: PlayerEvent) {
  if (e.type === 'firstLight') {
    celebrate.value++
    playSound('cheer', muted.value)
    say({ kind: 'cheer', reaction: 'cheer', text: t('play.firstLight', { name: name.value }) }, 3500)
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

const hasPop = (c: Check | null): boolean => !!c && (c.type === 'popped' || (c.type === 'allOf' && c.checks.some(hasPop)))
function onPopped() {
  if (hasPop(player.goal.value)) {
    say({ kind: 'cheer', reaction: 'cheer', text: t('play.popGoal') }, 3500)
    return
  }
  const text = player.phase.value === 'challenge' ? hint(Math.max(1, player.hintsShown.value)).text : t('play.oopsHint')
  say({ kind: 'oops', reaction: 'oops', label: t('play.oops'), text })
}

const topReaction = computed(() => (player.phase.value === 'done' ? 'cheer' : peek.value?.reaction ?? 'idle'))
onBeforeUnmount(() => { if (peekTimer) clearTimeout(peekTimer) })
</script>

<template>
  <div
    class="flex h-dvh flex-col overflow-hidden"
    :data-phase="player.phase.value"
    :data-step="player.phase.value === 'guided' ? player.step.value : undefined"
  >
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
      <div class="relative min-h-0 flex-1 overflow-hidden rounded-tl-3xl border-l-2 border-t-2 border-night-2 bg-night/40">
        <Workbench
          :tray="player.phase.value === 'intro' ? [] : player.tray.value"
          :show-units="showUnits"
          :muted="muted"
          :highlight="player.highlight.value"
          :celebrate="celebrate"
          @result="player.onResult"
          @part-popped="onPopped"
        />
        <AvatarPeek :avatar="avatar" :peek="player.phase.value === 'done' ? null : peek" :reduced="reduced" @close="say(null)" />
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
