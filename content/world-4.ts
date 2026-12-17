// World 4, "Tiempo". Spanish is written first, directly in neutral Latin American Spanish; English is written
// separately. Guided steps and hints are at most 25 words. `{name}` is the kid's name (see content/schema.ts).
// Everything runs on 9 V. A capacitor leaves the tray at the size its project needs (see the tray constants below).
// The trays match the hand-built circuits in tests/unit/fixtures/world4-docs.ts, and the
// numbers (blink rates, how long a LED stays lit) were measured with a real `Transient`, not worked out on paper:
//   w4-p1  330 Ω and 1000 µF light the LED for about 1 s while it fills (a hold of 1.5 s or more would not come of that).
//          1 kΩ and 1000 µF keep the LED lit about 2 s after the switch opens (range 1.5 to 4 s).
//   w4-p2  1 kΩ, 10 kΩ and 100 µF blink at 0.7 Hz. A 10 µF capacitor makes it about 6.5 Hz (more than 3).
//   w4-p3  330 Ω, 330 Ω and 470 µF warble at 3 Hz. A 1 kΩ first resistor makes it 1.8 Hz (1.7 to 2.6).
//   w4-p4  330 Ω, a 1 kΩ knob and 1000 µF: the knob in the middle blinks at 1 Hz, near its left end at 3 Hz and a
//          little further along at 2 Hz (1.6 to 2.6). A knob end is avoided: it is very touchy there.
//   w4-p5  10 kΩ and 100 µF hold the light about 0.8 s after a quick press. Four 10 kΩ in a row hold it about 4 s
//          (3 to 6). One 10 kΩ with 470 µF holds 5.05 s after a 0.1 s tap, 4.95 s after 0.2 s, 4.85 s after 0.3 s and 4.2 s after 1 s,
//          so it passes too (the range was widened from 5 s for it). The longer the press, the shorter the hold, because the
//          capacitor fills while the button is down.
import type { Project } from './schema'
import type { TrayItem } from '../lib/circuit/doc'

const battery9: TrayItem = { kind: 'battery', params: { voltage: 9 } }
const led: TrayItem = { kind: 'led', params: { color: 'red' } }
const button: TrayItem = { kind: 'button', params: { closed: false } }
const toggle: TrayItem = { kind: 'switch', params: { closed: false } }
const resistor330: TrayItem = { kind: 'resistor', params: { ohms: 330 } }
const resistor1k: TrayItem = { kind: 'resistor', params: { ohms: 1000 } }
const resistor10k: TrayItem = { kind: 'resistor', params: { ohms: 10000 } }
const buzzer: TrayItem = { kind: 'buzzer', params: {} }
const knob: TrayItem = { kind: 'knob', params: { ohms: 1000 } }
const chip: TrayItem = { kind: 'timer555', params: {} }
// A capacitor leaves the tray at the size its project needs (w4-p1 and w4-p4 1000 µF, w4-p3 470 µF), so no step waits on a tap of the
// size button. w4-p2 and w4-p5 start at 100 µF and the challenge hints tell to tap for another size, which their checks wait for.
const cap100: TrayItem = { kind: 'capacitor', params: { farads: 100e-6 } }
const cap470: TrayItem = { kind: 'capacitor', params: { farads: 470e-6 } }
const cap1000: TrayItem = { kind: 'capacitor', params: { farads: 1000e-6 } }

