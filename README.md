# @librettocms/client

Read published Libretto pages, collections, navigation, design tokens, images and SEO metadata from a browser or Node.js. The client ships as an ES module with TypeScript declarations and zero runtime dependencies.

**Public delivery is gated.** Live reads require a compatible Libretto server that offers Public delivery and an administrator who has approved the resources and locales for your site. Installing the client grants no access. Libretto turns Public delivery on per site, on request. You can try the [offline example](#try-an-offline-read) without a site or account.

[Guide and runnable example](https://docs.librettocms.com/developers/client) · [Guida ed esempio in italiano](https://docs.librettocms.com/it/developers/client)

[Build a static catalogue with Astro](https://github.com/InnestiDigital/libretto-client/tree/main/examples/astro) or [serve a catalogue with Nuxt](https://github.com/InnestiDigital/libretto-client/tree/main/examples/nuxt). Both examples follow collection cursors and render one locale at a time. Nuxt checks the grant on each page request.

## Install from npm

Use Node.js 22.13 or later. Run this command in an ESM project or a modern browser bundler with Fetch, Streams and AbortSignal support.

```sh
npm install @librettocms/client@0.2.1
```

**Upgrading from the 0.2.0 GitHub archive?** Remove the old archive dependency from your project and change your imports to `@librettocms/client`. The old name `@libretto/client` on the npm registry belongs to an unrelated project. Never install that name from the registry.

### Optional GitHub archive

For an offline installation, download `librettocms-client-0.2.1.tgz` and `SHA256SUMS` from the [GitHub release assets](https://github.com/InnestiDigital/libretto-client/releases). Place both files in your application directory. Verify the checksum before installing.

```sh
shasum -a 256 -c SHA256SUMS
npm install --offline --ignore-scripts ./librettocms-client-0.2.1.tgz
```

GitHub’s automatic source archives require a [build from source](#build-from-source).

## Try an offline read

Save this example as `example.mjs` and run `node example.mjs`. Its fake transport returns one page without contacting a server.

```js
import { createClient } from '@librettocms/client'

const installationId = '500a9c8b-7daa-42ec-b8e9-7487d968684c'
const client = createClient({
  origin: 'https://cms.example.test',
  installationId,
  fetch: async () => Response.json({
    installationId,
    locale: 'en',
    data: [{ path: '/studio', title: 'Studio', excerpt: 'Open daily.' }],
  }),
})

const result = await client.pages()
if (result.status === 200) console.log(result.data[0]?.title)
```

## Read a catalogue

Once your server supports v1, ask a site administrator to enable Public delivery in Settings and approve the resources and locales you need. Copy the application origin and public installation ID. Each installation has its own lowercase UUIDv4. A site slug, site ID, tenant URL or preview link cannot replace those settings.

```ts
import { createClient, iterate } from '@librettocms/client'

const client = createClient({
  origin: 'https://cms.example.com',
  installationId: '500a9c8b-7daa-42ec-b8e9-7487d968684c',
})

const catalogue = { locale: 'it', key: 'catalogo' }
for await (const product of iterate(cursor => client.items({ ...catalogue, cursor }))) {
  console.log(product.title, product.path)
  const detail = await client.item({ ...catalogue, path: product.path })
  if (detail.status === 200) console.log(detail.data.text, detail.data.truncated)
}
```

Replace the example settings and public aliases with approved values. Pass the exact outward path returned by the service, including its locale and any mount. The client encodes it once as a query value. Treat returned words as plain text in your UI.

## Methods

All reads accept optional `locale`, `signal` and `ifNoneMatch` in the same options object. Omit the locale to request the approved published default. List methods also accept `limit` from 1 to 50, default 20, and an opaque `cursor`.

| Call | `data` on HTTP 200 |
| --- | --- |
| `client.pages()` | `Summary[]` with path, title and excerpt |
| `client.page({ path })` | `Detail` with headings, text and a truncation flag in addition to the summary |
| `client.pageMedia({ path })` | `PageMedia` with public images in render order |
| `client.pageSeo({ path })` | `PageSeo` with title and optional description and canonical URL |
| `client.collections()` | `Collection[]` with public keys and display names |
| `client.collection({ key })` | `Collection` |
| `client.items({ key })` | `Summary[]` |
| `client.item({ key, path })` | `Detail` |
| `client.itemMedia({ key, path })` | `PageMedia` for one public collection item |
| `client.itemSeo({ key, path })` | `PageSeo` for one public collection item |
| `client.navigation({ key })` | `MenuLink[]` with labels, paths and optional children |
| `client.tokens()` | `Tokens` containing approved DTCG colour, dimension and number literals |

A successful read returns `{ status: 200, installationId, locale, data, etag, nextCursor? }`. Each method sends one GET under `/api/v1/installations/{installationId}`. Only `pages`, `collections` and `items` can return a `nextCursor`. To fetch one more page, pass that value as `cursor` with the same options. The optional `iterate` helper requests additional pages only as you consume them. Breaking the loop stops it. If a listing changes and the server returns `stale_cursor`, discard the partial listing before restarting.

## Public images and SEO metadata

A site administrator approves images and SEO separately. Use the exact published path and locale, including any mount path. Missing approval and unpublished resources both return HTTP 404. Page and collection item reads continue to work with the earlier response shapes.

```ts
const listing = await client.pages({ locale: 'it' })
if (listing.status === 200 && listing.data[0]) {
  const target = { locale: listing.locale, path: listing.data[0].path }
  const media = await client.pageMedia(target)
  if (media.status === 200) {
    for (const { src, alt } of media.data.images) {
      console.log(new URL(src, 'https://cms.example.com').href, alt)
    }
  }
}
```

Resolve each image path against your Libretto application origin. The public path includes the file namespace and filename. Preserve empty alternative text for decorative images. A response includes at most 24 images, with a truncation flag when more are available.

## Conditional requests and errors

```ts
import { DeliveryError } from '@librettocms/client'

const controller = new AbortController()
const first = await client.pages({ locale: 'it' })
if (first.status === 200 && first.etag) {
  try {
    const checked = await client.pages({
      locale: first.locale,
      ifNoneMatch: first.etag,
      signal: controller.signal,
    })
    const pages = checked.status === 304 ? first.data : checked.data
    console.log(pages.length)
  } catch (error) {
    if (error instanceof DeliveryError && error.code === 'rate_limited') {
      console.warn('Check the Retry-After header', error.retryAfter)
    } else {
      throw error
    }
  }
}
```

A 304 returns `{ status: 304, etag, data: null }`. Reuse a previous response only for the identical resource and query after a 304. A 404 can mean access was withdrawn. The client keeps no response cache, never follows redirects and makes no automatic retries. Detail text is bounded to 64 KiB of UTF-8. A malformed response, mismatched installation or response above 256 KiB fails the read.

A `DeliveryError` exposes `status`, `code` and the raw `retryAfter` header or `null`. Server codes include `invalid_query`, `not_found`, `method_not_allowed`, `stale_cursor`, `rate_limited` and `unavailable`. Other failures use `http_error`, `invalid_response`, `redirect` or `network_error` (status 0 when Fetch rejects, including a redirect refused by the runtime). Invalid arguments raise `TypeError`. Aborting a signal preserves its cancellation reason.

Requests use `credentials: 'omit'` and no referrer. To provide a test or platform transport pass `fetch` to `createClient`. A custom transport must respect the Fetch options and avoid forwarding session headers. There are no write methods or credential settings.

## Build from source

From the source directory, install the pinned development tools, run the tests and create the release archive.

```sh
npm ci --ignore-scripts
npm test
npm pack --offline
```

The tests install the packed archive into a temporary project, check its declarations against the browser and Node.js type libraries, and exercise each method with a fake transport. The archive contains the compiled module, declarations, package manifest, this guide and the [MIT license](LICENSE).

Copyright © 2026 Innesti Digital.
