<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from '#imports'
import TopBar from '~/components/TopBar.vue'
import NotSavedNotice from '~/components/NotSavedNotice.vue'
import BackButton from '~/components/BackButton.vue'
import QrCode from '~/components/backup/QrCode.vue'
import { backupLink } from '~/lib/backup'
import { qrMatrix } from '~/lib/qr'
import { useProfilesStore } from '~/stores/profiles'

const { t } = useI18n()
const router = useRouter()
const profiles = useProfilesStore()
const block = ref<HTMLElement | null>(null)
// '': nothing yet, 'copied': it is on the clipboard, 'select': only selected, the person copies it.
const status = ref<'' | 'copied' | 'select'>('')

const code = computed(() => (profiles.loaded && profiles.active ? profiles.backupCode() : ''))
// Only a web origin makes a link worth scanning (a file:// page has origin "null").
const link = computed(() => (code.value && typeof location !== 'undefined' && /^https?:\/\//.test(location.origin) ? backupLink(code.value, location.origin) : ''))
// A link too long for the generator shows no QR; the code stays.
const hasQr = computed(() => !!link.value && qrMatrix(link.value) !== null)

onMounted(async () => {
  if (!profiles.loaded) await profiles.load()
  if (!profiles.active) {
    await router.replace('/')
    return
  }
  // Showing the code counts as backing up.
  await saved()
})

/** A failed save must not break the screen: the not-saved notice already tells the story. */
async function saved() {
  try { await profiles.markBackedUp() } catch { /* storage denied */ }
}

function select() {
  const el = block.value
  if (!el) return
  const range = document.createRange()
  range.selectNodeContents(el)
  const sel = getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

async function copy() {
  const text = code.value
  let done = false
  try {
    await navigator.clipboard.writeText(text)
    done = true
  } catch {
    // No clipboard API (or refused): select the text and try the old way; execCommand returns false when it fails.
    select()
    try { done = document.execCommand('copy') } catch { /* selected is enough */ }
  }
  status.value = done ? 'copied' : 'select'
  await saved()
}
</script>

<template>
  <div v-if="profiles.loaded && profiles.active" class="flex h-dvh flex-col overflow-hidden">
    <TopBar :avatar="profiles.active.avatar" :name="profiles.active.name">
      <BackButton @back="router.push('/mapa')" />
    </TopBar>
    <NotSavedNotice v-if="!profiles.storageOk" />
    <main class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-6 pt-2">
      <div class="mx-auto flex w-full max-w-md flex-col gap-3">
        <h2 class="text-3xl font-extrabold leading-tight text-lime">{{ t('backup.title') }}</h2>
        <p data-backup-name class="text-2xl font-extrabold text-yellow">{{ profiles.active.name }}</p>
        <p class="text-lg text-mist">{{ t('backup.hint', { name: profiles.active.name }) }}</p>
        <p
          ref="block"
          data-backup-code
          :aria-label="t('backup.codeLabel')"
          class="select-all break-all rounded-2xl border-2 border-edge bg-night-3 p-3 font-mono text-xl font-bold leading-snug text-white"
          @click="select"
        >{{ code }}</p>
        <button
          type="button"
          data-backup="copy"
          class="flex min-h-12 w-full items-center justify-center rounded-2xl bg-lime px-4 text-lg font-extrabold text-night shadow-[0_4px_0_var(--edge)] transition-transform duration-150 active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
          @click="copy"
        >{{ t('backup.copy') }}</button>
        <p data-backup-copied role="status" class="min-h-7 text-lg font-bold text-cyan">{{ status === 'copied' ? t('backup.copied') : status === 'select' ? t('backup.select') : '' }}</p>
        <div v-if="hasQr" class="flex flex-col items-center gap-1">
          <QrCode :text="link" />
          <p class="text-center text-lg text-mist">{{ t('backup.qr') }}</p>
        </div>
      </div>
    </main>
  </div>
</template>
