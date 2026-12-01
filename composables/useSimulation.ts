import { getCurrentScope, onScopeDispose, ref, toRaw, type Ref } from 'vue'
import type { FromWorker, ToWorker } from '../engine/protocol'
import type { Netlist, SolveResult } from '../engine/types'

// Plain, structuredClone-safe copy (strips Vue proxies at any depth).
function plain(net: Netlist): Netlist {
  return JSON.parse(JSON.stringify(toRaw(net))) as Netlist
}

export function createSimulation(post: (m: ToWorker) => void): {
  request(net: Netlist): void
  receive(m: FromWorker): void
  result: Ref<SolveResult | null>
} {
  const result = ref<SolveResult | null>(null) as Ref<SolveResult | null>
  let nextSeq = 1
  let inFlight: number | null = null
  let pending: Netlist | null = null
  let newestApplied = 0

  function send(net: Netlist) {
    const seq = nextSeq++
    inFlight = seq
    post({ type: 'solve', seq, netlist: net })
  }

  return {
    result,
    request(net) {
      const copy = plain(net)
      if (inFlight === null) send(copy)
      else pending = copy
    },
    receive(m) {
      if (m.seq >= newestApplied) {
        newestApplied = m.seq
        result.value = m.result
      }
      if (m.seq === inFlight) {
        inFlight = null
        if (pending) {
          const next = pending
          pending = null
          send(next)
        }
      }
    },
  }
}

export function useSimulation(): ReturnType<typeof createSimulation> {
  const worker = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
  const sim = createSimulation(m => worker.postMessage(m))
  worker.onmessage = (e: MessageEvent<FromWorker>) => sim.receive(e.data)
  if (getCurrentScope()) onScopeDispose(() => worker.terminate())
  return sim
}
