/** Wakes a suspended AudioContext (autoplay policy, or the system paused it). A refusal is ignored. */
export function resumeIfSuspended(ctx: AudioContext): void {
  if (ctx.state === 'suspended') void ctx.resume?.()?.catch?.(() => {})
}
