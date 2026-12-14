import tailwindcss from '@tailwindcss/vite'
import { ALL_PROJECTS } from './content/worlds'

export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  ssr: false,
  devtools: { enabled: false },
  // e2e builds (scripts/build-e2e.mjs) use separate build/output dirs so they never clash with `nuxt dev` or each other.
  ...(process.env.CHISPA_BUILD_DIR ? { buildDir: process.env.CHISPA_BUILD_DIR } : {}),
  // No Nuxt auto-imports: every file imports what it uses (see tests/unit/no-auto-imports.test.ts).
  imports: { autoImport: false },
  components: { dirs: [] },
  modules: ['@pinia/nuxt', '@nuxtjs/i18n', '@vite-pwa/nuxt'],
  // Offline-first: every built asset (js, css, html, fonts, icons, worker + i18n chunks) is precached; SPA routes fall back to index.html.
  pwa: {
    // 'prompt': a new version waits and is applied, and each tab reloaded into it, only at a safe point.
    registerType: 'prompt',
    strategies: 'generateSW',
    manifest: {
      name: 'Chispa',
      short_name: 'Chispa',
      description: 'Aprende electrónica jugando.',
      lang: 'es',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      background_color: '#17164A',
      theme_color: '#17164A',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    generateSW: {
      globPatterns: ['**/*.{js,css,html,woff,woff2,svg,png,ico,json,webmanifest}'],
      navigateFallback: '/',
      navigateFallbackDenylist: [/^\/_nuxt\//, /manifest\.webmanifest$/],
      globIgnores: ['manifest.webmanifest'],
      cleanupOutdatedCaches: true,
    },
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    // plugins/safe-update.client.ts registers the worker itself: the module's plugin reloads every tab as soon as
    // any tab applies an update, even mid-project. ($pwa is then the module's disabled stand-in: nothing reads it.)
    client: { installPrompt: false, registerPlugin: false },
    devOptions: { enabled: false },
  },
  // Visit counting (GA4, page views only, no ad signals — lib/analytics.ts). Off unless NUXT_PUBLIC_GA_ID is set at build time.
  runtimeConfig: { public: { gaId: '' } },
  app: { head: { title: 'Chispa', htmlAttrs: { lang: 'es-419' }, link: [{ rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }], meta: [{ name: 'theme-color', content: '#17164A' }] } },
  // Static hosts: /taller and every project deep link are real HTML files (others fall back via public/_redirects).
  nitro: {
    // Always the plain static preset, also on Netlify: the netlify-static preset writes to dist/ and the PWA module then
    // misses the crawled HTML (/, /bienvenida, /mapa) in the precache, which crashes the service worker on install.
    preset: 'static',
    prerender: { routes: ['/taller', '/descubrimientos', '/respaldo', '/restaurar', ...ALL_PROJECTS.map(p => `/proyecto/${p.id}`)] },
    ...(process.env.CHISPA_OUT_DIR ? { output: { dir: process.env.CHISPA_OUT_DIR } } : {}),
  },
  css: [
    '~/assets/css/fonts.css',
    '~/assets/css/main.css',
  ],
  hooks: {
    // Dev-only pages (pages/dev/*) are not shipped unless CHISPA_DEV_ROUTES is set.
    'pages:extend'(pages) {
      if (process.env.CHISPA_DEV_ROUTES || process.env.NODE_ENV !== 'production') return
      for (let i = pages.length - 1; i >= 0; i--) if (pages[i]!.path.startsWith('/dev')) pages.splice(i, 1)
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
  i18n: {
    restructureDir: false,
    strategy: 'no_prefix',
    defaultLocale: 'es',
    langDir: 'locales',
    locales: [
      { code: 'es', language: 'es-419', file: 'es.json', name: 'Español' },
      { code: 'en', language: 'en', file: 'en.json', name: 'English' },
    ],
    // Locale choice is made by plugins/locale.client.ts (lib/locale.ts), not the module.
    detectBrowserLanguage: false,
    // Never ship absolute build-machine paths in window.__NUXT__.config.
    experimental: { generatedLocaleFilePathFormat: 'off' },
    bundle: { optimizeTranslationDirective: false },
  },
})
