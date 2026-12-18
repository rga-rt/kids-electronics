// The discoveries a kid earns by experimenting in free play. lib/discover.ts says when each one counts.
import type { Localized } from './schema'

export const DISCOVERY_IDS = ['pop', 'reversed', 'backwards', 'liftoff', 'series', 'parallel', 'stacked', 'band', 'lightSound', 'touch', 'magnet', 'meter', 'clock', 'count'] as const
export type DiscoveryId = (typeof DISCOVERY_IDS)[number]
export const DISCOVERY_COUNT = DISCOVERY_IDS.length

/** `found` says what happened, shown once earned. `riddle` makes a kid wonder, shown until then, and gives no steps. */
export interface Discovery { id: DiscoveryId; name: Localized; found: Localized; riddle: Localized }

// Each text is at most 25 words per language. Spanish is written first, English separately.
export const DISCOVERIES: readonly Discovery[] = [
  {
    id: 'pop',
    name: { es: '¡Pum!', en: 'Pop!' },
    found: { es: 'Una pieza hizo pum porque recibió más de lo que aguanta.', en: 'A part went pop because it got more than it can take.' },
    riddle: { es: '¿Cuánto aguanta una pieza antes de decir basta?', en: 'How much can a part take before it says enough?' },
  },
  {
    id: 'reversed',
    name: { es: 'Al revés', en: 'Wrong way round' },
    found: { es: 'Pusiste un LED al revés y no dejó pasar la corriente.', en: 'You put an LED in backwards, and it blocked the current.' },
    riddle: { es: '¿Le importa al LED hacia qué lado mira?', en: 'Does an LED care which way it faces?' },
  },
  {
    id: 'backwards',
    name: { es: 'Marcha atrás', en: 'Reverse gear' },
    found: { es: 'Tu motor giró hacia un lado y también hacia el otro.', en: 'Your motor spun one way and then the other way too.' },
    riddle: { es: '¿Un motor siempre gira hacia el mismo lado?', en: 'Does a motor always turn the same way?' },
  },
  {
    id: 'liftoff',
    name: { es: '¡Despegue!', en: 'Liftoff!' },
    found: { es: '¡Tu hélice salió volando!', en: 'Your propeller flew away!' },
    riddle: { es: 'Esa hélice sueña con volar. ¿Qué le falta?', en: 'That propeller dreams of flying. What is it missing?' },
  },
  {
    id: 'series',
    name: { es: 'En fila', en: 'Single file' },
    found: { es: 'Prendiste dos focos en fila: si quitas uno, el otro se apaga.', en: 'You lit two lamps in a row: take one out and the other goes dark.' },
    riddle: { es: '¿Pueden dos focos depender tanto que ninguno brille solo?', en: 'Can two lamps need each other so much that neither shines alone?' },
  },
  {
    id: 'parallel',
    name: { es: 'Cada uno su camino', en: 'Each on its own path' },
    found: { es: 'Prendiste dos focos con caminos propios: si quitas uno, el otro sigue brillando.', en: 'You gave two lamps their own paths: take one out and the other keeps shining.' },
    riddle: { es: '¿Pueden dos focos brillar sin necesitarse el uno al otro?', en: 'Can two lamps shine without needing each other at all?' },
  },
  {
    id: 'stacked',
    name: { es: 'Doble fuerza', en: 'Double power' },
    found: { es: 'Uniste dos pilas y sus voltios se sumaron.', en: 'You joined two batteries and their volts added up.' },
    riddle: { es: '¿Pueden dos pilas empujar más fuerte que una sola?', en: 'Can two batteries push harder than just one?' },
  },
  {
    id: 'band',
    name: { es: 'Orquesta', en: 'One-kid band' },
    found: { es: '¡Luz, sonido y movimiento al mismo tiempo!', en: 'Light, sound and motion, all at the same time!' },
    riddle: { es: '¿Puede un circuito hacer muchas cosas a la vez?', en: 'Can one circuit do lots of things at once?' },
  },
  {
    id: 'lightSound',
    name: { es: 'Luz que suena', en: 'Singing light' },
    found: { es: 'Cambiaste la luz y tu zumbador sonó y se calló.', en: 'You changed the light, and your buzzer sounded and went quiet.' },
    riddle: { es: '¿Puede la luz hacer ruido?', en: 'Can light make a noise?' },
  },
  {
    id: 'touch',
    name: { es: 'Dedo mágico', en: 'Magic finger' },
    found: { es: 'Con tu dedo en la placa táctil encendiste algo, y al soltar se apagó.', en: 'Your finger on the touch pad turned something on, and letting go turned it off.' },
    riddle: { es: '¿Tendrá tu dedo algún poder escondido?', en: 'Could your finger have a hidden power?' },
  },
  {
    id: 'magnet',
    name: { es: 'Imán secreto', en: 'Secret magnet' },
    found: { es: 'Moviste el imán y algo se prendió o se apagó sin que lo tocaras.', en: 'You moved the magnet, and something turned on or off without being touched.' },
    riddle: { es: '¿Se puede mandar en un circuito sin tocarlo?', en: 'Can you boss a circuit around without touching it?' },
  },
  {
    id: 'meter',
    name: { es: 'Medidor', en: 'Meter reader' },
    found: { es: 'Mediste voltios y corriente con el multímetro.', en: 'You measured volts and current with the multimeter.' },
    riddle: { es: 'La electricidad no se ve. ¿Habrá forma de ponerle números?', en: 'You cannot see electricity. Is there a way to give it numbers?' },
  },
  {
    id: 'clock',
    name: { es: 'El reloj', en: 'The clock' },
    found: { es: 'Tu circuito parpadeó solo, una y otra vez, sin que lo tocaras.', en: 'Your circuit blinked all by itself, again and again, without you touching it.' },
    riddle: { es: '¿Podrá un circuito llevar el tiempo por sí solo?', en: 'Can a circuit keep time all by itself?' },
  },
  {
    id: 'count',
    name: { es: 'Uno, dos, tres', en: 'One, two, three' },
    found: { es: 'Tu contador prendió las luces por turnos, una después de otra, y volvió a empezar.', en: 'Your counter lit the lights in turns, one after another, and started over.' },
    riddle: { es: '¿Podrá un chip contar y mostrar cada número con una luz distinta?', en: 'Could a chip count and show each number with a different light?' },
  },
]

const BY_ID = new Map(DISCOVERIES.map((d) => [d.id, d]))

export const findDiscovery = (id: DiscoveryId | null): Discovery | undefined => (id ? BY_ID.get(id) : undefined)
