// Rasterizes the Chispa avatar (components/avatars/avatars.ts) to public/icons/*.png on a #17164A background.
// Run with: npx tsx scripts/make-icons.mjs   (dev-only; PNGs are committed)
import { mkdirSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { avatarMarkup } from '../components/avatars/avatars.ts'

const NIGHT = '#17164A'

// `scale` is the avatar's share of the canvas; maskable icons keep it inside the 80% safe zone.
function svg(scale) {
  const size = 120 / scale
  const off = (size - 120) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-off} ${-off} ${size} ${size}" width="512" height="512">
<rect x="${-off}" y="${-off}" width="${size}" height="${size}" fill="${NIGHT}"/>${avatarMarkup('chispa', 'icon')}</svg>`
}

mkdirSync('public/icons', { recursive: true })
const out = (name, scale, width) =>
  writeFileSync(`public/icons/${name}`, new Resvg(svg(scale), { fitTo: { mode: 'width', value: width } }).render().asPng())
out('icon-512.png', 0.8, 512)
out('icon-192.png', 0.8, 192)
out('icon-maskable-512.png', 0.6, 512)
out('apple-touch-icon.png', 0.8, 180)
console.log('icons written to public/icons')
