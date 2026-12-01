<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import type { AvatarId } from '~/components/avatars/avatars'
import { flip, takeFlightOrigin } from '~/lib/flight'

defineProps<{ avatar: AvatarId; name: string }>()
const { t } = useI18n()
const target = ref<HTMLElement | null>(null)

onMounted(() => {
  const from = takeFlightOrigin()
  if (from && target.value) flip(target.value, from)
})
</script>

<template>
  <header class="flex min-h-16 items-center gap-3 px-4 py-2">
    <div class="min-w-0 flex-1"><slot /></div>
    <slot name="actions" />
    <div
      ref="target"
      data-topbar-avatar
      class="grid size-14 shrink-0 place-items-center rounded-full border-4 border-yellow/50 bg-panel"
      :aria-label="t('topbar.player', { name })"
      role="img"
    >
      <div class="size-10"><AvatarArt :id="avatar" /></div>
    </div>
  </header>
</template>
