/** `prev` when `next` holds the same entries (shallow, same order for arrays), else `next`: a watcher on it fires only on a real change. */
export function keepIfSame<T extends readonly unknown[] | Record<string, unknown>>(prev: T | undefined, next: T): T {
  if (!prev) return next
  if (Array.isArray(prev) !== Array.isArray(next)) return next
  const a = Array.isArray(prev) ? (prev as readonly unknown[]) : Object.entries(prev)
  const b = Array.isArray(next) ? (next as readonly unknown[]) : Object.entries(next)
  if (a.length !== b.length) return next
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (Array.isArray(x) && Array.isArray(y) && !Array.isArray(prev)) { if (x[0] !== y[0] || x[1] !== y[1]) return next } // object entries
    else if (x !== y) return next
  }
  return prev
}
