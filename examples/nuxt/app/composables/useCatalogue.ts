/** Share one request and its SSR payload, including deliberate failures, across catalogue components. */
export function useCatalogue() {
  return useFetch('/api/catalogue', {
    key: 'libretto-catalogue',
    retry: 0,
    ignoreResponseError: true,
    cache: 'no-store',
    watch: false,
  })
}
