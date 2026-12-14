// Verifies a generated build's service worker precache (default .output/public) and that /dev is not shipped.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const dir = process.argv[2] ?? '.output/public'
const sw = readFileSync(`${dir}/sw.js`, 'utf8')
const urls = [...sw.matchAll(/url:[`"']([^`"']+)[`"']/g)].map(m => m[1])
const has = re => urls.some(u => re.test(u))
const problems = []
const need = [[/latin-[0-9]+-normal.*\.woff2$/, 'latin woff2 fonts'], [/latin-ext-[0-9]+-normal.*\.woff2$/, 'latin-ext woff2 fonts'], [/worker-.*\.js$/, 'engine worker chunk'], [/icons\/icon-192\.png/, '192 icon'], [/icons\/icon-512\.png/, '512 icon'], [/icons\/icon-maskable-512\.png/, 'maskable icon'], [/^\/$|^index\.html$/, 'index.html (/)'], [/\.css$/, 'css'], [/manifest\.webmanifest$/, 'manifest'], [/^taller$/, 'prerendered /taller'], [/^descubrimientos$/, 'prerendered /descubrimientos'], [/^respaldo$/, 'prerendered /respaldo'], [/^restaurar$/, 'prerendered /restaurar'], [/^proyecto\/w1-p1$/, 'prerendered World 1 projects'], [/^proyecto\/w2-p6$/, 'prerendered World 2 projects'], [/^proyecto\/w3-p1$/, 'prerendered World 3 projects'], [/^proyecto\/w3-p6$/, 'prerendered World 3 projects']]
for (const [re, label] of need) if (!has(re)) problems.push(`precache missing ${label}`)
// Fonts: Baloo 2 latin + latin-ext, woff2 only (assets/css/fonts.css).
for (const u of urls) if (/\.woff$/.test(u) || (/\.woff2$/.test(u) && !/latin(-ext)?-[0-9]+-normal/.test(u))) problems.push(`unexpected font: ${u}`)
// Minified workbox: the navigation fallback is `registerRoute(new NavigationRoute(createHandlerBoundToURL('/')))`.
if (!/new \w+\(\w+\(`\/`\)/.test(sw)) problems.push('no navigation fallback to / found')
// Every emitted _nuxt asset must be precached.
for (const f of readdirSync(`${dir}/_nuxt`)) if (!urls.includes(`_nuxt/${f}`) && !f.startsWith('builds')) problems.push(`not precached: _nuxt/${f}`)
if (existsSync(`${dir}/dev`) || urls.some(u => u.startsWith('dev/'))) problems.push('dev/ route shipped')
console.log(`precache entries: ${urls.length} (woff2 ${urls.filter(u => /\.woff2$/.test(u)).length}, woff ${urls.filter(u => /\.woff$/.test(u)).length}, js ${urls.filter(u => /\.js$/.test(u)).length}, css ${urls.filter(u => /\.css$/.test(u)).length})`)
console.log(urls.filter(u => !u.startsWith('_nuxt/')).join(', '))
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log('precache OK')
