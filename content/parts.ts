// Free play: once a challenge is met, the tray offers every part (both knobs included)
// so the kid can keep playing.
import type { TrayItem } from '../lib/circuit/doc'

export const FREE_PLAY_TRAY: TrayItem[] = [
  { kind: 'battery', params: { voltage: 1.5 } },
  { kind: 'battery', params: { voltage: 3 } },
  { kind: 'battery', params: { voltage: 9 } },
  { kind: 'lamp', params: {} },
  { kind: 'led', params: { color: 'red' } },
  { kind: 'led', params: { color: 'yellow' } },
  { kind: 'led', params: { color: 'green' } },
  { kind: 'led', params: { color: 'blue' } },
  { kind: 'resistor', params: { ohms: 330 } },
  { kind: 'resistor', params: { ohms: 1000 } },
  { kind: 'resistor', params: { ohms: 10000 } },
  { kind: 'switch', params: { closed: false } },
  { kind: 'button', params: { closed: false } },
  { kind: 'knob', params: { ohms: 50 } },
  { kind: 'knob', params: { ohms: 1000 } },
  { kind: 'buzzer', params: {} },
  { kind: 'motor', params: {} },
  { kind: 'ldr', params: {} },
  { kind: 'transistor', params: {} },
  { kind: 'reed', params: {} },
  { kind: 'magnet', params: {} },
  { kind: 'touch', params: {} },
  { kind: 'capacitor', params: { farads: 100e-6 } },
  { kind: 'timer555', params: {} },
  { kind: 'counter4017', params: {} },
]
