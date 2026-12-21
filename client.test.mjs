import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { createClient, DeliveryError, iterate } from './dist/index.js'

const origin = 'https://delivery.example.test'
const installationId = '500a9c8b-7daa-42ec-b8e9-7487d968684c'
const config = { origin: origin + '/', installationId }
const base = origin + '/api/v1/installations/' + installationId + '/'
const tag = 'W/"rev-1"'
const summary = { path: '/studio/it/vetro+blu/è/', title: 'Vetro blu', excerpt: 'Vetro soffiato a mano.' }
const detail = { ...summary, headings: ['Vetro blu'], text: 'Una lampada.', truncated: false }
const src = '/api/media/1b29134a-fa78-4493-b5f1-b7a886a256a6/lamp.jpg'
const media = { path: summary.path, images: [{ src, alt: '' }, { src, alt: 'Lampada blu' }], truncated: false }
const seo = { path: summary.path, title: 'Vetro blu · Studio', description: summary.excerpt, canonical: 'https://studio.example' + summary.path }
const collection = { key: 'catalogo', name: 'Catalogo' }
const navigation = [{ label: 'Home', path: '/studio/it/', children: [{ label: 'Vetro', path: summary.path }] }]
const tokens = {
  color: { ink: { $type: 'color', $value: { colorSpace: 'srgb', components: [0.2, 0.3, 0.4], alpha: 0.75 } } },
  gap: { $type: 'dimension', $value: { value: 1.5, unit: 'rem' } },
  weight: { $type: 'number', $value: 500 },
}
const answer = (data, extra = {}) => Response.json({ installationId, locale: 'it', data, ...extra }, { headers: { ETag: tag } })
const failure = (status, code) => Response.json({ error: { code } }, { status })
const errorIs = (code, status) => error => error instanceof DeliveryError && error.code === code && error.status === status

function stub(...responses) {
  const calls = []
  const client = createClient({ ...config, fetch: async (url, init) => {
    calls.push({ url, init })
    const response = responses.shift()
    if (response instanceof Error) throw response
    if (!response) throw new Error('Unexpected request')
    return response
  } })
  return { client, calls }
}

test('every v1 operation builds a credential-free URL and validates its own public shape', async () => {
  const encoded = '%2Fstudio%2Fit%2Fvetro%2Bblu%2F%C3%A8%2F'
  const operations = [
    ['pages', { locale: 'it', limit: 3, cursor: 'next_2' }, 'pages?locale=it&limit=3&cursor=next_2', [summary]],
    ['page', { locale: 'it', path: summary.path }, 'pages/by-path?locale=it&path=' + encoded, detail],
    ['pageMedia', { path: summary.path }, 'pages/media?path=' + encoded, media],
    ['pageSeo', { locale: 'it', path: summary.path }, 'pages/seo?locale=it&path=' + encoded, seo],
    ['collections', {}, 'collections', [collection]],
    ['collection', { key: 'catalogo' }, 'collections/catalogo', collection],
    ['items', { key: 'catalogo', limit: 50 }, 'collections/catalogo/items?limit=50', [summary]],
    ['item', { key: 'catalogo', path: summary.path }, 'collections/catalogo/items/by-path?path=' + encoded, detail],
    ['itemMedia', { key: 'catalogo', locale: 'it', path: summary.path }, 'collections/catalogo/items/media?locale=it&path=' + encoded, media],
    ['itemSeo', { key: 'catalogo', path: summary.path }, 'collections/catalogo/items/seo?path=' + encoded, seo],
    ['navigation', { key: 'main-menu' }, 'navigation/main-menu', navigation],
    ['tokens', { locale: 'it' }, 'tokens?locale=it', tokens],
  ]
  for (const [operation, options, path, data] of operations) {
    const { client, calls } = stub(answer(data))
    const result = await client[operation](options)
    assert.deepEqual(result, { status: 200, etag: tag, installationId, locale: 'it', data })
    assert.deepEqual(calls, [{ url: base + path, init: {
      method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit',
      redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal: undefined,
    } }])
  }
})

