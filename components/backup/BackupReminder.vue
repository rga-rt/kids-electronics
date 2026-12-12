<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import { reminderDismissed } from '~/lib/reminder'

const { t } = useI18n()
const router = useRouter()
const button = 'flex min-h-12 w-full items-center justify-center rounded-2xl px-4 py-2 text-center text-lg font-extrabold shadow-[0_4px_0_var(--edge)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto'
</script>

<template>
  <section
    role="region"
    :aria-label="t('backup.reminder.title')"
    data-backup-reminder
    class="mx-auto mb-4 w-full max-w-md rounded-2xl border-2 border-yellow bg-panel p-4 shadow-[0_4px_0_var(--edge)] min-[900px]:max-w-3xl"
  >
    <h3 class="text-xl font-extrabold text-yellow">{{ t('backup.reminder.title') }}</h3>
    <p class="mt-1 text-lg text-white">{{ t('backup.reminder.body') }}</p>
    <div class="mt-3 flex flex-col gap-2 sm:flex-row">
      <button type="button" data-reminder="save" :class="[button, 'bg-lime text-night']" @click="router.push('/respaldo')">{{ t('backup.reminder.save') }}</button>
      <button type="button" data-reminder="later" :class="[button, 'border-2 border-edge bg-night text-white']" @click="reminderDismissed = true">{{ t('backup.reminder.later') }}</button>
    </div>
  </section>
</template>
