import { describe, it, expect } from 'vitest'
import { luSolve } from '../../engine/lu'

describe('luSolve', () => {
  it('solves a 3x3 system', () => {
    const A = Float64Array.from([2, 1, -1, -3, -1, 2, -2, 1, 2])
    const b = Float64Array.from([8, -11, -3])
    const x = luSolve(A, b, 3)!
    expect(Array.from(x)).toEqual([expect.closeTo(2, 9), expect.closeTo(3, 9), expect.closeTo(-1, 9)])
  })

  it('needs pivoting', () => {
    const x = luSolve(Float64Array.from([0, 1, 1, 0]), Float64Array.from([2, 3]), 2)!
    expect(Array.from(x)).toEqual([3, 2])
  })

  it('returns null for singular', () => {
    expect(luSolve(Float64Array.from([1, 2, 2, 4]), Float64Array.from([1, 2]), 2)).toBeNull()
  })

  it('does not mutate inputs', () => {
    const A = Float64Array.from([2, 1, -1, -3, -1, 2, -2, 1, 2])
    const b = Float64Array.from([8, -11, -3])
    const A0 = A.slice()
    const b0 = b.slice()
    const x = luSolve(A, b, 3)!
    expect(x).not.toBeNull()
    expect(Array.from(A)).toEqual(Array.from(A0))
    expect(Array.from(b)).toEqual(Array.from(b0))
  })
})
