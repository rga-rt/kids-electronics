<script setup lang="ts">
import { useRoute } from '#imports'
import type { CircuitDoc, PlacedPart, TrayItem, Wire } from '~/lib/circuit/doc'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'

const store = useWorkbenchStore()
const route = useRoute()
const empty = route.query.empty === '1'
const knobDemo = route.query.demo === 'knob'
const outputsDemo = route.query.demo === 'outputs'
const tray: TrayItem[] = empty
  ? [{ kind: 'battery', params: { voltage: 3 } }, { kind: 'lamp' }]
  : [{ kind: 'battery', params: { voltage: 9 } }, { kind: 'switch' }, { kind: 'button' }, { kind: 'resistor', params: { ohms: 330 } }, { kind: 'led', params: { color: 'red' } }, { kind: 'lamp' }]
if (knobDemo) tray.push({ kind: 'knob', params: { ohms: 1000 } })
if (outputsDemo) tray.push({ kind: 'buzzer' }, { kind: 'motor' })
// ?select=<part id> opens that part's card (used for screenshots).
const pop = route.query.demo === 'pop'
const lampDemo = route.query.demo === 'lamp'
// ?fixture=perf50: 50 parts (battery, switch + two lamps in series, 23 resistor+LED branches) for the perf gate.
// Two lamps so that 9 V overloads neither: a pop while the gate warms up would leave nothing to relight.
const perf50 = route.query.fixture === 'perf50'
function perf50Doc(): CircuitDoc {
  const parts: PlacedPart[] = [
    { id: 'bat', kind: 'battery', x: 60, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'sw', kind: 'switch', x: 200, y: 60, rotation: 0, params: { closed: true } },
    { id: 'lamp', kind: 'lamp', x: 400, y: 60, rotation: 0, params: {} },
    { id: 'lamp2', kind: 'lamp', x: 600, y: 60, rotation: 0, params: {} },
  ]
  const wires: Wire[] = [
    { id: 'ws1', from: 'bat:a', to: 'sw:a' },
    { id: 'ws2', from: 'sw:b', to: 'lamp:a' },
    { id: 'ws3', from: 'lamp:b', to: 'lamp2:a' },
    { id: 'ws4', from: 'lamp2:b', to: 'bat:b' },
  ]
  for (let i = 0; i < 23; i++) {
    const x = 160 + (i % 8) * 110
    const y = 200 + Math.floor(i / 8) * 150
    parts.push({ id: `r${i}`, kind: 'resistor', x, y, rotation: 0, params: { ohms: 680 } })
    parts.push({ id: `l${i}`, kind: 'led', x, y: y + 70, rotation: 0, params: { color: 'red' } })
    wires.push({ id: `wa${i}`, from: 'bat:a', to: `r${i}:a` }, { id: `wb${i}`, from: `r${i}:b`, to: `l${i}:a` }, { id: `wc${i}`, from: `l${i}:b`, to: 'bat:b' })
  }
  return { parts, wires }
}
// ?fixture=perf50knobs: 50 parts with 4 knobs, 2 motors and 2 buzzers (plus battery, switch and 20 resistor+LED
// branches) for the knob-turning perf gate. Knobs k0 and k1 drive the motors, k2 a buzzer and k3 an LED;
// nothing overloads and no motor launches with k0 between 0.3 and 0.7.
const perf50knobs = route.query.fixture === 'perf50knobs'
function perf50KnobsDoc(): CircuitDoc {
  const parts: PlacedPart[] = [
    { id: 'bat', kind: 'battery', x: 40, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'sw', kind: 'switch', x: 900, y: 40, rotation: 0, params: { closed: true } },
    ...[50, 50, 1000, 1000].map((ohms, i): PlacedPart => ({ id: `k${i}`, kind: 'knob', x: 160 + i * 180, y: 50, rotation: 0, params: { ohms, position: 0.5 } })),
    { id: 'm0', kind: 'motor', x: 160, y: 160, rotation: 0, params: {} },
    { id: 'm1', kind: 'motor', x: 340, y: 160, rotation: 0, params: {} },
    { id: 'bz0', kind: 'buzzer', x: 520, y: 160, rotation: 0, params: {} },
    { id: 'bz1', kind: 'buzzer', x: 900, y: 160, rotation: 0, params: {} },
  ]
  const wires: Wire[] = []
  const wire = (from: Wire['from'], to: Wire['to']) => wires.push({ id: `w${wires.length}`, from, to })
  // Knob as a variable resistor (end a and the slider) in front of each load.
  const behind = (knob: string, load: string) => {
    wire('bat:a', `${knob}:a`)
    wire(`${knob}:w`, `${load}:a`)
    wire(`${load}:b`, 'bat:b')
  }
  behind('k0', 'm0')
  behind('k1', 'm1')
  behind('k2', 'bz0')
  wire('bat:a', 'k3:a')
  wire('k3:w', 'r0:a')
  wire('bat:a', 'sw:a')
  wire('sw:b', 'bz1:a')
  wire('bz1:b', 'bat:b')
  for (let i = 0; i < 20; i++) {
    const x = 160 + (i % 7) * 120
    const y = 260 + Math.floor(i / 7) * 130
    parts.push({ id: `r${i}`, kind: 'resistor', x, y, rotation: 0, params: { ohms: 680 } })
    parts.push({ id: `l${i}`, kind: 'led', x, y: y + 60, rotation: 0, params: { color: 'red' } })
    // r0 is fed by knob k3 (above); the others straight from the battery.
    if (i > 0) wire('bat:a', `r${i}:a`)
    wire(`r${i}:b`, `l${i}:a`)
    wire(`l${i}:b`, 'bat:b')
  }
  return { parts, wires }
}
// ?fixture=perf50light: 50 parts for the light-slider gate: a light sensor (id `s`) in series with 330 Ω and the LED
// `eye`, plus 23 resistor+LED branches that all stay lit.
const perf50light = route.query.fixture === 'perf50light'
function perf50LightDoc(): CircuitDoc {
  const parts: PlacedPart[] = [
    { id: 'bat', kind: 'battery', x: 60, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'rs', kind: 'resistor', x: 200, y: 60, rotation: 0, params: { ohms: 330 } },
    { id: 's', kind: 'ldr', x: 400, y: 60, rotation: 0, params: { light: 0.7 } },
    { id: 'eye', kind: 'led', x: 600, y: 60, rotation: 0, params: { color: 'red' } },
  ]
  const wires: Wire[] = [
    { id: 'wl1', from: 'bat:a', to: 'rs:a' },
    { id: 'wl2', from: 'rs:b', to: 's:a' },
    { id: 'wl3', from: 's:b', to: 'eye:a' },
    { id: 'wl4', from: 'eye:b', to: 'bat:b' },
  ]
  for (let i = 0; i < 23; i++) {
    const x = 160 + (i % 8) * 110
    const y = 200 + Math.floor(i / 8) * 150
    parts.push({ id: `r${i}`, kind: 'resistor', x, y, rotation: 0, params: { ohms: 680 } })
    parts.push({ id: `l${i}`, kind: 'led', x, y: y + 70, rotation: 0, params: { color: 'red' } })
    wires.push({ id: `wa${i}`, from: 'bat:a', to: `r${i}:a` }, { id: `wb${i}`, from: `r${i}:b`, to: `l${i}:a` }, { id: `wc${i}`, from: `l${i}:b`, to: 'bat:b' })
  }
  return { parts, wires }
}
// ?demo=pop: 9 V straight into a red LED with no resistor, so the LED overloads and pops.
// ?demo=lamp: a 3 V battery lighting a lamp (to switch the battery's voltage by hand).
// ?demo=knob: 9 V, 330 Ω and a 1 kΩ knob dimming a red LED (laid out to fit a portrait phone too).
function knobDoc(): CircuitDoc {
  return {
    parts: [
      { id: 'bat', kind: 'battery', x: 330, y: 330, rotation: 0, params: { voltage: 9 } },
      { id: 'res', kind: 'resistor', x: 390, y: 90, rotation: 0, params: { ohms: 330 } },
      { id: 'knob', kind: 'knob', x: 520, y: 330, rotation: 0, params: { ohms: 1000, position: 0.3 } },
      { id: 'led', kind: 'led', x: 725, y: 360, rotation: 0, params: { color: 'red' } },
    ],
    wires: [
      { id: 'w1', from: 'bat:a', to: 'res:a' },
      { id: 'w2', from: 'res:b', to: 'knob:a' },
      { id: 'w3', from: 'knob:w', to: 'led:a' },
      { id: 'w4', from: 'led:b', to: 'bat:b' },
    ],
  }
}
// ?demo=outputs: 9 V through a switch into a motor and a buzzer side by side (the motor launches its
// propeller). &volts=3 is gentler: no launch, slower fan, softer buzzer. &flip=1 wires the motor backwards.
function outputsDoc(): CircuitDoc {
  const [near, far] = route.query.flip === '1' ? ['b', 'a'] : ['a', 'b']
  return {
    parts: [
      { id: 'bat', kind: 'battery', x: 320, y: 340, rotation: 0, params: { voltage: route.query.volts === '3' ? 3 : 9 } },
      { id: 'sw', kind: 'switch', x: 430, y: 100, rotation: 0, params: { closed: true } },
      { id: 'motor', kind: 'motor', x: 620, y: 250, rotation: 0, params: {} },
      { id: 'buzzer', kind: 'buzzer', x: 620, y: 440, rotation: 0, params: {} },
    ],
    wires: [
      { id: 'w1', from: 'bat:a', to: 'sw:a' },
      { id: 'w2', from: 'sw:b', to: `motor:${near}` },
      { id: 'w3', from: `motor:${far}`, to: 'bat:b' },
      { id: 'w4', from: `motor:${near}`, to: 'buzzer:a' },
      { id: 'w5', from: 'buzzer:b', to: `motor:${far}` },
    ],
  }
}
store.loadDoc(perf50light ? perf50LightDoc() : perf50knobs ? perf50KnobsDoc() : perf50 ? perf50Doc() : outputsDemo ? outputsDoc() : knobDemo ? knobDoc() : lampDemo ? {
  parts: [
    { id: 'bat', kind: 'battery', x: 260, y: 300, rotation: 0, params: { voltage: 3 } },
    { id: 'lamp', kind: 'lamp', x: 700, y: 300, rotation: 0, params: {} },
  ],
  wires: [{ id: 'w1', from: 'bat:a', to: 'lamp:a' }, { id: 'w2', from: 'lamp:b', to: 'bat:b' }],
} : pop ? {
  parts: [
    { id: 'bat', kind: 'battery', x: 260, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'led', kind: 'led', x: 700, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [{ id: 'w1', from: 'bat:a', to: 'led:a' }, { id: 'w2', from: 'led:b', to: 'bat:b' }],
} : empty ? { parts: [], wires: [] } : {
  parts: [
    { id: 'bat', kind: 'battery', x: 120, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'sw', kind: 'switch', x: 330, y: 130, rotation: 0, params: { closed: true } },
    { id: 'lamp', kind: 'lamp', x: 640, y: 130, rotation: 0, params: {} },
    { id: 'res', kind: 'resistor', x: 500, y: 480, rotation: 180, params: { ohms: 330 } },
    { id: 'led', kind: 'led', x: 860, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [
    { id: 'w1', from: 'bat:a', to: 'sw:a' },
    { id: 'w2', from: 'sw:b', to: 'lamp:a' },
    { id: 'w3', from: 'lamp:b', to: 'led:a' },
    { id: 'w4', from: 'led:b', to: 'res:a' },
    { id: 'w5', from: 'res:b', to: 'bat:b' },
  ],
})
if (typeof route.query.select === 'string') store.selectedId = route.query.select
</script>

<template>
  <div class="fixed inset-0"><Workbench :tray="tray" :show-units="route.query.units === '1'" /></div>
</template>
