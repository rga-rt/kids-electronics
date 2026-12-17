import { describe, expect, it } from 'vitest'
import { computed, nextTick, ref, watch } from 'vue'
import { keepIfSame } from '../../lib/stable'

describe('keepIfSame', () => {
  it('returns the previous object or array when the entries are the same, else the new one', () => {
    const a: Record<string, number> = { b1: 0.5 }
    expect(keepIfSame(a, { b1: 0.5 })).toBe(a)
    const n = { b1: 0.6 }
    expect(keepIfSame(a, n)).toBe(n)
    const m = { b2: 0.5 }
    expect(keepIfSame(a, m)).toBe(m)
    const ids = ['m0', 'm1']
    expect(keepIfSame(ids, ['m0', 'm1'])).toBe(ids)
    const other = ['m1', 'm0']
    expect(keepIfSame(ids, other)).toBe(other)
    expect(keepIfSame(undefined, ids)).toBe(ids)
    expect(keepIfSame({} as Record<string, number>, {})).toEqual({})
  })

  it('keeps a watcher quiet over identical frames and wakes it on a change', async () => {
    const frame = ref(0)
    const lit = ref(0.5)
    const levels = computed<Record<string, number>>((prev) => { void frame.value; return keepIfSame(prev, { bz: lit.value }) })
    let fired = 0
    watch(() => levels.value, () => { fired++ })
    for (let i = 1; i <= 5; i++) { frame.value = i; await nextTick() } // five frames, same levels
    expect(fired).toBe(0)
    lit.value = 0.9
    await nextTick()
    expect(fired).toBe(1)
  })
})