export const WORLD_4: Project[] = [
  {
    id: 'w4-p1',
    world: 4,
    order: 1,
    title: { es: 'El capacitor', en: 'The capacitor' },
    intro: {
      es: 'Un capacitor guarda electricidad, como una pila chiquita. Con un LED verás cómo se llena y cómo se vacía.',
      en: 'A capacitor stores electricity, like a tiny battery. With an LED you’ll see it fill up and empty.',
    },
    tray: [battery9, resistor330, led, cap1000, button],
    guided: [
      {
        text: {
          es: 'Trae el capacitor. Su pata + va hacia el lado positivo de la pila.',
          en: 'Bring the capacitor. Its + leg goes toward the battery’s positive side.',
        },
        check: { type: 'hasPart', kind: 'capacitor' },
        highlight: 'capacitor',
      },
      {
        text: {
          es: 'En fila: + de la pila, resistencia de 330 Ω, LED (pata + primero) y pata + del capacitor. Su pata − va al −. ¡Mira cómo se llena!',
          en: 'In a row: battery +, 330 Ω resistor, LED (+ leg first) and the capacitor’s + leg. Its − leg goes to the −. Watch it fill up!',
        },
        check: { type: 'lit', kind: 'led' },
      },
      {
        text: {
          es: 'Pon un botón entre las dos patas del capacitor. Aprieta para vaciarlo y suelta: el LED brilla y se apaga poco a poco.',
          en: 'Put a button between the capacitor’s two legs. Press to empty it, then let go: the LED glows and slowly fades.',
        },
        check: { type: 'controls', control: 'button', kind: 'led' },
        highlight: 'button',
      },
    ],
    challenge: {
      goal: {
        es: 'Que el LED siga prendido solito un rato después de abrir el interruptor.',
        en: 'Make the LED stay lit by itself for a while after you open the switch.',
      },
      tray: [battery9, toggle, resistor330, resistor1k, led, cap1000],
      check: { type: 'holds', kind: 'led', min: 1.5, max: 4 },
      hints: [
        {
          es: '{name}, el capacitor puede alimentar al LED cuando la pila se desconecta. El LED y su resistencia van junto al capacitor. Con una resistencia más grande, dura más.',
          en: '{name}, the capacitor can feed the LED once the battery is disconnected. The LED and its resistor sit beside the capacitor. With a bigger resistor, it lasts longer.',
        },
        {
          es: 'Trae el interruptor. Va entre el + de la pila y el capacitor. Ciérralo, espera, ábrelo y mira el LED.',
          en: 'Bring the switch. It goes between the battery’s + and the capacitor. Close it, wait, open it and watch the LED.',
        },
        {
          es: 'Quita el botón y los cables de la resistencia y del LED. Interruptor del + de la pila al + del capacitor. Resistencia de 1 kΩ y LED, del + del capacitor al −.',
          en: 'Remove the button and the wires on the resistor and the LED. Switch from the battery’s + to the capacitor’s +. 1 kΩ resistor and LED from the capacitor’s + to the −.',
        },
      ],
    },
    learned: {
      es: 'Un capacitor se llena y se vacía. Al vaciarse, puede mantener prendido un LED unos segundos.',
      en: 'A capacitor fills up and empties. While it empties, it can keep an LED lit for a few seconds.',
    },
  },
  {
    id: 'w4-p2',
    world: 4,
    order: 2,
    title: { es: 'Luz intermitente', en: 'Blinking light' },
    intro: {
      es: 'El 555 es un relojito. Con dos resistencias y un capacitor, hace parpadear un LED sin que toques nada.',
      en: 'The 555 is a tiny clock. With two resistors and a capacitor, it blinks an LED without you touching anything.',
    },
    tray: [battery9, chip, resistor330, resistor1k, resistor10k, cap100, led],
    guided: [
      {
        text: {
          es: 'Trae el 555. Cada pata tiene su número y su nombre.',
          en: 'Bring the 555. Each pin has its number and its name.',
        },
        check: { type: 'hasPart', kind: 'timer555' },
        highlight: 'timer555',
      },
      {
        text: {
          es: 'Pata 8, VCC, al + de la pila. Pata 1, GND, al −. Pata 3, OUT, a una resistencia de 330 Ω, un LED y el −.',
          en: 'Pin 8, VCC, to the battery’s +. Pin 1, GND, to the −. Pin 3, OUT, to a 330 Ω resistor, an LED and the −.',
        },
        check: { type: 'hasPart', kind: 'led' },
        highlight: 'led',
      },
      {
        text: {
          es: 'Resistencia de 1 kΩ del + a la pata 7, DIS. Resistencia de 10 kΩ de la pata 7 a las patas 6, THR, y 2, TRIG.',
          en: '1 kΩ resistor from the + to pin 7, DIS. 10 kΩ resistor from pin 7 to pins 6, THR, and 2, TRIG.',
        },
        check: { type: 'hasPart', kind: 'resistor', count: 3 },
      },
      {
        text: {
          es: 'Capacitor de 100 µF: pata + a la pata 6 y pata − al −. ¡Espera tres parpadeos!',
          en: '100 µF capacitor: + leg to pin 6 and − leg to the −. Wait for three blinks!',
        },
        check: { type: 'blinks', kind: 'led', min: 0.2 },
        highlight: 'capacitor',
      },
    ],
    challenge: {
      goal: { es: 'Que el LED parpadee más de tres veces por segundo.', en: 'Make the LED blink more than three times a second.' },
      tray: [battery9, chip, resistor330, resistor1k, resistor10k, cap100, led],
      check: { type: 'blinks', kind: 'led', min: 3 },
      hints: [
        {
          es: '{name}, un capacitor chiquito se llena y se vacía más rápido. ¿Qué cambiarías para parpadear más rápido?',
          en: '{name}, a small capacitor fills up and empties faster. What would you change to blink faster?',
        },
        {
          es: 'Toca el capacitor y cambia su tamaño por uno más pequeño. Después de cada cambio, espera tres parpadeos.',
          en: 'Tap the capacitor and change its size to a smaller one. After each change, wait for three blinks.',
        },
        {
          es: 'Cambia el capacitor de 100 µF por uno de 10 µF. Con 10 µF parpadea unas seis veces por segundo.',
          en: 'Change the 100 µF capacitor to a 10 µF one. With 10 µF it blinks about six times a second.',
        },
      ],
    },
    learned: {
      es: 'El 555 cuenta el tiempo con resistencias y un capacitor. Con un capacitor más chico, parpadea más rápido.',
      en: 'The 555 counts time with resistors and a capacitor. With a smaller capacitor, it blinks faster.',
    },
  },
  {
    id: 'w4-p3',
    world: 4,
    order: 3,
    title: { es: 'La sirena', en: 'The siren' },
    intro: {
      es: 'El 555 también puede manejar un zumbador. Si lo prende y lo apaga rápido, ¡suena como una sirena!',
      en: 'The 555 can also run a buzzer. If it switches it on and off quickly, it sounds like a siren!',
    },
    tray: [battery9, chip, resistor330, resistor1k, cap470, buzzer],
    guided: [
      {
        text: {
          es: 'Trae el 555 y el zumbador. El zumbador irá en la pata 3, OUT.',
          en: 'Bring the 555 and the buzzer. The buzzer will go on pin 3, OUT.',
        },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'timer555' }, { type: 'hasPart', kind: 'buzzer' }] },
        highlight: 'buzzer',
      },
      {
        text: {
          es: 'Trae la pila. Pata 8, VCC, al +. Pata 1, GND, al −. Zumbador entre la pata 3, OUT, y el −.',
          en: 'Bring the battery. Pin 8, VCC, to the +. Pin 1, GND, to the −. Buzzer between pin 3, OUT, and the −.',
        },
        check: { type: 'hasPart', kind: 'battery' },
        highlight: 'battery',
      },
      {
        text: {
          es: 'Dos resistencias de 330 Ω. Una del + a la pata 7, DIS. Otra de la pata 7 a las patas 6, THR, y 2, TRIG.',
          en: 'Two 330 Ω resistors. One from the + to pin 7, DIS. Another from pin 7 to pins 6, THR, and 2, TRIG.',
        },
        check: { type: 'hasPart', kind: 'resistor', count: 2 },
        highlight: 'resistor',
      },
      {
        text: {
          es: 'Capacitor de 470 µF: pata + a la pata 6 y pata − al −. ¡Espera tres pitidos!',
          en: '470 µF capacitor: + leg to pin 6 and − leg to the −. Wait for three beeps!',
        },
        check: { type: 'blinks', kind: 'buzzer', min: 1, max: 4 },
        highlight: 'capacitor',
      },
    ],
    challenge: {
      goal: { es: 'Un zumbador que haga dos pitidos por segundo.', en: 'A buzzer that beeps twice a second.' },
      tray: [battery9, chip, resistor330, resistor1k, cap470, buzzer],
      check: { type: 'blinks', kind: 'buzzer', min: 1.7, max: 2.6 },
      hints: [
        {
          es: '{name}, entre pitidos pasa más tiempo si las resistencias son más grandes. Cambia una y prueba.',
          en: '{name}, there is more time between beeps when the resistors are bigger. Change one and try.',
        },
        {
          es: 'Cambia solo la resistencia que va del + a la pata 7. Después de cada cambio, espera tres pitidos.',
          en: 'Change only the resistor that goes from the + to pin 7. After each change, wait for three beeps.',
        },
        {
          es: 'Cambia la resistencia del + a la pata 7: de 330 Ω a 1 kΩ. Así suena casi dos veces por segundo.',
          en: 'Change the resistor from the + to pin 7, from 330 Ω to 1 kΩ. Then it sounds almost twice a second.',
        },
      ],
    },
    learned: {
      es: 'Las resistencias y el capacitor deciden la velocidad del 555. ¡Con resistencias más grandes, va más lento!',
      en: 'The resistors and the capacitor set the 555’s speed. With bigger resistors, it goes slower!',
    },
  },
  {
    id: 'w4-p4',
    world: 4,
    order: 4,
    title: { es: 'El metrónomo', en: 'The metronome' },
    intro: {
      es: 'Un metrónomo marca el ritmo de la música. Con una perilla podrás cambiar su velocidad cuando quieras.',
      en: 'A metronome keeps the beat of the music. With a knob you can change its speed whenever you like.',
    },
    tray: [battery9, chip, resistor330, cap1000, led, knob],
    guided: [
      {
        text: {
          es: 'Trae el 555 y la perilla. La perilla cambiará la velocidad.',
          en: 'Bring the 555 and the knob. The knob will change the speed.',
        },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'timer555' }, { type: 'hasPart', kind: 'knob' }] },
        highlight: 'knob',
      },
      {
        text: {
          es: 'Pila de 9 V: + a la pata 8, VCC, y − a la pata 1, GND. Pata 3, OUT, a un LED con resistencia de 330 Ω y al −.',
          en: '9 V battery: + to pin 8, VCC, and − to pin 1, GND. Pin 3, OUT, to an LED with a 330 Ω resistor, then the −.',
        },
        check: { type: 'hasPart', kind: 'led' },
        highlight: 'led',
      },
      {
        text: {
          es: 'Resistencia de 330 Ω del + a la pata 7, DIS. Perilla: pata izquierda a la 7, pata del medio a las patas 6, THR, y 2, TRIG.',
          en: '330 Ω resistor from the + to pin 7, DIS. Knob: left leg to pin 7, middle leg to pins 6, THR, and 2, TRIG.',
        },
        check: { type: 'hasPart', kind: 'resistor', count: 2 },
      },
      {
        text: {
          es: 'Capacitor de 1000 µF: pata + a la 6 y pata − al −. Con la perilla al medio, espera tres parpadeos.',
          en: '1000 µF capacitor: + leg to pin 6 and − leg to the −. With the knob in the middle, wait for three blinks.',
        },
        check: { type: 'blinks', kind: 'led', min: 0.75, max: 1.25 },
        highlight: 'capacitor',
      },
      {
        text: {
          es: 'Mueve la perilla poco a poco hasta unos tres parpadeos por segundo. Tras cada movimiento, espera tres parpadeos.',
          en: 'Slide the knob a little at a time to about three blinks a second. After each move, wait for three blinks.',
        },
        check: { type: 'blinks', kind: 'led', min: 2.25, max: 3.75 },
      },
    ],
    challenge: {
      goal: { es: 'Un metrónomo que marque dos tiempos por segundo.', en: 'A metronome that beats twice a second.' },
      tray: [battery9, chip, resistor330, cap1000, led, knob],
      check: { type: 'blinks', kind: 'led', min: 1.6, max: 2.6 },
      hints: [
        {
          es: '{name}, dos por segundo queda entre lento y rápido. Mueve la perilla poco a poco y cuenta los parpadeos.',
          en: '{name}, twice a second is between slow and fast. Slide the knob a little at a time and count the blinks.',
        },
        {
          es: 'Cuenta los parpadeos en cinco segundos. Para dos por segundo deberían ser diez.',
          en: 'Count the blinks in five seconds. For twice a second there should be ten.',
        },
        {
          es: 'Mueve la perilla a la izquierda para ir más rápido y a la derecha para ir más lento. Espera tres parpadeos tras cada movimiento.',
          en: 'Slide the knob left to go faster and right to go slower. After each move, wait for three blinks.',
        },
      ],
    },
    learned: {
      es: 'Una resistencia que cambias con la mano cambia el ritmo del 555. Así se ajustan los relojes y los metrónomos.',
      en: 'A resistor you change by hand changes the 555’s beat. That’s how clocks and metronomes are tuned.',
    },
  },
  {
    id: 'w4-p5',
    world: 4,
    order: 5,
    title: { es: 'El temporizador', en: 'The timer' },
    intro: {
      es: 'Con el 555 puedes hacer un temporizador. Aprietas un botón, la luz se queda prendida un rato y luego se apaga sola.',
      en: 'With the 555 you can make a timer. You press a button, the light stays on for a while, then it turns off by itself.',
    },
    tray: [battery9, chip, resistor330, resistor10k, cap100, button, led],
    guided: [
      {
        text: {
          es: 'Trae el 555 y la pila de 9 V. Pata 8, VCC, al + y pata 1, GND, al −.',
          en: 'Bring the 555 and the 9 V battery. Pin 8, VCC, to the + and pin 1, GND, to the −.',
        },
        check: { type: 'allOf', checks: [{ type: 'hasPart', kind: 'timer555' }, { type: 'hasPart', kind: 'battery' }] },
        highlight: 'timer555',
      },
      {
        text: {
          es: 'Pata 3, OUT, a una resistencia de 330 Ω, un LED y el −.',
          en: 'Pin 3, OUT, to a 330 Ω resistor, an LED and the −.',
        },
        check: { type: 'hasPart', kind: 'led' },
        highlight: 'led',
      },
      {
        text: {
          es: 'Resistencia de 10 kΩ del + a la pata 2, TRIG. Botón de la pata 2 al −. Así la pata 2 espera arriba.',
          en: '10 kΩ resistor from the + to pin 2, TRIG. Button from pin 2 to the −. That way pin 2 waits up high.',
        },
        check: { type: 'hasPart', kind: 'button' },
        highlight: 'button',
      },
      {
        text: {
          es: 'Resistencia de 10 kΩ del + a las patas 6, THR, y 7, DIS. Capacitor de 100 µF de ahí al −. Aprieta y suelta rápido.',
          en: '10 kΩ resistor from the + to pins 6, THR, and 7, DIS. 100 µF capacitor from there to the −. Press and let go quickly.',
        },
        check: { type: 'holds', kind: 'led', min: 0.3, max: 2 },
        highlight: 'capacitor',
      },
    ],
    challenge: {
      goal: {
        es: 'Que la luz siga prendida entre 3 y 6 segundos después de soltar el botón.',
        en: 'Keep the light on for 3 to 6 seconds after you let go of the button.',
      },
      tray: [battery9, chip, resistor330, resistor10k, cap100, button, led],
      check: { type: 'holds', kind: 'led', min: 3, max: 6 },
      hints: [
        {
          es: '{name}, la resistencia y el capacitor deciden cuánto dura la luz. Con una resistencia más grande, dura más.',
          en: '{name}, the resistor and the capacitor decide how long the light lasts. With a bigger resistor, it lasts longer.',
        },
        {
          es: 'Las resistencias en fila suman sus ohmios. Prueba con más resistencias de 10 kΩ y aprieta y suelta rápido.',
          en: 'Resistors in a row add up their ohms. Try more 10 kΩ resistors, then press and let go quickly.',
        },
        {
          es: 'Entre el + y las patas 6 y 7, pon cuatro resistencias de 10 kΩ en fila. También sirve un capacitor de 470 µF.',
          en: 'Between the + and pins 6 and 7, put four 10 kΩ resistors in a row. A 470 µF capacitor works too.',
        },
      ],
    },
    learned: {
      es: 'Un 555 con un botón es un temporizador. La resistencia y el capacitor deciden cuánto dura la luz.',
      en: 'A 555 with a button is a timer. The resistor and the capacitor decide how long the light lasts.',
    },
  },
]
