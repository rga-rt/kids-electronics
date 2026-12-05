import type { PartParams } from '../../engine/types'
import type { PlaceableKind } from './doc'
import { PART_DEFS } from './parts'
import { toLocale, type Locale } from '../locale'

// The values a kid can switch a part between from the workbench are fixed, kid-friendly sets (spec §6), in PART_DEFS.
export const hasValue = (kind: PlaceableKind): boolean => PART_DEFS[kind].value !== undefined

/** The params after one tap on the value button, or null when the part has no switchable value. */
export function nextValue(kind: PlaceableKind, params: PartParams): PartParams | null {
  const value = PART_DEFS[kind].value
  if (!value) return null
  const { key, options } = value
  // The next higher value (also from anything off the list), else back to the lowest.
  return { [key]: options.find((v) => v > (params[key] ?? 0)) ?? options[0]! } as PartParams
}

// Intl tag per UI language (Spanish numbers use the Latin American format).
const INTL_TAG: Record<Locale, string> = { es: 'es-419', en: 'en' }

type Translate = (key: string, named?: Record<string, unknown>) => string

/** "3 V", "330 Ω", "1 kΩ": the compact value tag (tray and selection button); numbers follow the UI language. */
export function valueLabel(t: Translate, locale: string, kind: PlaceableKind, params: PartParams): string | null {
  const fmt = (n: number) => new Intl.NumberFormat(INTL_TAG[toLocale(locale)], { maximumFractionDigits: 1 }).format(n)
  const key = PART_DEFS[kind].value?.key
  if (key === 'voltage' && params.voltage) return t('units.volts', { value: fmt(params.voltage) })
  if (key === 'ohms' && params.ohms) return params.ohms >= 1000 ? t('units.kohms', { value: fmt(params.ohms / 1000) }) : t('units.ohms', { value: fmt(params.ohms) })
  return null
}
