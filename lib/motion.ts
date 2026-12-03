/** The reduced-motion media query, or null where matchMedia is unavailable (SSR, old browsers). */
export function reducedMotionQuery(): MediaQueryList | null {
  return typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
}

/** Does the user ask for reduced motion right now? */
export const prefersReducedMotion = (): boolean => reducedMotionQuery()?.matches === true
