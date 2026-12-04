// Names the Taller libre gives circuits on its own. Localized content rather than i18n messages: the
// sandbox store makes these names (outside any component) and must read back the number in either language.
import type { Localized } from './schema'

/** A new circuit: "Mi circuito 3". */
export const AUTO_NAME: Localized = { es: 'Mi circuito {n}', en: 'My circuit {n}' }
/** A finished project copied into the Taller libre. */
export const FROM_PROJECT: Localized = { es: 'Circuito de {title}', en: 'Circuit from {title}' }
