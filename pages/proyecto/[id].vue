<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useRoute, useRouter } from '#imports'
import ProjectPlayer from '~/components/play/ProjectPlayer.vue'
import { WORLD_1 } from '~/content/world-1'
import { setLeaving, takeZoomOrigin, zoomIn } from '~/lib/flight'
import { useProfilesStore } from '~/stores/profiles'

const route = useRoute()
const router = useRouter()
const profiles = useProfilesStore()
const ready = ref(false)
const root = ref<HTMLElement | null>(null)
const completed = ref(false)
const project = computed(() => WORLD_1.find((p) => p.id === route.params.id) ?? null)

onMounted(async () => {
  // Taken right away so a stale box never leaks into a later visit.
  const origin = takeZoomOrigin()
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) return void router.replace('/')
  if (!project.value) return void router.replace('/mapa')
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
    />
  </div>
</template>
