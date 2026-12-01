import { solve } from './solve'
import type { FromWorker, ToWorker } from './protocol'
import type { SolveResult } from './types'

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const { seq, netlist } = e.data
  let result: SolveResult
  try {
    result = solve(netlist)
  } catch {
    result = { ok: false, reason: 'no-converge' }
  }
  const msg: FromWorker = { type: 'result', seq, result }
  ;(self as unknown as { postMessage(m: FromWorker): void }).postMessage(msg)
}
