// Free play: once a challenge is met, the tray offers every World 1 part so the kid can keep playing.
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
  { kind: 'switch', params: { closed: false } },
  { kind: 'button', params: { closed: false } },
]
