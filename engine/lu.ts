const SINGULAR_EPS = 1e-18

// Solves A x = b for an n x n row-major matrix A using Gaussian elimination
// with partial pivoting. Inputs are copied, never mutated: into fresh arrays, or into `scratch`
// (n*n and n long) when given, so a Newton loop can reuse two buffers. The result is `scratch.x` then.
// Returns null when the chosen pivot magnitude falls below SINGULAR_EPS. The matrix is assumed finite: a NaN entry never
// compares below the epsilon, so it flows through to the result, and the caller checks the answer (solve.ts does).
export function luSolve(
  A: Float64Array,
  b: Float64Array,
  n: number,
  scratch?: { a: Float64Array; x: Float64Array; cols?: Int32Array },
): Float64Array | null {
  let a: Float64Array, x: Float64Array
  if (scratch) {
    a = scratch.a
    x = scratch.x
    a.set(A)
    x.set(b)
  } else {
    a = A.slice()
    x = b.slice()
  }

  const cols = scratch?.cols ?? new Int32Array(n) // the columns right of the pivot where the pivot row is not zero
  for (let k = 0; k < n; k++) {
    // Partial pivot: pick the row with the largest magnitude in column k.
    let pivotRow = k
    let pivotAbs = Math.abs(a[k * n + k])
    for (let r = k + 1; r < n; r++) {
      const v = Math.abs(a[r * n + k])
      if (v > pivotAbs) {
        pivotAbs = v
        pivotRow = r
      }
    }
    if (pivotAbs < SINGULAR_EPS) return null

    if (pivotRow !== k) {
      for (let c = 0; c < n; c++) {
        const tmp = a[k * n + c]
        a[k * n + c] = a[pivotRow * n + c]
        a[pivotRow * n + c] = tmp
      }
      const tmpB = x[k]
      x[k] = x[pivotRow]
      x[pivotRow] = tmpB
    }

    const pivot = a[k * n + k]
    // Circuit matrices are mostly zeros: subtracting factor × 0 changes nothing, so only the pivot row's own entries are visited.
    let m = 0
    for (let c = k + 1; c < n; c++) if (a[k * n + c] !== 0) cols[m++] = c
    for (let r = k + 1; r < n; r++) {
      const factor = a[r * n + k] / pivot
      if (factor === 0) continue
      a[r * n + k] = 0
      for (let j = 0; j < m; j++) {
        const c = cols[j]
        a[r * n + c] -= factor * a[k * n + c]
      }
      x[r] -= factor * x[k]
    }
  }

  // Back substitution.
  for (let r = n - 1; r >= 0; r--) {
    let sum = x[r]
    for (let c = r + 1; c < n; c++) {
      sum -= a[r * n + c] * x[c]
    }
    x[r] = sum / a[r * n + r]
  }

  return x
}
