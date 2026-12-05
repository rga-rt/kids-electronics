// World 2 — "Control". Spanish is written first, directly in neutral Latin American Spanish; English is
// written separately. Guided steps and hints are at most 25 words. `{name}` is the kid's name (see
// content/schema.ts). The trays carry the values; the text names a battery by its voltage only where the kid
// must pick one (w2-p5). Trays match the hand-built circuits in tests/unit/fixtures/world2-docs.ts.
// Steps for switch, button and knob goals ask the kid to try them out: the player waits for that
// (lib/controlTest.ts).
import type { Project } from './schema'
import type { TrayItem } from '../lib/circuit/doc'

const battery3: TrayItem = { kind: 'battery', params: { voltage: 3 } }
const battery9: TrayItem = { kind: 'battery', params: { voltage: 9 } }
const lamp: TrayItem = { kind: 'lamp', params: {} }
const led: TrayItem = { kind: 'led', params: { color: 'red' } }
const toggle: TrayItem = { kind: 'switch', params: { closed: false } }
const button: TrayItem = { kind: 'button', params: { closed: false } }
const resistor330: TrayItem = { kind: 'resistor', params: { ohms: 330 } }
const knob1k: TrayItem = { kind: 'knob', params: { ohms: 1000 } }
const knob50: TrayItem = { kind: 'knob', params: { ohms: 50 } }
const buzzer: TrayItem = { kind: 'buzzer', params: {} }
const motor: TrayItem = { kind: 'motor', params: {} }

