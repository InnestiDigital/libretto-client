<script setup lang="ts">
const { data } = await useCatalogue()
const catalogue = data.value
const locale = catalogue?.locale ?? 'en'
const italian = /^it(?:-|$)/.test(locale)
const title = italian ? 'Catalogo' : 'Catalogue'
const items = catalogue && 'items' in catalogue ? catalogue.items : undefined

if (import.meta.server && !items) {
  const failure = catalogue && 'statusCode' in catalogue ? catalogue : undefined
  const event = useRequestEvent()
  if (event) setResponseStatus(event, failure?.statusCode ?? 503)
  if (failure?.retryAfter) useResponseHeader('Retry-After').value = failure.retryAfter
}

useHead({ title, htmlAttrs: { lang: locale } })
</script>

<template>
  <main data-catalogue>
    <header>
      <h1>{{ title }}</h1>
      <span>{{ locale }}</span>
    </header>
    <p v-if="!items" data-error role="alert">
      {{ italian ? 'Il catalogo non è disponibile.' : 'The catalogue is unavailable.' }}
    </p>
    <p v-else-if="!items.length" data-empty>
      {{ italian ? 'Nessun articolo pubblicato.' : 'No published items.' }}
    </p>
    <template v-else>
      <article v-for="item in items" :key="item.path" :lang="locale">
        <h2>{{ item.title }}</h2>
        <p>{{ item.excerpt }}</p>
        <code data-path>{{ item.path }}</code>
      </article>
    </template>
  </main>
</template>

<style>
body { margin: 0; background: #faf9f5; color: #24291f; font: 1.125rem/1.6 system-ui, sans-serif; }
main { max-width: 44rem; margin: auto; padding: 4rem 1.5rem; overflow-wrap: anywhere; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 2rem; }
h1, h2 { margin: 0; font: 400 2rem/1.15 Georgia, serif; }
h1 { font-size: clamp(2.5rem, 8vw, 4.5rem); }
article { padding: 2rem 0; border-top: 1px solid #bbc1b3; }
p { margin: 0.75rem 0; }
code, header span { color: #4a6047; font: 0.875rem/1.6 ui-monospace, monospace; }
</style>
