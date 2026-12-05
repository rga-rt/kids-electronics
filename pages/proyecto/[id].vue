<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useRoute, useRouter } from '#imports'
import ProjectPlayer from '~/components/play/ProjectPlayer.vue'
import { findProject } from '~/content/worlds'
import { setLeaving, takeZoomOrigin, zoomIn } from '~/lib/flight'
import { useProfilesStore } from '~/stores/profiles'

const route = useRoute()
const router = useRouter()
const profiles = useProfilesStore()
const ready = ref(false)
const root = ref<HTMLElement | null>(null)
const completed = ref(false)
const project = computed(() => findProject(String(route.params.id)) ?? null)

/** No active profile → picker; unknown project → map. Re-run whenever the id changes. */
async function guard(): Promise<boolean> {
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) return void router.replace('/'), false
  if (!project.value) return void router.replace('/mapa'), false
  return true
}
watch(() => route.params.id, () => { void guard() })

onMounted(async () => {
  // Taken right away so a stale box never leaks into a later visit.
  const origin = takeZoomOrigin()
  if (!(await guard())) return
  ready.value = true
  await nextTick()
  // Map → project: grow out of the tapped node (reduced motion or no node: a 150 ms fade).
  if (root.value) zoomIn(root.value, origin)
})

// Leaving for the map: the map zooms back out of this node, and pulses on if it was just completed.
onBeforeRouteLeave((to) => {
  if (to.path === '/mapa' && project.value) setLeaving({ projectId: project.value.id, completed: completed.value })
})

function toMap() {
  void router.push('/mapa')
}
function toNext(id: string) {
  completed.value = false
  void router.push(`/proyecto/${id}`)
}
</script>

<template>
  <div ref="root" class="origin-center">
    <ProjectPlayer
      v-if="ready && project"
      :key="project.id"
      :project="project"
      @map="toMap"
      @completed="completed = true"
      @next="toNext"
      @workshop="(id: string) => router.push({ path: '/taller', query: { c: id } })"
    />
  </div>
</template>
