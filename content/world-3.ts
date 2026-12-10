// World 3, "Sensores". Spanish is written first, directly in neutral Latin American Spanish; English is
// written separately. Guided steps and hints are at most 25 words. `{name}` is the kid's name (see
// content/schema.ts). Everything runs on 9 V except w3-p1. The trays match the hand-built circuits in
// tests/unit/fixtures/world3-docs.ts. A touch pad (100 kΩ) straight to an LED is too dim, so the touch
// projects put a transistor behind the pad. Two measuring goals in a row differ, because a reading that is
// already on the meter when a goal starts is not sent again.
import type { Project } from './schema'
import type { TrayItem } from '../lib/circuit/doc'

const battery15: TrayItem = { kind: 'battery', params: { voltage: 1.5 } }
const battery3: TrayItem = { kind: 'battery', params: { voltage: 3 } }
const battery9: TrayItem = { kind: 'battery', params: { voltage: 9 } }
const lamp: TrayItem = { kind: 'lamp', params: {} }
const led: TrayItem = { kind: 'led', params: { color: 'red' } }
const button: TrayItem = { kind: 'button', params: { closed: false } }
const resistor330: TrayItem = { kind: 'resistor', params: { ohms: 330 } }
const resistor1k: TrayItem = { kind: 'resistor', params: { ohms: 1000 } }
const resistor10k: TrayItem = { kind: 'resistor', params: { ohms: 10000 } }
const buzzer: TrayItem = { kind: 'buzzer', params: {} }
const motor: TrayItem = { kind: 'motor', params: {} }
const transistor: TrayItem = { kind: 'transistor', params: {} }
const ldr: TrayItem = { kind: 'ldr', params: {} }
const touch: TrayItem = { kind: 'touch', params: {} }
const reed: TrayItem = { kind: 'reed', params: {} }
const magnet: TrayItem = { kind: 'magnet', params: {} }

