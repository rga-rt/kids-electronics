// The knob's dial on the workbench. Angles are degrees clockwise from straight up, in the part's own
// (unrotated) frame; the position they set is the engine's `position` param (0..1).

/** The pointer swings from −DIAL_END (position 0) to +DIAL_END (position 1). */
export const DIAL_END = 135
/** Radius of the drawn turning cap, and the least its touch area gets (canvas units). */
export const CAP_R = 22
/**
 * The most the cap's touch area gets: still 44 px across at a phone's base scale (0.65). Zoomed further out it
 * is smaller than that on screen, and the selected knob's slider is the full-size turning control.
 */
export const CAP_MAX_R = 34
/** Half the side of the square that grabs the knob to move it: the body, always leaving a ring outside the cap. */
export const grabHalf = (capR: number): number => Math.max(44, capR + 16)
/** What one arrow press turns, and what each tick sound marks. */
export const KNOB_STEP = 0.05
/** Closer to the centre than this (canvas units) a pointer has no usable angle. */
const DEAD_R = 4

export const dialAngle = (position: number): number => (2 * position - 1) * DIAL_END
/** Past the ends of the dial this leaves 0..1: the store's setPosition clamps. */
export const dialPosition = (angle: number): number => (angle / DIAL_END + 1) / 2
/** Which 0.05 step a position is in (the nudge keeps 0.15 / 0.05 from landing just under 3). */
export const knobStep = (position: number): number => Math.floor(position / KNOB_STEP + 1e-6)

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/**
 * Follow a pointer around the dial. The angle keeps counting past ±180°, so turning beyond an end stays
 * at that end instead of jumping across the gap at the bottom. `prev` is the angle so far, or null.
 */
export function followDial(prev: number | null, centre: { x: number; y: number }, at: { x: number; y: number }, rotation: number): number | null {
  const dx = at.x - centre.x
  const dy = at.y - centre.y
  if (!(Math.hypot(dx, dy) >= DEAD_R)) return prev
  const angle = wrap((Math.atan2(dx, -dy) * 180) / Math.PI - rotation)
  return prev === null ? angle : prev + wrap(angle - prev)
}