test('rejects invalid IDs, origins, extra keys, ambiguous paths and query limits before fetching', async () => {
  for (const id of ['studio', installationId.toUpperCase(), installationId.replace('42ec', '52ec'), installationId + '/pages']) {
    assert.throws(() => createClient({ ...config, installationId: id }), TypeError)
  }
  for (const origin of ['file:///tmp', 'https://u@example.test', 'https://example.test/other', 'https://example.test/?x', 'https://example.test/#preview']) {
    assert.throws(() => createClient({ ...config, origin }), TypeError)
  }
  assert.throws(() => createClient({ ...config, slug: 'studio' }), TypeError)
  assert.throws(() => createClient({ ...config, token: 'secret' }), TypeError)
  const { client, calls } = stub()
  for (const path of ['relative', '//other.test', '/a//b', '/../private', '/./here', '/x/%2e', '/x?preview', '/x#name', '/a\\b', '/a b', '/' + 'x'.repeat(2048)]) {
    await assert.rejects(client.page({ path }), TypeError)
  }
  for (const input of [{ limit: 0 }, { limit: 51 }, { limit: 1.5 }, { cursor: 'a/b' }, { locale: 'en_US' }, { site: 'x' }, { ifNoneMatch: 'bad\r\nheader' }]) {
    await assert.rejects(client.pages(input), TypeError)
  }
  await assert.rejects(client.items({ key: '../pages' }), TypeError)
  await assert.rejects(client.collection({ key: 'catalogo', cursor: 'a' }), TypeError)
  await assert.rejects(client.navigation({ key: 'main', limit: 4 }), TypeError)
  await assert.rejects(client.tokens({ headers: { Authorization: 'secret' } }), TypeError)
  await assert.rejects(client.pageSeo({ locale: 'it' }), TypeError)
  await assert.rejects(client.pageMedia({ path: summary.path, cursor: 'next' }), TypeError)
  await assert.rejects(client.itemMedia({ key: 'catalogo', path: '/x?site=other' }), TypeError)
  await assert.rejects(client.itemSeo({ path: summary.path }), TypeError)
  assert.equal(calls.length, 0)
})

test('preserves empty alternative text, empty media lists, truncation and omitted SEO fields', async () => {
  const { path, title } = summary
  const none = { path, images: [], truncated: false }
  const full = { path, images: Array(24).fill({ src, alt: '' }), truncated: true }
  const { client } = stub(answer(none), answer(full), answer({ path, title }), failure(404, 'not_found'))
  assert.deepEqual((await client.pageMedia({ path })).data, none)
  assert.deepEqual((await client.itemMedia({ key: 'catalogo', path })).data, full)
  assert.deepEqual((await client.pageSeo({ path })).data, { path, title })
  await assert.rejects(client.itemSeo({ key: 'catalogo', path, ifNoneMatch: tag }), errorIs('not_found', 404))
})

test('rejects indirect media addresses, extra fields, mismatched paths, ambiguous URLs and collection cursors', async () => {
  const input = { path: summary.path }
  const item = { ...input, key: 'catalogo' }
  for (const bad of [origin + src, src + '?name=lamp', src + '.w1280.avif', src + '.svg', src.replace('lamp', 'a/b'),
    src.replace('lamp', 'a..b'), src.replace('lamp', 'a'.repeat(252)), '/api/media/other/lamp.jpg']) {
    const data = { ...media, images: [{ src: bad, alt: '' }] }
    await assert.rejects(stub(answer(data)).client.itemMedia(item), errorIs('invalid_response', 200))
  }
  for (const images of [[{ src }], [{ src, alt: 'x'.repeat(2049) }], [{ src, alt: '', privateId: 'id' }], Array(25).fill({ src, alt: '' })]) {
    await assert.rejects(stub(answer({ ...media, images })).client.pageMedia(input), errorIs('invalid_response', 200))
  }
  for (const diff of [
    { path: '/' }, { title: '' }, { title: 'a'.repeat(2049) }, { description: 'x'.repeat(4097) }, { og: {} },
    { canonical: 'https://user@example.com/' }, { canonical: 'javascript:1' }, { canonical: '//host/page' },
    { canonical: 'https://example.test/x?preview' }, { canonical: 'https://host:99999/' }, { canonical: 'https://host/#x' },
  ]) await assert.rejects(stub(answer({ ...seo, ...diff })).client.pageSeo(input), errorIs('invalid_response', 200))
  await assert.rejects(stub(answer(seo, { nextCursor: 'another' })).client.itemSeo(item), errorIs('invalid_response', 200))
  await assert.rejects(stub(answer({ ...detail, media })).client.item(item), errorIs('invalid_response', 200))
})

test('conditional reads preserve the server validator, return no cached content and respect revocation', async () => {
  const { client, calls } = stub(answer([summary]), new Response(null, { status: 304, headers: { ETag: tag } }), failure(404, 'not_found'))
  const first = await client.pages()
  const options = { ifNoneMatch: first.etag }
  assert.deepEqual(await client.pages(options), { status: 304, data: null, etag: tag })
  assert.equal(calls[1].init.headers['If-None-Match'], tag)
  await assert.rejects(client.pages(options), errorIs('not_found', 404))
  assert.equal(calls.length, 3)
})

