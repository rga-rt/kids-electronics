<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import TopBar from '~/components/TopBar.vue'
import { useProfilesStore } from '~/stores/profiles'

const { t } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()

onMounted(async () => {
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) await router.replace('/')
})
</script>

<template>
  <div v-if="profiles.active">
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name">
      <h2 class="truncate text-2xl font-extrabold text-lime">{{ t('map.hello', { name: profiles.active.name }) }}</h2>
    </TopBar>
  </div>
</template>
