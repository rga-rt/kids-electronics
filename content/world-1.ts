// World 1 — "El circuito" (the loop). Spanish is written first, directly in neutral Latin
// American Spanish; English is written separately. Guided steps and hints are at most 25 words.
// `{name}` is the kid's name (see content/schema.ts). No numbers or units in the text (the trays carry
// voltages and resistor values), except w1-p5's last hints, which name the tray labels "1 kΩ" and "330"
// so the "k" (a thousand) isn't misread as a small number.
import type { Project } from './schema'
import type { TrayItem } from '../lib/circuit/doc'

const battery3: TrayItem = { kind: 'battery', params: { voltage: 3 } }
const battery9: TrayItem = { kind: 'battery', params: { voltage: 9 } }
const lamp: TrayItem = { kind: 'lamp', params: {} }
const led: TrayItem = { kind: 'led', params: { color: 'red' } }
const toggle: TrayItem = { kind: 'switch', params: { closed: false } }
const button: TrayItem = { kind: 'button', params: { closed: false } }
const resistor330: TrayItem = { kind: 'resistor', params: { ohms: 330 } }
const resistor1k: TrayItem = { kind: 'resistor', params: { ohms: 1000 } }

export const WORLD_1: Project[] = [
  {
    id: 'w1-p1',
    world: 1,
    order: 1,
    title: { es: '¡Prende el foquito!', en: 'Light up the bulb!' },
    intro: {
      es: 'Para prender un foco, la corriente necesita un camino de ida y vuelta. ¡Vamos a construirlo!',
      en: 'To light a bulb, current needs a path that goes out and comes back. Let’s build one!',
    },
    tray: [battery3, lamp],
    guided: [
      {
        text: { es: 'Arrastra la pila desde las piezas hasta el taller.', en: 'Drag the battery from the parts tray onto the workbench.' },
        check: { type: 'hasPart', kind: 'battery' },
        highlight: 'battery',
      },
      {
        text: { es: 'Ahora trae el foco y ponlo cerca de la pila.', en: 'Now bring the lamp over and put it near the battery.' },
        check: { type: 'hasPart', kind: 'lamp' },
        highlight: 'lamp',
      },
      {
        text: {
          es: 'Con un cable, une el + de la pila con una punta del foco. Con otro, une la otra punta con el −.',
          en: 'Use a wire to connect the battery’s + to one end of the lamp. Use another to connect its other end to the −.',
        },
        check: { type: 'lit', kind: 'lamp' },
      },
    ],
    challenge: {
      goal: { es: 'Prende dos focos con una sola pila.', en: 'Light up two lamps with just one battery.' },
      tray: [battery3, lamp],
      check: { type: 'lit', kind: 'lamp', count: 2, min: 0.15 },
      hints: [
        {
          es: '{name}, la corriente sale de la pila y vuelve a ella. ¿Cabe otro foco en ese camino?',
          en: '{name}, current leaves the battery and comes back to it. Is there room for another lamp on that path?',
        },
        {
          es: 'Trae otro foco. Ponlo en el mismo camino, uno detrás del otro, como los vagones de un tren.',
          en: 'Bring another lamp. Put it on the same path, one after the other, like train cars.',
        },
        {
          es: 'Borra el cable que llega al −. Une el primer foco con el segundo, y el segundo con el −.',
          en: 'Delete the wire that goes to the −. Connect the first lamp to the second, and the second to the −.',
        },
      ],
    },
    learned: {
      es: 'Un circuito es un camino cerrado: la corriente sale de la pila, pasa por los focos y regresa.',
      en: 'A circuit is a closed loop: current leaves the battery, flows through the lamps and comes back.',
    },
  },
  {
    id: 'w1-p2',
    world: 1,
    order: 2,
    title: { es: 'El interruptor', en: 'The switch' },
    intro: {
      es: 'Un interruptor abre y cierra el camino de la corriente. ¡Con él decides cuándo se prende el foco!',
      en: 'A switch opens and closes the path for the current. With it, you decide when the lamp turns on!',
    },
    tray: [battery3, lamp, toggle],
    guided: [
      {
        text: { es: 'Pon la pila y el foco en el taller.', en: 'Put the battery and the lamp on the workbench.' },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'lamp' }] },
      },
      {
        text: { es: 'Ahora trae el interruptor. Ponlo entre la pila y el foco.', en: 'Now bring the switch. Put it between the battery and the lamp.' },
        check: { type: 'hasPart', kind: 'switch' },
        highlight: 'switch',
      },
      {
        text: {
          es: 'Une con cables: pila, interruptor, foco y de vuelta a la pila. Toca el interruptor para prender y apagar el foco.',
          en: 'Wire them up: battery, switch, lamp, and back to the battery. Tap the switch to turn the lamp on and off.',
        },
        check: { type: 'controls', control: 'switch', kind: 'lamp' },
        highlight: 'switch',
      },
    ],
    challenge: {
      goal: { es: 'Que el interruptor apague dos focos a la vez.', en: 'Make the switch turn off two lamps at once.' },
      tray: [battery3, lamp, toggle],
      check: { type: 'controls', control: 'switch', kind: 'lamp', count: 2 },
      hints: [
        {
          es: '{name}, el interruptor solo apaga lo que está en su camino. ¿Por dónde pasa la corriente de cada foco?',
          en: '{name}, the switch only turns off what’s on its path. Which way does the current go for each lamp?',
        },
        {
          es: 'Trae otro foco. Toda la corriente tiene que pasar por el interruptor antes de llegar a los focos.',
          en: 'Bring another lamp. All the current has to go through the switch before it reaches the lamps.',
        },
        {
          es: 'Arma un solo camino: pila, interruptor, foco, otro foco y de vuelta a la pila.',
          en: 'Build one single loop: battery, switch, lamp, another lamp, and back to the battery.',
        },
      ],
    },
    learned: {
      es: 'El interruptor corta el camino. Cuando el camino se corta, todo lo que está en él se apaga.',
      en: 'A switch breaks the path. When the path is broken, everything on it goes dark.',
    },
  },
  {
    id: 'w1-p3',
    world: 1,
    order: 3,
    title: { es: 'Tu propia linterna', en: 'Your own flashlight' },
    intro: {
      es: 'Una linterna tiene una pila, un foco y un botón. ¡Arma la tuya!',
      en: 'A flashlight is just a battery, a lamp and a button. Build your own!',
    },
    tray: [battery3, lamp, button],
    guided: [
      {
        text: { es: 'Empieza como antes: pon la pila y el foco en el taller.', en: 'Start like before: put the battery and the lamp on the workbench.' },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'lamp' }] },
      },
      {
        text: {
          es: 'Trae el botón. Es como un interruptor, pero solo funciona mientras lo aprietas.',
          en: 'Bring the button. It’s like a switch, but it only works while you press it.',
        },
        check: { type: 'hasPart', kind: 'button' },
        highlight: 'button',
      },
      {
        text: {
          es: 'Une con cables la pila, el botón y el foco, de ida y vuelta. Mantén apretado el botón y luego suéltalo. ¿Qué pasa?',
          en: 'Wire the battery, button and lamp into a loop. Hold the button down, then let go. What happens?',
        },
        check: { type: 'controls', control: 'button', kind: 'lamp' },
        highlight: 'button',
      },
    ],
    challenge: {
      goal: { es: 'Una linterna con dos focos y un solo botón.', en: 'A flashlight with two lamps and just one button.' },
      tray: [battery3, lamp, button],
      check: { type: 'controls', control: 'button', kind: 'lamp', count: 2 },
      hints: [
        {
          es: '{name}, acuérdate de lo que hiciste con el interruptor. El botón funciona igual.',
          en: '{name}, remember what you did with the switch. The button works the same way.',
        },
        {
          es: 'Trae otro foco. Toda la corriente tiene que pasar por el botón.',
          en: 'Bring another lamp. All the current has to go through the button.',
        },
        {
          es: 'Arma un solo camino: pila, botón, foco, otro foco y de vuelta a la pila.',
          en: 'Build one single loop: battery, button, lamp, another lamp, and back to the battery.',
        },
      ],
    },
    learned: {
      es: 'Un botón cierra el camino solo mientras lo aprietas. Así funcionan las linternas y los timbres.',
      en: 'A button closes the path only while you press it. That’s how flashlights and doorbells work.',
    },
  },
  {
    id: 'w1-p4',
    world: 1,
    order: 4,
    title: { es: '¡Rompe el LED!', en: 'Break the LED!' },
    intro: {
      es: 'En este taller puedes romper cosas sin peligro. Hoy vas a quemar un LED a propósito. ¡Vamos!',
      en: 'In this workshop you can break things safely. Today you’ll burn out an LED on purpose. Let’s go!',
    },
    // 9 V and no resistor on purpose: the LED is meant to pop.
    tray: [battery9, led],
    guided: [
      {
        text: { es: 'Trae la pila grande. Esta empuja la corriente con mucha fuerza.', en: 'Bring the big battery. This one pushes current really hard.' },
        check: { type: 'hasPart', kind: 'battery' },
        highlight: 'battery',
      },
      {
        text: { es: 'Ahora trae un LED. Fíjate: tiene una pata + y una pata −.', en: 'Now bring an LED. Look closely: it has a + leg and a − leg.' },
        check: { type: 'hasPart', kind: 'led' },
        highlight: 'led',
      },
      {
        text: {
          es: 'Une el + de la pila con la pata + del LED, y la pata − con el −. ¡Mira!',
          en: 'Connect the battery’s + to the LED’s + leg, and its − leg to the −. Watch!',
        },
        check: { type: 'popped', kind: 'led' },
        highlight: 'led',
      },
    ],
    challenge: {
      goal: { es: 'Conecta un LED al revés. ¿Qué pasa?', en: 'Connect an LED backwards. What happens?' },
      tray: [battery9, led],
      check: { type: 'reversed', kind: 'led' },
      hints: [
        {
          es: '{name}, el LED es especial: la corriente solo lo cruza en un sentido. ¿Y si lo pones al revés?',
          en: '{name}, LEDs are special: current only goes through them one way. What if you turn it around?',
        },
        {
          es: 'Cambia los cables de lugar: la pata + del LED tiene que ir hacia el − de la pila.',
          en: 'Swap the wires around: the LED’s + leg should go toward the battery’s −.',
        },
        {
          es: 'Une el + de la pila con la pata − del LED. Luego une la pata + con el − de la pila.',
          en: 'Connect the battery’s + to the LED’s − leg. Then connect its + leg to the battery’s −.',
        },
      ],
    },
    learned: {
      es: 'Demasiada corriente quema un LED. Y si lo conectas al revés, no deja pasar la corriente y se queda apagado.',
      en: 'Too much current burns out an LED. And if you connect it backwards, it blocks the current and stays dark.',
    },
  },
  {
    id: 'w1-p5',
    world: 1,
    order: 5,
    title: { es: 'El escudo del LED', en: 'The LED’s shield' },
    intro: {
      es: 'La resistencia es como un escudo: frena la corriente para que el LED no se queme.',
      en: 'A resistor is like a shield: it slows the current down so the LED doesn’t burn out.',
    },
    tray: [battery9, led, resistor330],
    guided: [
      {
        text: { es: 'Pon la pila y un LED nuevo en el taller.', en: 'Put the battery and a new LED on the workbench.' },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'hasPart', kind: 'led' }] },
      },
      {
        text: { es: 'Trae la resistencia. Va a ser el escudo del LED.', en: 'Bring the resistor. It’s going to be the LED’s shield.' },
        check: { type: 'hasPart', kind: 'resistor' },
        highlight: 'resistor',
      },
      {
        text: {
          es: 'Une el + de la pila con la resistencia, la resistencia con la pata + del LED, y la pata − con el −.',
          en: 'Connect the battery’s + to the resistor, the resistor to the LED’s + leg, and the − leg to the −.',
        },
        check: { type: 'allOf', checks: [{ type: 'lit', kind: 'led' }, { type: 'hasPart', kind: 'resistor' }] },
      },
    ],
    challenge: {
      goal: { es: 'Haz que el LED brille menos sin romperlo.', en: 'Make the LED glow dimmer without breaking it.' },
      tray: [battery9, led, resistor330, resistor1k],
      check: { type: 'lit', kind: 'led', min: 0.05, max: 0.5 },
      hints: [
        {
          es: '{name}, hay escudos más fuertes que otros. Un escudo más fuerte deja pasar menos corriente.',
          en: '{name}, some shields are stronger than others. A stronger shield lets less current through.',
        },
        {
          es: 'Entre las piezas hay otra resistencia: la que dice 1 kΩ. La k quiere decir mil, ¡así que frena mucho más!',
          en: 'There’s another resistor in the tray: the one that says 1 kΩ. The k means a thousand, so it slows current way more!',
        },
        {
          es: 'Cambia la resistencia por la que dice 1 kΩ: es mil, mucho más que 330. ¡El LED va a brillar menos!',
          en: 'Swap the resistor for the one that says 1 kΩ: that’s a thousand, way more than 330. The LED will glow dimmer!',
        },
      ],
    },
    learned: {
      es: 'Una resistencia protege al LED. Mientras más frena la corriente, menos brilla el LED.',
      en: 'A resistor protects the LED. The more it slows the current, the dimmer the LED glows.',
    },
  },
]
