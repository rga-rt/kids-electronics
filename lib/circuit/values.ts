import { BATTERY_VOLTAGES, type PartParams } from '../../engine/types'
import type { PlaceableKind } from './doc'
import { toLocale, type Locale } from '../locale'

// The values a kid can switch a part between from the workbench (spec §6: fixed, kid-friendly sets).
const VOLTAGES = BATTERY_VOLTAGES
const OHMS = [330, 1000] as const

export const hasValue = (kind: PlaceableKind): boolean => kind === 'battery' || kind === 'resistor'

/** The params after one tap on the value button, or null when the part has no switchable value. */
export function nextValue(kind: PlaceableKind, params: PartParams): PartParams | null {
  if (kind === 'battery') {
    const i = VOLTAGES.findIndex((v) => v === params.voltage)
    return { voltage: VOLTAGES[(i + 1) % VOLTAGES.length]! }
  }
  if (kind === 'resistor') {
    // Anything off the list steps up to the nearest higher value, else wraps to the lowest.
    const ohms = params.ohms ?? 0
    return { ohms: OHMS.find((o) => o > ohms) ?? OHMS[0] }
  }
  return null
}

// Intl tag per UI language (Spanish numbers use the Latin American format).
const INTL_TAG: Record<Locale, string> = { es: 'es-419', en: 'en' }

type Translate = (key: string, named?: Record<string, unknown>) => string

/** "3 V", "330 Ω", "1 kΩ": the compact value tag (tray and selection button); numbers follow the UI language. */
export function valueLabel(t: Translate, locale: string, kind: PlaceableKind, params: PartParams): string | null {
  const fmt = (n: number) => new Intl.NumberFormat(INTL_TAG[toLocale(locale)], { maximumFractionDigits: 1 }).format(n)
  if (kind === 'battery' && params.voltage) return t('units.volts', { value: fmt(params.voltage) })
  if (kind === 'resistor' && params.ohms) return params.ohms >= 1000 ? t('units.kohms', { value: fmt(params.ohms / 1000) }) : t('units.ohms', { value: fmt(params.ohms) })
  return null
}
