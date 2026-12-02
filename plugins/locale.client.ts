import { defineNuxtPlugin } from '#imports'
import { LOCALE_STORAGE_KEY, pickLocale } from '~/lib/locale'

export default defineNuxtPlugin(async (nuxtApp) => {
  const i18n = nuxtApp.$i18n as { locale: { value: string }; setLocale: (l: string) => Promise<void> }
  let saved: string | null = null
  try {
    saved = localStorage.getItem(LOCALE_STORAGE_KEY)
  } catch {
    // storage unavailable: fall back to browser language
  }
  const locale = pickLocale(saved, navigator.language)
  if (locale !== i18n.locale.value) await i18n.setLocale(locale)
})