test('refuses redirects, mismatched identities, unsafe links, unapproved fields and oversized bodies', async () => {
  const wrong = '100a9c8b-7daa-42ec-b8e9-7487d968684c'
  const cases = [
    ['pages', {}, answer([], { installationId: wrong })],
    ['pages', { locale: 'en-US' }, answer([])],
    ['pages', {}, answer([], { total: 25 })],
    ['pages', {}, answer([{ ...summary, raw: 'private' }])],
    ['page', { path: '/' }, answer(detail)],
    ['page', { path: summary.path }, answer({ ...detail, text: 'é'.repeat(32769) })],
    ['collection', { key: 'other' }, answer(collection)],
    ['collection', { key: 'catalogo' }, answer(collection, { nextCursor: 'another' })],
    ['navigation', { key: 'main' }, answer([{ label: 'Away', path: '//example.test' }])],
    ['navigation', { key: 'main' }, answer([{ label: 'Home', path: '/', children: navigation }])],
    ['tokens', {}, answer({ ink: { $type: 'color', $value: '{color.ink}' } })],
    ['tokens', {}, answer({ gap: { ...tokens.gap, $description: 'private' } })],
    ['tokens', {}, answer({ weight: { $type: 'number', $value: '1' } })],
    ['tokens', {}, answer({ weight: { $type: 'color', $value: { colorSpace: 'srgb', components: [1, 0, 5] } } })],
    ['tokens', {}, answer({ constructor: tokens.weight })],
    ['pages', {}, new Response(' '.repeat(262145))],
    ['pages', {}, new Response('malformed')],
  ]
  for (const [operation, options, response] of cases) {
    await assert.rejects(stub(response).client[operation](options), errorIs('invalid_response', 200))
  }
  await assert.rejects(stub(Response.redirect(origin + '/admin')).client.pages(), errorIs('redirect', 302))
  await assert.rejects(stub(new Response(null, { status: 304 })).client.pages(), errorIs('invalid_response', 304))
})

test('iteration is lazy and opt-in, stops on consumer break, and rejects repeated or stale cursors', async () => {
  const page = (path, nextCursor) => answer([{ ...summary, path }], { nextCursor })
  const { client, calls } = stub(page('/a', 'abc'), page('/b', 'def'), page('/c'))
  const stream = iterate(cursor => client.items({ key: 'catalogo', limit: 1, cursor }))
  assert.equal(calls.length, 0)
  assert.equal((await stream.next()).value.path, '/a')
  assert.equal(calls.length, 1)
  for await (const item of stream) {
    assert.equal(item.path, '/b')
    break
  }
  assert.equal(calls.length, 2)
  assert.equal(calls[1].url, base + 'collections/catalogo/items?limit=1&cursor=abc')
  const complete = stub(page('/a', 'abc'), page('/b'))
  const rows = await Array.fromAsync(iterate(cursor => complete.client.pages({ cursor })))
  assert.deepEqual(rows.map(row => row.path), ['/a', '/b'])
  const cycle = stub(page('/a', 'abc'), page('/b', 'def'), page('/c', 'abc'))
  await assert.rejects(Array.fromAsync(iterate(cursor => cycle.client.pages({ cursor }))), errorIs('invalid_response', 200))
  const stale = stub(page('/a', 'abc'), failure(409, 'stale_cursor'))
  await assert.rejects(Array.fromAsync(iterate(cursor => stale.client.pages({ cursor }))), errorIs('stale_cursor', 409))
  assert.equal(stale.calls.length, 2)
})

test('surfaces typed HTTP and fetch errors once without leaking private error messages', async () => {
  const throttled = failure(429, 'rate_limited')
  throttled.headers.set('Retry-After', '45')
  const { client, calls } = stub(throttled, failure(503, 'unavailable'), new Response('private', { status: 502 }), new Error('private'))
  await assert.rejects(client.pages(), error => errorIs('rate_limited', 429)(error) && error.retryAfter === '45')
  await assert.rejects(client.pages(), errorIs('unavailable', 503))
  await assert.rejects(client.pages(), error => errorIs('http_error', 502)(error) && !error.message.includes('private'))
  await assert.rejects(client.pages(), error => errorIs('network_error', 0)(error) && !error.message.includes('private'))
  assert.equal(calls.length, 4)
})

test('passes cancellation through to fetch and never starts a pre-cancelled read', async () => {
  const stop = new AbortController()
  let passed
  const client = createClient({ ...config, fetch: async (_, init) => {
    passed = init.signal
    stop.abort()
    return answer([])
  } })
  await assert.rejects(client.pages({ signal: stop.signal }), { name: 'AbortError' })
  assert.equal(passed, stop.signal)
  const { client: idle, calls } = stub()
  await assert.rejects(idle.pages({ signal: stop.signal }), { name: 'AbortError' })
  assert.equal(calls.length, 0)
})

test('ESM artifact has generated types, no runtime dependency and stays within the 5 KiB gzip target', async () => {
  const read = path => readFile(new URL(path, import.meta.url), 'utf8')
  const manifest = JSON.parse(await read('./package.json'))
  const js = await read('./dist/index.js')
  const declarations = await read('./dist/index.d.ts')
  assert.equal(manifest.name, '@librettocms/client')
  assert.equal(manifest.repository.url, 'git+https://github.com/InnestiDigital/libretto-client.git')
  assert.deepEqual(manifest.publishConfig, { access: 'public', tag: 'latest' })
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.license, 'MIT')
  assert.deepEqual(Object.keys(manifest.dependencies ?? {}), [])
  assert.doesNotMatch(js + declarations, /\b(?:import|require)\b/)
  assert.match(declarations, /function createClient\(/)
  assert.ok(gzipSync(js).length <= 5120, 'Client size exceeds 5 KiB gzip')
})
