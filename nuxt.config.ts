import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  ssr: false,
  devtools: { enabled: false },
  modules: ['@pinia/nuxt', '@nuxtjs/i18n'],
  css: [
    '@fontsource/baloo-2/500.css',
    '@fontsource/baloo-2/700.css',
    '@fontsource/baloo-2/800.css',
    '~/assets/css/main.css',
  ],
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
