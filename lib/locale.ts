export type Locale = 'es' | 'en'

export const LOCALE_STORAGE_KEY = 'chispa-locale'

/** A saved choice wins; otherwise English only if the browser language starts with "en", else Spanish. */
export function pickLocale(saved: string | null, navLang: string | undefined): Locale {
  if (saved === 'es' || saved === 'en') return saved
  return navLang?.toLowerCase().startsWith('en') ? 'en' : 'es'
}

/** Intl tag per UI language (Spanish numbers and dates use the Latin American format). */
export const INTL_TAG: Record<Locale, string> = { es: 'es-419', en: 'en' }

/** Narrows any UI locale string to a supported one: English only for 'en', Spanish otherwise. */
export const toLocale = (l: string): Locale => (l === 'en' ? 'en' : 'es')

/** The text of a two-language value in the UI language. */
export const localized = (x: Record<Locale, string>, l: string): string => x[toLocale(l)]
