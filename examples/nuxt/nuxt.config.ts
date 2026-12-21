export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  ssr: true,
  runtimeConfig: {
    libretto: { origin: '', installationId: '', collection: '', locale: '', pageSize: 50 },
  },
  routeRules: {
    '/': { cache: false, headers: { 'cache-control': 'no-store' } },
    '/api/catalogue': { cache: false, headers: { 'cache-control': 'no-store' } },
  },
})
