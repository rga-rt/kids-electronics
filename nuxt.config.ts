import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  ssr: false,
  devtools: { enabled: false },
  // No Nuxt auto-imports: every file imports what it uses (see tests/unit/no-auto-imports.test.ts).
  imports: { autoImport: false },
  components: { dirs: [] },
  modules: ['@pinia/nuxt', '@nuxtjs/i18n'],
  css: [
    '@fontsource/baloo-2/500.css',
    '@fontsource/baloo-2/700.css',
    '@fontsource/baloo-2/800.css',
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
    bundle: { optimizeTranslationDirective: false },
  },
})