export const WORLD_2: Project[] = [
  {
    id: 'w2-p1',
    world: 2,
    order: 1,
    title: { es: 'La perilla mágica', en: 'The magic knob' },
    intro: {
      es: 'Una perilla es una resistencia que cambia cuando la giras. ¡Con ella decides cuánto brilla el LED!',
      en: 'A dimmer knob is a resistor that changes as you turn it. With it, you decide how bright the LED glows!',
    },
    tray: [battery9, resistor330, led, knob1k],
    guided: [
      {
        text: { es: 'Pon la pila, la resistencia y un LED en el taller.', en: 'Put the battery, the resistor and an LED on the workbench.' },
        check: {
          type: 'allOf',
          checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'resistor' }, { type: 'hasPart', kind: 'led' }],
        },
      },
      {
        text: {
          es: 'Trae la perilla. Tiene tres patas: una en cada punta y la pata central. Vas a usar una punta y la pata central.',
          en: 'Bring the knob. It has three legs: one at each end and the middle leg. You’ll use one end and the middle leg.',
        },
        check: { type: 'hasPart', kind: 'knob' },
        highlight: 'knob',
      },
      {
        text: {
          es: 'Une en fila: el + de la pila, la perilla, la resistencia y la pata + del LED. Su pata − va al −.',
          en: 'Connect in a row: the battery’s +, the knob, the resistor and the LED’s + leg. Its − leg goes to the −.',
        },
        check: { type: 'lit', kind: 'led' },
      },
      {
        text: {
          es: 'Gira la perilla de un lado al otro. ¿El LED no cambia? Pasa un cable a la pata central.',
          en: 'Turn the knob from one side to the other. Does the LED stay the same? Move one wire to the middle leg.',
        },
        check: { type: 'knobControls', kind: 'led' },
        highlight: 'knob',
      },
    ],
    challenge: {
      goal: { es: 'Que la perilla controle dos LEDs a la vez.', en: 'Make the knob control two LEDs at once.' },
      tray: [battery9, resistor330, led, knob1k],
      check: { type: 'knobControls', kind: 'led', count: 2, spread: 0.3 },
      hints: [
        {
          es: '{name}, la perilla controla todo lo que está en su camino. ¿Cabe otro LED ahí?',
          en: '{name}, the knob controls everything on its path. Is there room for another LED?',
        },
        {
          es: 'Trae otro LED. Ponlo en el mismo camino, justo después del primero, como los vagones de un tren.',
          en: 'Bring another LED. Put it on the same path, right after the first one, like train cars.',
        },
        {
          es: 'Borra el segundo LED y el cable del primero al −. Ahí, une la pata + de otro LED. Su otra pata, al −.',
          en: 'Delete the second LED and the first LED’s wire to the −. Put a new LED’s + leg there. Its other leg, to the −.',
        },
      ],
    },
    learned: {
      es: 'La perilla es una resistencia que cambia al girarla. Así funcionan las perillas de volumen y las que bajan la luz.',
      en: 'A knob is a resistor you change by turning it. That’s how volume knobs and light dimmers work.',
    },
  },
  {
    id: 'w2-p2',
    world: 2,
    order: 2,
    title: { es: 'En fila o lado a lado', en: 'In a row or side by side' },
    intro: {
      es: 'Hay dos formas de unir dos focos: en fila o lado a lado. ¿Con cuál brillan más? ¡Vamos a ver!',
      en: 'There are two ways to connect two lamps: in a row or side by side. Which makes them brighter? Let’s find out!',
    },
    tray: [battery3, lamp],
    guided: [
      {
        text: { es: 'Pon la pila en el taller.', en: 'Put the battery on the workbench.' },
        check: { type: 'hasPart', kind: 'battery' },
        highlight: 'battery',
      },
      {
        text: { es: 'Ahora trae dos focos.', en: 'Now bring two lamps.' },
        check: { type: 'hasPart', kind: 'lamp', count: 2 },
        highlight: 'lamp',
      },
      {
        text: {
          es: 'Únelos en fila: el + de la pila, un foco, el otro foco y de vuelta al −. ¿Cómo brillan?',
          en: 'Connect them in a row: the battery’s +, one lamp, the other lamp, and back to the −. How bright are they?',
        },
        check: { type: 'lit', kind: 'lamp', count: 2, max: 0.4 },
      },
    ],
    challenge: {
      goal: { es: 'Haz que dos focos brillen tan fuerte como uno solo.', en: 'Make two lamps glow as bright as one on its own.' },
      tray: [battery3, lamp],
      check: { type: 'lit', kind: 'lamp', count: 2, min: 0.6 },
      hints: [
        {
          es: '{name}, en fila, los dos focos se reparten la fuerza de la pila. ¿Y si cada uno tiene su propio camino?',
          en: '{name}, in a row, the two lamps share the battery’s push. What if each one had its own path?',
        },
        {
          es: 'Pon los focos lado a lado: cada uno con sus propios cables al + y al − de la pila.',
          en: 'Put the lamps side by side: each one gets its own wires to the battery’s + and −.',
        },
        {
          es: 'Borra los cables. Une una punta de cada foco con el +, y la otra punta de cada foco con el −.',
          en: 'Delete the wires. Connect one end of each lamp to the +, and the other end of each lamp to the −.',
        },
      ],
    },
    learned: {
      es: 'En fila, los focos se reparten la fuerza de la pila y brillan poco. Lado a lado, cada uno brilla fuerte.',
      en: 'In a row, lamps share the battery’s push and glow dimly. Side by side, each one glows bright.',
    },
  },
  {
    id: 'w2-p3',
    world: 2,
    order: 3,
    title: { es: 'El timbre', en: 'The doorbell' },
    intro: {
      es: 'Un timbre es un botón y un zumbador. Aprietas el botón y… ¡suena! Vamos a armar uno.',
      en: 'A doorbell is just a button and a buzzer. Press the button and… it rings! Let’s build one.',
    },
    // 3 V from the start: the doorbell carries over into the challenge, and a lamp pops at 9 V.
    tray: [battery3, button, buzzer],
    guided: [
      {
        text: { es: 'Pon la pila y el zumbador en el taller.', en: 'Put the battery and the buzzer on the workbench.' },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'buzzer' }] },
        highlight: 'buzzer',
      },
      {
        text: { es: 'Trae el botón. Con él vas a tocar el timbre.', en: 'Bring the button. You’ll ring the bell with it.' },
        check: { type: 'hasPart', kind: 'button' },
        highlight: 'button',
      },
      {
        text: {
          es: 'Une la pila, el botón y el zumbador, de ida y vuelta. Mantén apretado el botón y luego suéltalo. ¿Qué pasa?',
          en: 'Wire the battery, button and buzzer into a loop. Hold the button down, then let go. What happens?',
        },
        check: { type: 'controls', control: 'button', kind: 'buzzer' },
        highlight: 'button',
      },
    ],
    challenge: {
      goal: { es: 'Un timbre que también prende una luz.', en: 'A doorbell that also turns on a light.' },
      tray: [battery3, button, buzzer, lamp],
      check: {
        type: 'allOf',
        checks: [{ type: 'controls', control: 'button', kind: 'buzzer' }, { type: 'controls', control: 'button', kind: 'lamp' }],
      },
      hints: [
        {
          es: '{name}, el botón tiene que prender el zumbador y el foco a la vez. ¿Por dónde le llega la corriente a cada uno?',
          en: '{name}, the button has to turn on the buzzer and the lamp together. How does current reach each one?',
        },
        {
          es: 'Trae el foco. Después del botón, arma dos caminos: uno por el zumbador y otro por el foco.',
          en: 'Bring the lamp. After the button, make two paths: one through the buzzer and one through the lamp.',
        },
        {
          es: 'Borra los cables. Une pila, botón y zumbador, de ida y vuelta. Luego une cada punta del foco con una punta del zumbador. ¡Aprieta!',
          en: 'Delete the wires. Wire battery, button and buzzer into a loop. Then connect each lamp end to one buzzer end. Press!',
        },
      ],
    },
    learned: {
      es: 'Un solo botón puede controlar varias cosas a la vez. Así, tu timbre suena y se prende una luz.',
      en: 'One button can control several things at once. That way, your doorbell rings and a light comes on.',
    },
  },
  {
    id: 'w2-p4',
    world: 2,
    order: 4,
    title: { es: 'El ventilador', en: 'The fan' },
    intro: {
      es: 'Un motor convierte la corriente en movimiento. ¡Con una hélice, se vuelve un ventilador!',
      en: 'A motor turns current into motion. Add a propeller and it becomes a fan!',
    },
    tray: [battery3, motor, toggle],
    guided: [
      {
        text: {
          es: 'Pon la pila y el motor en el taller. Fíjate en el punto rojo: es el lado + del motor.',
          en: 'Put the battery and the motor on the workbench. See the red dot? That’s the motor’s + side.',
        },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'motor' }] },
        highlight: 'motor',
      },
      {
        text: { es: 'Trae el interruptor. Ponlo entre la pila y el motor.', en: 'Bring the switch. Put it between the battery and the motor.' },
        check: { type: 'hasPart', kind: 'switch' },
        highlight: 'switch',
      },
      {
        text: {
          es: 'Une el + de la pila con el interruptor, el interruptor con el punto rojo, y la otra punta con el −. Toca el interruptor.',
          en: 'Connect the battery’s + to the switch, the switch to the red dot, and the other end to the −. Tap the switch.',
        },
        check: { type: 'spins', direction: 'forward' },
      },
      {
        text: {
          es: 'Toca el interruptor para apagar y prender el ventilador. Déjalo girando. ¿Hacia qué lado gira?',
          en: 'Tap the switch to turn the fan off and on. Leave it spinning. Which way does it turn?',
        },
        check: { type: 'allOf', checks: [{ type: 'controls', control: 'switch', kind: 'motor' }, { type: 'spins', direction: 'forward' }] },
        highlight: 'switch',
      },
    ],
    challenge: {
      goal: { es: 'Haz que el ventilador gire al revés.', en: 'Make the fan spin the other way.' },
      tray: [battery3, motor, toggle],
      check: { type: 'spins', direction: 'backward' },
      hints: [
        {
          es: '{name}, el punto rojo marca el lado + del motor. ¿Qué pasa si lo conectas al revés?',
          en: '{name}, the red dot marks the motor’s + side. What happens if you wire it the other way round?',
        },
        {
          es: 'Intercambia los dos cables del motor: el del punto rojo y el de la otra punta.',
          en: 'Swap the motor’s two wires: the one on the red dot and the one on the other end.',
        },
        {
          es: 'Borra los dos cables del motor. Une el interruptor con la punta sin punto rojo, y el punto rojo con el −.',
          en: 'Delete both of the motor’s wires. Connect the switch to the end without the red dot, and the red dot to the −.',
        },
      ],
    },
    learned: {
      es: 'El motor gira hacia un lado o hacia el otro según cómo lo conectes. Si intercambias sus cables, gira al revés.',
      en: 'A motor spins one way or the other depending on how you wire it. Swap its wires and it spins backwards.',
    },
  },
  {
    id: 'w2-p5',
    world: 2,
    order: 5,
    title: { es: 'El platillo volador', en: 'The flying saucer' },
    intro: {
      es: '¡La hélice de este motor puede salir volando, como un platillo volador! Primero, hazla girar.',
      en: 'This motor’s propeller can fly off like a flying saucer! First, get it spinning.',
    },
    tray: [battery3, motor],
    guided: [
      {
        text: { es: 'Pon la pila en el taller.', en: 'Put the battery on the workbench.' },
        check: { type: 'hasPart', kind: 'battery' },
        highlight: 'battery',
      },
      {
        text: {
          es: 'Ahora trae el motor. Mira su hélice: ¡parece un platillo volador!',
          en: 'Now bring the motor. Look at its propeller: it looks like a flying saucer!',
        },
        check: { type: 'hasPart', kind: 'motor' },
        highlight: 'motor',
      },
      {
        text: {
          es: 'Une el + de la pila con el punto rojo del motor, y la otra punta con el −. ¡Mira cómo gira!',
          en: 'Connect the battery’s + to the motor’s red dot, and its other end to the −. Watch it spin!',
        },
        check: { type: 'lit', kind: 'motor' },
      },
    ],
    challenge: {
      goal: { es: '¡Haz que la hélice despegue!', en: 'Make the propeller take off!' },
      tray: [battery3, battery9, motor],
      check: { type: 'launched' },
      hints: [
        {
          es: '{name}, para despegar, la hélice tiene que girar muy, muy rápido. ¿Qué la haría girar más rápido?',
          en: '{name}, to take off, the propeller has to spin really, really fast. What could make it spin faster?',
        },
        {
          es: 'Una pila más fuerte empuja más corriente. Busca la pila de 9 V entre las piezas.',
          en: 'A stronger battery pushes more current. Look for the 9 V battery in the parts tray.',
        },
        {
          es: 'Cambia la pila de 3 V por la de 9 V. Une su + con el punto rojo, y su − con la otra punta.',
          en: 'Swap the 3 V battery for the 9 V one. Connect its + to the red dot, and its − to the other end.',
        },
      ],
    },
    learned: {
      es: 'Mientras más fuerte empuja la pila, más rápido gira el motor. ¡Con mucha fuerza, la hélice despega!',
      en: 'The harder the battery pushes, the faster the motor spins. With enough push, the propeller takes off!',
    },
  },
  {
    id: 'w2-p6',
    world: 2,
    order: 6,
    title: { es: 'Control total', en: 'Total control' },
    intro: {
      es: 'Ya conoces la perilla, el motor y el interruptor. ¡Ahora úsalos juntos para controlar tu ventilador!',
      en: 'You know the knob, the motor and the switch. Now use them together to control your fan!',
    },
    // Only the 50 Ω knob: the 1 kΩ one lets too little current through to move the motor.
    tray: [battery9, knob50, motor],
    guided: [
      {
        text: { es: 'Pon la pila y el motor en el taller.', en: 'Put the battery and the motor on the workbench.' },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'motor' }] },
      },
      {
        text: {
          es: 'Trae la perilla. Esta es especial para motores: deja pasar mucha corriente.',
          en: 'Bring the knob. This one is made for motors: it lets lots of current through.',
        },
        check: { type: 'hasPart', kind: 'knob' },
        highlight: 'knob',
      },
      {
        text: {
          es: 'Une en fila: el + de la pila, la perilla, el motor y el −. En la perilla, usa una punta y la pata central.',
          en: 'Connect in a row: the battery’s +, the knob, the motor and the −. On the knob, use one end and the middle leg.',
        },
        check: { type: 'lit', kind: 'motor' },
      },
      {
        text: {
          es: 'Gira la perilla de un lado al otro. ¿El ventilador no cambia? Pasa un cable a la pata central.',
          en: 'Turn the knob from one side to the other. Does the fan stay the same? Move one wire to the middle leg.',
        },
        check: { type: 'knobControls', kind: 'motor' },
        highlight: 'knob',
      },
    ],
    challenge: {
      goal: { es: 'Ventilador con perilla y un interruptor para apagarlo.', en: 'A fan with a knob, and a switch to turn it off.' },
      tray: [battery9, knob50, motor, toggle],
      check: {
        type: 'allOf',
        checks: [{ type: 'knobControls', kind: 'motor' }, { type: 'controls', control: 'switch', kind: 'motor' }],
      },
      hints: [
        {
          es: '{name}, el interruptor corta el camino. ¿Dónde lo pondrías para que apague el ventilador?',
          en: '{name}, a switch breaks the path. Where would you put it so it turns the fan off?',
        },
        {
          es: 'Pon el interruptor en el mismo camino, en fila con la perilla y el motor.',
          en: 'Put the switch on the same path, in a row with the knob and the motor.',
        },
        {
          es: 'Borra el cable del + de la pila. Une el + al interruptor, y el interruptor a la pata que tenía ese cable. ¡Pruébalos!',
          en: 'Delete the wire on the battery’s +. Connect the + to the switch, and the switch to the leg that had that wire. Try both!',
        },
      ],
    },
    learned: {
      es: 'Con la perilla eliges qué tan rápido gira el ventilador, y con el interruptor lo apagas. ¡Así funcionan muchos ventiladores!',
      en: 'The knob sets how fast the fan spins, and the switch turns it off. That’s how lots of real fans work!',
    },
  },
]
