const NAME_MAX_GRAPHEMES = 20

// Control characters (C0, DEL, C1) are never part of a name.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/g

// Invisible characters never make a name. Zero-width space, word joiner and BOM are always removed;
// ZWNJ / ZWJ are kept inside a visible name (emoji sequences such as 👩‍🚀 need the ZWJ).
const INVISIBLE = /[\u200B\u2060\uFEFF]/g
const JOINERS = /[\u200C\u200D]/g

function graphemes(s: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (Seg) return Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment)
  return Array.from(s)
}

/** Trim, collapse spaces, strip control and invisible characters, NFC-normalize, cut to `max` graphemes (20: kids' names). '' if blank. */
export function sanitizeName(raw: string, max = NAME_MAX_GRAPHEMES): string {
  let clean = raw.normalize('NFC').replace(CONTROL, '').replace(INVISIBLE, '')
  if (!clean.replace(JOINERS, '').trim()) return ''
  clean = clean.replace(/\s+/g, ' ').trim()
  return graphemes(clean).slice(0, max).join('').trim()
}

/** Like sanitizeName, but a name that is too long is cut at a word and ends in "…" (for names the app makes up). */
export function fitName(raw: string, max: number): string {
  const clean = sanitizeName(raw, Number.POSITIVE_INFINITY)
  if (graphemes(clean).length <= max) return clean
  const head = graphemes(clean).slice(0, max - 1).join('')
  const cut = head.lastIndexOf(' ', head.length - 1)
  // Cut at the last whole word, unless that would leave hardly anything.
  return `${(cut > max / 2 && clean[head.length] !== ' ' ? head.slice(0, cut) : head).trimEnd()}…`
}
