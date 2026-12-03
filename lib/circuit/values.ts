import type { PartParams } from '../../engine/types'
import type { PlaceableKind } from './doc'
import { PART_DEFS } from './parts'
import { toLocale, type Locale } from '../locale'

// The values a kid can switch a part between from the workbench are fixed, kid-friendly sets (spec §6), in PART_DEFS.
type ValueKey = 'voltage' | 'ohms'
/** The param a kind's value button sets, or null when the part has no switchable value. */
function valueKey(kind: PlaceableKind): ValueKey | null {
  const first = PART_DEFS[kind].values?.[0]
  return first ? (Object.keys(first)[0] as ValueKey) : null
}

export const hasValue = (kind: PlaceableKind): boolean => valueKey(kind) !== null

/** The params after one tap on the value button, or null when the part has no switchable value. */
export function nextValue(kind: PlaceableKind, params: PartParams): PartParams | null {
  const key = valueKey(kind)
  if (!key) return null
  const values = PART_DEFS[kind].values!
  // The next higher value (also from anything off the list), else back to the lowest.
  return { ...(values.find((v) => v[key]! > (params[key] ?? 0)) ?? values[0]!) }
}

// Intl tag per UI language (Spanish numbers use the Latin American format).
const INTL_TAG: Record<Locale, string> = { es: 'es-419', en: 'en' }

type Translate = (key: string, named?: Record<string, unknown>) => string

/** "3 V", "330 Ω", "1 kΩ": the compact value tag (tray and selection button); numbers follow the UI language. */
export function valueLabel(t: Translate, locale: string, kind: PlaceableKind, params: PartParams): string | null {
  const fmt = (n: number) => new Intl.NumberFormat(INTL_TAG[toLocale(locale)], { maximumFractionDigits: 1 }).format(n)
  const key = valueKey(kind)
  if (key === 'voltage' && params.voltage) return t('units.volts', { value: fmt(params.voltage) })
  if (key === 'ohms' && params.ohms) return params.ohms >= 1000 ? t('units.kohms', { value: fmt(params.ohms / 1000) }) : t('units.ohms', { value: fmt(params.ohms) })
  return null
}
