export const NAME_MAX_GRAPHEMES = 20

// Control characters (C0, DEL, C1) are never part of a name.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/g

function graphemes(s: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (Seg) return Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment)
  return Array.from(s)
}

/** Trim, collapse spaces, strip control characters, NFC-normalize, cut to 20 graphemes. '' if blank. */
export function sanitizeName(raw: string): string {
  const clean = raw.normalize('NFC').replace(CONTROL, '').replace(/\s+/g, ' ').trim()
  return graphemes(clean).slice(0, NAME_MAX_GRAPHEMES).join('').trim()
}
