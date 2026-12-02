export type Locale = 'es' | 'en'

export const LOCALE_STORAGE_KEY = 'chispa-locale'

/** A saved choice wins; otherwise English only if the browser language starts with "en", else Spanish. */
export function pickLocale(saved: string | null, navLang: string | undefined): Locale {
  if (saved === 'es' || saved === 'en') return saved
  return navLang?.toLowerCase().startsWith('en') ? 'en' : 'es'
}