export const WORLD_3: Project[] = [
  {
    id: 'w3-p1',
    world: 3,
    order: 1,
    title: { es: 'El medidor', en: 'The meter' },
    intro: {
      es: 'El multímetro mide la electricidad. Con él verás cuánto empuja una pila y cuánta corriente pasa por un foco.',
      en: 'The multimeter measures electricity. With it you’ll see how hard a battery pushes and how much current a lamp takes.',
    },
    tray: [battery3, lamp],
    guided: [
      {
        text: { es: 'Pon la pila de 3 V en el taller.', en: 'Put the 3 V battery on the workbench.' },
        check: { type: 'hasPart', kind: 'battery' },
        highlight: 'battery',
      },
      {
        text: {
          es: 'Toca el botón del multímetro. Pon la sonda roja en el + de la pila y la negra en el −. ¿Cuántos voltios (V) marca?',
          en: 'Tap the multimeter button. Put the red probe on the battery’s + and the black one on its −. How many volts (V)?',
        },
        check: { type: 'measured', quantity: 'volts', min: 2.7, max: 3.2 },
      },
      {
        text: { es: 'Trae un foco y únelo a la pila, de ida y vuelta. ¡Se prende!', en: 'Bring a lamp and connect it to the battery in a loop. It lights up!' },
        check: { type: 'lit', kind: 'lamp' },
        highlight: 'lamp',
      },
      {
        text: {
          es: 'Ahora mide la corriente: toca un cable del circuito. ¿Cuántos miliamperios (mA) marca?',
          en: 'Now measure the current: tap a wire in the circuit. How many milliamps (mA) does it show?',
        },
        check: { type: 'measured', quantity: 'amps', min: 0.2, max: 0.35 },
      },
    ],
    challenge: {
      goal: { es: 'Quita el foco y haz que el multímetro marque 4,5 V con las dos pilas.', en: 'Remove the lamp, then make the multimeter read 4.5 V with the two batteries.' },
      tray: [battery3, battery15],
      check: { type: 'measured', quantity: 'volts', min: 4.4, max: 4.6 },
      hints: [
        {
          es: '{name}, dos pilas en fila suman su fuerza. ¿Cómo las unirías para que se sumen?',
          en: '{name}, two batteries in a row add their push. How would you connect them so they add up?',
        },
        {
          es: 'Trae la pila de 1,5 V. Une el − de una pila con el + de la otra. Después, mide.',
          en: 'Bring the 1.5 V battery. Connect one battery’s − to the other’s +. Then measure.',
        },
        {
          es: 'Quita el foco. Une el − de la pila de 3 V con el + de la de 1,5 V. Mide entre los extremos libres.',
          en: 'Remove the lamp. Connect the 3 V battery’s − to the 1.5 V battery’s +. Measure between the free ends.',
        },
      ],
    },
    learned: {
      es: 'El multímetro mide voltios y corriente. Dos pilas en fila suman sus voltios: 3 más 1,5 son 4,5.',
      en: 'The multimeter measures volts and current. Two batteries in a row add their volts: 3 plus 1.5 makes 4.5.',
    },
  },
  {
    id: 'w3-p2',
    world: 3,
    order: 2,
    title: { es: 'El ojo de luz', en: 'The light eye' },
    intro: {
      es: 'Un sensor de luz es una resistencia que cambia con la luz. Con él, tu LED sabe cuándo es de día.',
      en: 'A light sensor is a resistor that changes with light. With it, your LED knows when it’s daytime.',
    },
    tray: [battery9, resistor330, led, ldr],
    guided: [
      {
        text: {
          es: 'Trae el sensor de luz. Con mucha luz deja pasar corriente, y en la oscuridad casi nada.',
          en: 'Bring the light sensor. In bright light it lets current through, and in the dark almost none.',
        },
        check: { type: 'hasPart', kind: 'ldr' },
        highlight: 'ldr',
      },
      {
        text: {
          es: 'En fila: + de la pila, resistencia, sensor y pata + del LED. Su pata − va al −. Desliza el control del sensor.',
          en: 'Connect in a row: the battery’s +, resistor, sensor and the LED’s + leg. Its − leg to the −. Slide the sensor’s control.',
        },
        check: { type: 'responds', to: 'light', kind: 'led' },
      },
    ],
    challenge: {
      goal: { es: 'Un zumbador que suene con luz y se calle en la oscuridad.', en: 'A buzzer that sounds in the light and goes quiet in the dark.' },
      tray: [battery9, resistor330, ldr, buzzer],
      check: { type: 'responds', to: 'light', kind: 'buzzer' },
      hints: [
        {
          es: '{name}, ahora tiene que sonar algo en vez de brillar. ¿Qué pieza podría ocupar el lugar del LED?',
          en: '{name}, now something has to sound instead of glow. Which part could take the LED’s place?',
        },
        {
          es: 'Trae el zumbador. Va donde estaba el LED: después del sensor de luz y antes del −.',
          en: 'Bring the buzzer. It goes where the LED was: after the light sensor and before the −.',
        },
        {
          es: 'Borra el LED. Une el sensor de luz con una punta del zumbador, y la otra punta del zumbador con el −.',
          en: 'Delete the LED. Connect the light sensor to one buzzer end, and the other buzzer end to the −.',
        },
      ],
    },
    learned: {
      es: 'El sensor de luz cambia su resistencia con la luz. Así tu circuito puede sentir si es de día o de noche.',
      en: 'The light sensor changes its resistance with light. That way your circuit can sense day and night.',
    },
  },
  {
    id: 'w3-p3',
    world: 3,
    order: 3,
    title: { es: 'El transistor', en: 'The transistor' },
    intro: {
      es: 'Un transistor es un interruptor sin partes que se mueven. Una corriente chiquita en su base controla una grande.',
      en: 'A transistor is a switch with no moving parts. A tiny current into its base controls a big one.',
    },
    tray: [battery9, button, resistor10k, resistor330, led, transistor],
    guided: [
      {
        text: {
          es: 'Trae el transistor. Sus tres patas son la base (B), el colector (C) y el emisor (E).',
          en: 'Bring the transistor. Its three legs are the base (B), the collector (C) and the emitter (E).',
        },
        check: { type: 'hasPart', kind: 'transistor' },
        highlight: 'transistor',
      },
      {
        text: {
          es: 'Camino 1: + de la pila, botón, 10 kΩ, base. Camino 2: +, 330 Ω, LED (pata +), colector. Emisor al −. ¡Prueba el botón!',
          en: 'Path 1: battery +, button, 10 kΩ, base. Path 2: +, 330 Ω, LED (+ leg), collector. Emitter to the −. Try the button!',
        },
        check: { type: 'controls', control: 'button', kind: 'led' },
        highlight: 'button',
      },
      {
        text: {
          es: 'Con el multímetro, toca el cable que llega a la base. Luego mantén apretado el botón. ¿Cuántos mA marca?',
          en: 'With the multimeter, tap the wire that goes to the base. Then hold the button down. How many mA does it show?',
        },
        check: { type: 'measured', quantity: 'amps', min: 0.0005, max: 0.0012 },
      },
      {
        text: {
          es: 'Suelta el botón. Ahora toca un cable del LED. Luego mantén apretado el botón. ¿Cuántos mA marca? ¡Es mucho más!',
          en: 'Let go of the button. Now tap a wire on the LED. Then hold the button down again. How many mA? It’s much more!',
        },
        check: { type: 'measured', quantity: 'amps', min: 0.018, max: 0.025 },
      },
    ],
    challenge: {
      goal: { es: 'Que el botón haga girar el motor con fuerza, usando el transistor.', en: 'Make the button spin the motor properly, using the transistor.' },
      tray: [battery9, button, resistor1k, resistor10k, motor, transistor],
      check: { type: 'controls', control: 'button', kind: 'motor', min: 0.5 },
      hints: [
        {
          es: '{name}, el motor pide mucha más corriente que un LED. Ponlo en lugar del LED y pruébalo.',
          en: '{name}, a motor takes much more current than an LED. Put it where the LED was and try it.',
        },
        {
          es: '¿Gira flojito? A la base le llega poca corriente. Una resistencia más chica, de 1 kΩ, deja pasar más.',
          en: 'Is it spinning weakly? Too little current reaches the base. A smaller 1 kΩ resistor lets more through.',
        },
        {
          es: 'Quita el LED y su resistencia. Motor entre el + de la pila y el colector. En la base, cambia 10 kΩ por 1 kΩ.',
          en: 'Remove the LED and its resistor. Motor between the battery’s + and the collector. At the base, swap 10 kΩ for 1 kΩ.',
        },
      ],
    },
    learned: {
      es: 'Un transistor usa una corriente chiquita para controlar una grande. Así un botón suave mueve un motor fuerte.',
      en: 'A transistor uses a tiny current to control a big one. That’s how a light touch on a button runs a strong motor.',
    },
  },
  {
    id: 'w3-p4',
    world: 3,
    order: 4,
    title: { es: 'Luz de noche', en: 'Night light' },
    intro: {
      es: 'Con un sensor de luz y un transistor, tu LED se prende solito cuando oscurece.',
      en: 'With a light sensor and a transistor, your LED turns on by itself when it gets dark.',
    },
    tray: [battery9, resistor10k, resistor330, led, ldr, transistor],
    guided: [
      {
        text: {
          es: 'Trae el sensor de luz. Esta vez vigilará la base del transistor.',
          en: 'Bring the light sensor. This time it will watch the transistor’s base.',
        },
        check: { type: 'hasPart', kind: 'ldr' },
        highlight: 'ldr',
      },
      {
        text: {
          es: 'Base: 10 kΩ al + y sensor de luz al −. Colector: LED y 330 Ω hasta el +. Emisor al −. ¡Tapa el sensor!',
          en: 'Base: 10 kΩ to +, sensor to −. Collector: LED and 330 Ω to +. Emitter to −. Cover the sensor!',
        },
        check: { type: 'responds', to: 'dark', kind: 'led' },
      },
    ],
    challenge: {
      goal: { es: 'Una luz de noche con dos LEDs.', en: 'A night light with two LEDs.' },
      tray: [battery9, resistor10k, resistor330, led, ldr, transistor],
      check: { type: 'responds', to: 'dark', kind: 'led', count: 2 },
      hints: [
        {
          es: '{name}, un transistor puede prender más de un LED. Cada LED necesita su propio camino y su resistencia.',
          en: '{name}, a transistor can light more than one LED. Each LED needs its own path and its own resistor.',
        },
        {
          es: 'Trae otro LED y otra resistencia de 330 Ω. Van en un camino nuevo, igual que los primeros.',
          en: 'Bring another LED and another 330 Ω resistor. They go on a new path, just like the first ones.',
        },
        {
          es: 'Une la resistencia nueva al + de la pila y a la pata + del LED nuevo. Su pata − va al colector.',
          en: 'Connect the new resistor to the battery’s + and to the new LED’s + leg. Its − leg goes to the collector.',
        },
      ],
    },
    learned: {
      es: 'Un sensor de luz y un transistor sienten la oscuridad. Así se prenden solas las luces de noche.',
      en: 'A light sensor and a transistor can sense the dark. That’s how night lights turn on by themselves.',
    },
  },
  {
    id: 'w3-p5',
    world: 3,
    order: 5,
    title: { es: 'Alarma de puerta', en: 'Door alarm' },
    intro: {
      es: 'Un imán cierra un interruptor de láminas sin tocarlo. Si el imán se aleja, ¡la alarma suena!',
      en: 'A magnet closes a reed switch without touching it. If the magnet moves away, the alarm sounds!',
    },
    tray: [battery9, resistor10k, reed, magnet, buzzer, transistor],
    guided: [
      {
        text: {
          es: 'Trae el interruptor de láminas y el imán. El imán lo cierra desde lejos.',
          en: 'Bring the reed switch and the magnet. The magnet closes it from a distance.',
        },
        check: { type: 'hasPart', kind: 'reed' },
        highlight: 'reed',
      },
      {
        text: {
          es: 'Base: 10 kΩ al + y el interruptor de láminas al −. Colector: zumbador hasta el +. Emisor al −. ¡Acerca el imán y aléjalo!',
          en: 'Base: 10 kΩ to +, reed switch to −. Collector: buzzer to +. Emitter to −. Bring the magnet close, then away!',
        },
        check: { type: 'responds', to: 'magnetAway', kind: 'buzzer' },
      },
    ],
    challenge: {
      goal: { es: 'Una alarma con zumbador y una luz LED a la vez.', en: 'An alarm with a buzzer and an LED light together.' },
      tray: [battery9, resistor10k, resistor330, led, reed, magnet, buzzer, transistor],
      check: {
        type: 'allOf',
        checks: [{ type: 'responds', to: 'magnetAway', kind: 'buzzer' }, { type: 'responds', to: 'magnetAway', kind: 'led' }],
      },
      hints: [
        {
          es: '{name}, el zumbador y el LED pueden compartir el transistor. Cada uno va en su propio camino al colector.',
          en: '{name}, the buzzer and the LED can share the transistor. Each one goes on its own path to the collector.',
        },
        {
          es: 'Trae un LED y una resistencia de 330 Ω. Van juntos en un camino nuevo, al lado del zumbador.',
          en: 'Bring an LED and a 330 Ω resistor. They go together on a new path, beside the buzzer.',
        },
        {
          es: 'Une la resistencia al + de la pila y a la pata + del LED. La pata − del LED va al colector.',
          en: 'Connect the resistor to the battery’s + and to the LED’s + leg. The LED’s − leg goes to the collector.',
        },
      ],
    },
    learned: {
      es: 'Un imán puede cerrar o abrir un interruptor sin tocarlo. ¡Así saben las alarmas si una puerta se abrió!',
      en: 'A magnet can close or open a switch without touching it. That’s how alarms know a door was opened!',
    },
  },
  {
    id: 'w3-p6',
    world: 3,
    order: 6,
    title: { es: 'El botón mágico', en: 'The magic button' },
    intro: {
      es: 'Tu dedo deja pasar un poquito de corriente. ¡Con un transistor, alcanza para prender una luz!',
      en: 'Your finger lets a tiny bit of current through. With a transistor, that’s enough to light a light!',
    },
    tray: [battery9, resistor330, led, touch, transistor],
    guided: [
      {
        text: {
          es: 'Trae la placa táctil. Cuando la tocas, tu dedo deja pasar un poquito de corriente.',
          en: 'Bring the touch pad. When you touch it, your finger lets a tiny bit of current through.',
        },
        check: { type: 'hasPart', kind: 'touch' },
        highlight: 'touch',
      },
      {
        text: {
          es: 'Placa táctil del + de la pila a la base. Colector: LED y 330 Ω hasta el +. Emisor al −. ¡Toca la placa!',
          en: 'Touch pad from the battery’s + to the base. Collector: LED and 330 Ω up to the +. Emitter to the −. Touch the pad!',
        },
        check: { type: 'responds', to: 'touch', kind: 'led' },
      },
    ],
    challenge: {
      goal: { es: 'Que al tocar la placa suene el zumbador.', en: 'Make the buzzer sound when you touch the pad.' },
      tray: [battery9, resistor330, led, touch, buzzer, transistor],
      check: { type: 'responds', to: 'touch', kind: 'buzzer' },
      hints: [
        {
          es: '{name}, ahora tiene que sonar algo en vez de brillar. ¿Qué pieza podría ocupar el lugar del LED?',
          en: '{name}, now something has to sound instead of glow. Which part could take the LED’s place?',
        },
        {
          es: 'Trae el zumbador. Va donde estaba el LED: entre el + de la pila y el colector.',
          en: 'Bring the buzzer. It goes where the LED was: between the battery’s + and the collector.',
        },
        {
          es: 'Borra el LED y su resistencia. Une una punta del zumbador al + de la pila y la otra al colector.',
          en: 'Delete the LED and its resistor. Connect one buzzer end to the battery’s + and the other to the collector.',
        },
      ],
    },
    learned: {
      es: 'Tu dedo deja pasar muy poca corriente, pero un transistor la hace más grande. Así funcionan muchos botones táctiles.',
      en: 'Your finger lets very little current through, but a transistor makes it bigger. That’s how many touch buttons work.',
    },
  },
]
