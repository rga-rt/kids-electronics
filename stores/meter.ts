import { defineStore } from 'pinia'
import type { TerminalId } from '../lib/circuit/doc'

/**
 * The multimeter's own state: on or off, where each probe sits and which wire is tapped. It lives apart from
 * the workbench store, so it never enters the circuit doc, the undo history or the netlist.
 */
export const useMeterStore = defineStore('meter', {
  state: () => ({
    on: false,
    red: null as TerminalId | null,
    black: null as TerminalId | null,
    wireId: null as string | null,
  }),
  actions: {
    /** Put a probe on a terminal (null takes it off). Reading volts again drops any tapped wire. */
    place(color: 'red' | 'black', tid: TerminalId | null) {
      this[color] = tid
      this.wireId = null
    },
    tapWire(id: string | null) {
      this.wireId = id
    },
    /** Forget probes and the tapped wire that no longer exist. */
    prune(hasTerminal: (tid: TerminalId) => boolean, hasWire: (id: string) => boolean) {
      if (this.red && !hasTerminal(this.red)) this.red = null
      if (this.black && !hasTerminal(this.black)) this.black = null
      if (this.wireId && !hasWire(this.wireId)) this.wireId = null
    },
    clearProbes() {
      this.red = null
      this.black = null
      this.wireId = null
    },
    reset() {
      this.on = false
      this.clearProbes()
    },
  },
})
