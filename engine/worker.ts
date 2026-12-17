import { solve } from './solve'
import type { FromWorker, ToWorker } from './protocol'
import type { SolveResult } from './types'
import { createWorkerLoop } from './workerLoop'

const post = (m: FromWorker) => (self as unknown as { postMessage(m: FromWorker): void }).postMessage(m)
const loop = createWorkerLoop({
  post,
  now: () => performance.now(),
  schedule: (fn, ms) => { const h = setTimeout(fn, ms); return () => clearTimeout(h) },
})

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.type !== 'solve') return loop.handle(m)
  loop.stop()
  let result: SolveResult
  try {
    result = solve(m.netlist)
  } catch {
    result = { ok: false, reason: 'no-converge' }
  }
  post({ type: 'result', seq: m.seq, result })
}
