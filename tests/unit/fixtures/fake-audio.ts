// A recording stand-in for the parts of the Web Audio API the tone bank uses.
export interface FakeParam { value: number; setValueAtTime(v: number, t?: number): void; setTargetAtTime(v: number, t?: number, c?: number): void }
export interface FakeOsc { type: string; frequency: FakeParam; started: boolean; stoppedAt: number | null; gain: FakeGain | null; connect(to: unknown): void; start(): void; stop(t?: number): void }
export interface FakeGain { gain: FakeParam; to: unknown; connect(to: unknown): void }

function param(initial: number): FakeParam {
  const p: FakeParam = {
    value: initial,
    setValueAtTime(v) { p.value = v },
    setTargetAtTime(v) { p.value = v },
  }
  return p
}

export function fakeAudio(state: 'running' | 'suspended' = 'running') {
  const oscillators: FakeOsc[] = []
  const made = { resumed: 0 }
  const ctx = {
    currentTime: 5,
    state: state as string,
    destination: {},
    resume() { made.resumed++; return Promise.resolve() },
    createOscillator(): FakeOsc {
      const o: FakeOsc = {
        type: 'sine', frequency: param(440), started: false, stoppedAt: null, gain: null,
        connect(to) { o.gain = to as FakeGain },
        start() { o.started = true },
        stop(t = 0) { o.stoppedAt = t },
      }
      oscillators.push(o)
      return o
    },
    createGain(): FakeGain {
      const g: FakeGain = { gain: param(1), to: null, connect(to) { g.to = to } }
      return g
    },
  }
  /** Oscillators started and not told to stop. */
  const sounding = () => oscillators.filter((o) => o.started && o.stoppedAt === null)
  return { ctx: ctx as unknown as AudioContext, raw: ctx, oscillators, sounding, made }
}
