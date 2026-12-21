# Serve a Libretto catalogue with Nuxt

This Nuxt 4.7.1 example renders one approved public collection on each page request. The server reads its complete listing through the Libretto client. The browser hydrates the rendered page using the same result. Titles, excerpts and published paths appear as escaped text.

## Install the client archive

Use Node.js 24 and run these commands from `examples/nuxt`. This example imports `@librettocms/client`. **The old npm name `@libretto/client` belongs to an unrelated project.**

Look for `librettocms-client-0.2.1-rc.0.tgz` in [Innesti Digital’s GitHub Releases](https://github.com/InnestiDigital/libretto-client/releases). If the candidate is missing, [build it from this source revision](../../README.md#build-from-source). Place the unopened archive beside this folder’s `package.json`. The lockfile verifies the archive.

```sh
npm ci --ignore-scripts
npm run build
```

## Choose a catalogue

In Libretto, ask a site administrator to approve a collection and locale in Public delivery. Set the application origin, public installation ID, collection alias and locale on the Nuxt server. Replace the example values below. The client needs no account credentials.

```sh
export NUXT_LIBRETTO_ORIGIN='https://cms.example.com'
export NUXT_LIBRETTO_INSTALLATION_ID='500a9c8b-7daa-42ec-b8e9-7487d968684c'
export NUXT_LIBRETTO_COLLECTION='catalogue'
export NUXT_LIBRETTO_LOCALE='en-US'
npm run preview
```

Open `/` to see the catalogue and `/api/catalogue` for JSON. If the same collection also has Italian approval, stop the server and run `NUXT_LIBRETTO_LOCALE=it npm run preview`. The heading changes to “Catalogo” and the entries use the approved Italian paths. For development, run `npm run dev` with the same settings.

## Reuse the helper

Copy [the composable](app/composables/useCatalogue.ts), [the server route](server/api/catalogue.get.ts) and the private runtime settings and route rules from [nuxt.config.ts](nuxt.config.ts). Keep the archive dependency. In a component, call `const { data } = await useCatalogue()` during setup. [The sample page](app/app.vue) shows how to preserve HTTP status and retry guidance in the server-rendered response.

On success, `data.value` contains `locale` and an `items` array. Use each item’s exact `path` as its key, including any locale and mount prefix. The server follows each cursor with the same settings. It requests up to 50 summaries at a time. Set `NUXT_LIBRETTO_PAGE_SIZE=1` to try pagination with two items. Valid sizes are 1–50. Smaller pages increase the number of delivery requests.

The endpoint rejects query parameters. It sends no visitor credentials to Libretto. A duplicate path, malformed response or failed page discards the entire listing. The request budget is 15 seconds across all pages. There are no automatic retries.

| HTTP status | What to do |
| --- | --- |
| 400 | Call the endpoint without query parameters. |
| 404 | Check approval and publication. A withdrawn grant or a collection with no visible items can both return 404. |
| 409 | Start a new request to read the changed listing from the beginning. |
| 429 or 503 | Wait before requesting again. Respect a numeric `Retry-After` header when present. |
| 500 or 502 | Check the server settings or the delivery response before trying again. |

Keep server rendering enabled and honor `Cache-Control: no-store` on both HTML and JSON. Do not prerender these pages or serve stale copies on failures. A new request checks the current approval. Revocation cannot retract data already delivered to an open browser.
