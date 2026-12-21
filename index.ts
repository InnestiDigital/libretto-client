/** Public delivery v1. This package has no runtime imports. */
export interface Summary {
  path: string
  title: string
  excerpt: string
}
export interface Detail extends Summary {
  headings: string[]
  text: string
  truncated: boolean
}
export interface PageMedia {
  path: string
  images: { src: string; alt: string }[]
  truncated: boolean
}
export interface PageSeo {
  path: string
  title: string
  description?: string
  canonical?: string
}
export interface Collection { key: string; name: string }
export interface Link { label: string; path: string }
export interface MenuLink extends Link { children?: Link[] }
export type Token =
  | { $type: 'color'; $value: { colorSpace: 'srgb'; components: [number, number, number]; alpha?: number } }
  | { $type: 'dimension'; $value: { value: number; unit: 'px' | 'rem' } }
  | { $type: 'number'; $value: number }
export interface Tokens { [name: string]: Tokens | Token }

export interface ClientOptions {
  origin: string
  installationId: string
  fetch?: (url: string, init: RequestInit) => Promise<Response>
}
export interface ReadOptions {
  locale?: string
  signal?: AbortSignal
  ifNoneMatch?: string
}
export interface ListOptions extends ReadOptions { limit?: number; cursor?: string }
export type Result<T> =
  | { status: 200; etag: string | null; installationId: string; locale: string; data: T; nextCursor?: string }
  | { status: 304; etag: string | null; data: null }

const codes = {
  400: 'invalid_query', 404: 'not_found', 405: 'method_not_allowed',
  409: 'stale_cursor', 429: 'rate_limited', 503: 'unavailable',
} as const
export type DeliveryCode = (typeof codes)[keyof typeof codes] | 'http_error' | 'network_error' | 'invalid_response' | 'redirect'

export class DeliveryError extends Error {
  constructor(readonly code: DeliveryCode, readonly status: number, readonly retryAfter: string | null = null) {
    super('Libretto delivery failed (' + code + ')')
    this.name = 'DeliveryError'
  }
}

const routes = {
  pages: 'pages', page: 'pages/by-path',
  pageMedia: 'pages/media', pageSeo: 'pages/seo',
  collections: 'collections', collection: 'collections/{key}',
  items: 'collections/{key}/items', item: 'collections/{key}/items/by-path',
  itemMedia: 'collections/{key}/items/media', itemSeo: 'collections/{key}/items/seo',
  navigation: 'navigation/{key}', tokens: 'tokens',
}
type Operation = keyof typeof routes
type Query = ListOptions & { key?: string; path?: string }
type Guard<T> = (value: unknown) => value is T
type Fields = Record<string, unknown>

const object = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const only = (v: unknown, fields: string[]): v is Fields => object(v) && Object.keys(v).every(key => fields.includes(key))
const string = (v: unknown): v is string => typeof v === 'string'
const name = (v: unknown): v is string => string(v) && v.length > 0 && v.length <= 120
const alias = (v: unknown): v is string => string(v) && v.length <= 40 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(v)
const locale = (v: unknown): v is string => string(v) && /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/.test(v)
const cursor = (v: unknown): v is string => string(v) && /^[A-Za-z0-9_-]{1,512}$/.test(v)
const path = (v: unknown): v is string => string(v) && v.length <= 2048 && /^(?!.*\/\/)(?!.*\/\.{1,2}(?:\/|$))\/[^\\?#%\s\x00-\x1f\x7f]*$/.test(v)

function list<T>(guard: Guard<T>, max = 50): Guard<T[]> {
  return (v): v is T[] => Array.isArray(v) && v.length <= max && v.every(guard)
}
const collection = (v: unknown): v is Collection => only(v, ['key', 'name']) && alias(v.key) && name(v.name)
const link = (v: unknown): v is Link => only(v, ['label', 'path']) && name(v.label) && path(v.path)
const menuLink = (v: unknown): v is MenuLink => only(v, ['label', 'path', 'children']) && name(v.label)
  && path(v.path) && (v.children === undefined || list(link, 40)(v.children))

const summaryFields = ['path', 'title', 'excerpt']
const title = (v: unknown): v is string => string(v) && v.length > 0 && v.length <= 2048
function summaryValues(v: Fields) {
  return path(v.path) && title(v.title) && string(v.excerpt) && v.excerpt.length <= 300
}
const summary = (v: unknown): v is Summary => only(v, summaryFields) && summaryValues(v)
function detail(v: unknown): v is Detail {
  return only(v, [...summaryFields, 'headings', 'text', 'truncated']) && summaryValues(v)
    && Array.isArray(v.headings) && v.headings.every(string) && typeof v.truncated === 'boolean'
    && string(v.text) && new TextEncoder().encode(v.text).length <= 65536
}

const upload = /^\/api\/media\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/(?!.*\.\.)(?!.*\.w\d{1,5}\.(?:avif|webp)$)[A-Za-z0-9._-]+\.([A-Za-z]+)$/
const raster = /^(?:png|jpe?g|gif|webp|avif)$/i
function image(v: unknown): v is PageMedia['images'][number] {
  return only(v, ['src', 'alt']) && string(v.alt) && v.alt.length <= 2048
    && string(v.src) && v.src.length <= 303 && raster.test(upload.exec(v.src)?.[1] ?? '')
}
function media(v: unknown): v is PageMedia {
  return only(v, ['path', 'images', 'truncated']) && path(v.path)
    && list(image, 24)(v.images) && typeof v.truncated === 'boolean'
}
function seo(v: unknown): v is PageSeo {
  return only(v, ['path', 'title', 'description', 'canonical']) && path(v.path) && title(v.title)
    && (v.description === undefined || (string(v.description) && v.description.length <= 4096))
    && (v.canonical === undefined || (string(v.canonical) && v.canonical.length <= 4096
      && /^https?:\/\/[^\\/?#@\s]+\/[^\\?#\s]*$/.test(v.canonical) && URL.canParse(v.canonical)))
}

const channel = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1
function token(v: Fields): v is Fields & Token {
  if (!only(v, ['$type', '$value'])) return false
  const value = v.$value
  if (v.$type === 'number') return Number.isFinite(value)
  if (v.$type === 'dimension') {
    return only(value, ['value', 'unit']) && Number.isFinite(value.value) && (value.unit === 'px' || value.unit === 'rem')
  }
  return v.$type === 'color' && only(value, ['colorSpace', 'components', 'alpha']) && value.colorSpace === 'srgb'
    && Array.isArray(value.components) && value.components.length === 3 && value.components.every(channel)
    && (value.alpha === undefined || channel(value.alpha))
}
function tokens(v: unknown, depth = 0): v is Tokens {
  if (!object(v) || depth >= 8) return false
  return Object.entries(v).every(([key, child]) => /^[a-z0-9-]{1,64}$/.test(key) && key !== 'constructor' && key !== 'prototype'
    && object(child) && ('$type' in child ? token(child) : tokens(child, depth + 1)))
}

function requireOption(valid: unknown, field: string): asserts valid {
  if (!valid) throw new TypeError('Invalid Libretto ' + field)
}

function checkOptions(value: unknown, allowed?: string[]): void {
  requireOption(allowed ? only(value, allowed) : object(value), 'options')
}

function address(base: string, operation: Operation, input: Query) {
  const paged = operation === 'pages' || operation === 'collections' || operation === 'items'
  const byPath = ['page', 'item', 'pageMedia', 'itemMedia', 'pageSeo', 'itemSeo'].includes(operation)
  let route = routes[operation]
  const allowed = ['locale', 'signal', 'ifNoneMatch']
  if (route.includes('{key}')) {
    requireOption(alias(input.key), 'key')
    route = route.replace('{key}', encodeURIComponent(input.key))
    allowed.push('key')
  }
  if (byPath) allowed.push('path')
  if (paged) allowed.push('cursor', 'limit')
  checkOptions(input, allowed)
  const url = new URL(base + route)
  if (input.locale !== undefined) {
    requireOption(locale(input.locale), 'locale')
    url.searchParams.set('locale', input.locale)
  }
  if (byPath) {
    requireOption(path(input.path), 'path')
    url.searchParams.set('path', input.path)
  }
  if (input.limit !== undefined) {
    requireOption(Number.isInteger(input.limit) && input.limit >= 1 && input.limit <= 50, 'limit')
    url.searchParams.set('limit', String(input.limit))
  }
  if (input.cursor !== undefined) {
    requireOption(cursor(input.cursor), 'cursor')
    url.searchParams.set('cursor', input.cursor)
  }
  return { url: url.href, paged }
}

async function bodyOf(response: Response): Promise<unknown> {
  const invalid = new DeliveryError('invalid_response', response.status)
  if (!response.body) throw invalid
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  let bytes = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > 262144) {
        await reader.cancel()
        throw invalid
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally {
    reader.releaseLock()
  }
}

function refused(response: Response, body: unknown): DeliveryError {
  const expected = Object.entries(codes).find(([status]) => Number(status) === response.status)?.[1]
  const known = only(body, ['error']) && only(body.error, ['code']) && body.error.code === expected
  return new DeliveryError(known && expected ? expected : 'http_error', response.status, response.headers.get('retry-after'))
}

function matches(query: Query, data: unknown): boolean {
  if (query.path !== undefined) return object(data) && data.path === query.path
  if (query.key && object(data)) return data.key === query.key
  return true
}

async function payload(response: Response, signal?: AbortSignal): Promise<unknown> {
  let body: unknown
  try {
    body = await bodyOf(response)
  } catch (error) {
    signal?.throwIfAborted()
    if (response.status !== 200) throw refused(response, undefined)
    if (error instanceof DeliveryError) throw error
    throw new DeliveryError('invalid_response', response.status)
  }
  signal?.throwIfAborted()
  if (response.status !== 200) throw refused(response, body)
  return body
}

function assertDestination(response: Response, url: string): void {
  const { status } = response
  if ((response.url && response.url !== url) || response.redirected || response.type === 'opaqueredirect'
    || (status >= 300 && status < 400 && status !== 304)) {
    throw new DeliveryError('redirect', status)
  }
}

async function result<T>(response: Response, id: string, query: Query, guard: Guard<T>, paged: boolean): Promise<Result<T>> {
  const { status } = response
  const etag = response.headers.get('etag')
  if (status === 304) {
    if (!query.ifNoneMatch) throw new DeliveryError('invalid_response', status)
    return { status, data: null, etag }
  }
  const body = await payload(response, query.signal)
  if (!only(body, ['installationId', 'locale', 'data', 'nextCursor']) || body.installationId !== id
    || !locale(body.locale) || (query.locale !== undefined && body.locale !== query.locale)
    || !guard(body.data) || !matches(query, body.data)) throw new DeliveryError('invalid_response', status)
  const answer = { status: 200, installationId: id, locale: body.locale, data: body.data, etag } as const
  if (body.nextCursor === undefined) return answer
  if (!paged || !cursor(body.nextCursor) || body.nextCursor === query.cursor) throw new DeliveryError('invalid_response', status)
  return { ...answer, nextCursor: body.nextCursor }
}

export function createClient(options: ClientOptions) {
  checkOptions(options, ['origin', 'installationId', 'fetch'])
  const { origin, installationId, fetch: provided } = options
  requireOption(string(origin) && /^https?:\/\/[^\\/?#@\s]+\/?$/i.test(origin), 'origin')
  requireOption(string(installationId) && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(installationId), 'installationId')
  const base = new URL(origin).origin + '/api/v1/installations/' + encodeURIComponent(installationId) + '/'
  const send = provided === undefined ? globalThis.fetch?.bind(globalThis) : provided
  requireOption(typeof send === 'function', 'fetch')

  async function get<T>(operation: Operation, input: Query, guard: Guard<T>) {
    checkOptions(input)
    const query = { ...input }
    const { url, paged } = address(base, operation, query)
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (query.ifNoneMatch !== undefined) {
      requireOption(string(query.ifNoneMatch) && /^(?:W\/)?"[\x21\x23-\x7e]*"$/.test(query.ifNoneMatch), 'ifNoneMatch')
      headers['If-None-Match'] = query.ifNoneMatch
    }
    query.signal?.throwIfAborted()
    let response: Response
    try {
      response = await send(url, {
        method: 'GET', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        cache: 'no-store', headers, signal: query.signal,
      })
    } catch (error) {
      query.signal?.throwIfAborted()
      if (error instanceof Error && error.name === 'AbortError') throw error
      throw new DeliveryError('network_error', 0)
    }
    query.signal?.throwIfAborted()
    assertDestination(response, url)
    return result(response, installationId, query, guard, paged)
  }

  return {
    pages: (options: ListOptions = {}) => get('pages', options, list(summary)),
    page: (options: ReadOptions & { path: string }) => get('page', options, detail),
    pageMedia: (options: ReadOptions & { path: string }) => get('pageMedia', options, media),
    pageSeo: (options: ReadOptions & { path: string }) => get('pageSeo', options, seo),
    collections: (options: ListOptions = {}) => get('collections', options, list(collection)),
    collection: (options: ReadOptions & { key: string }) => get('collection', options, collection),
    items: (options: ListOptions & { key: string }) => get('items', options, list(summary)),
    item: (options: ReadOptions & { key: string; path: string }) => get('item', options, detail),
    itemMedia: (options: ReadOptions & { key: string; path: string }) => get('itemMedia', options, media),
    itemSeo: (options: ReadOptions & { key: string; path: string }) => get('itemSeo', options, seo),
    navigation: (options: ReadOptions & { key: string }) => get('navigation', options, list(menuLink, 24)),
    tokens: (options: ReadOptions = {}) => get('tokens', options, tokens),
  }
}

export type Client = ReturnType<typeof createClient>

/** Request the next page only as the consumer advances. A stale cursor remains a caller decision. */
export async function* iterate<T>(read: (cursor?: string) => Promise<Result<T[]>>): AsyncGenerator<T> {
  const seen = new Set<string>()
  let previous: { installationId: string; locale: string } | undefined
  let cursor: string | undefined
  do {
    const result = await read(cursor)
    if (result.status !== 200 || (previous && (previous.installationId !== result.installationId || previous.locale !== result.locale))) {
      throw new DeliveryError('invalid_response', result.status)
    }
    previous = { installationId: result.installationId, locale: result.locale }
    cursor = result.nextCursor
    if (cursor && seen.has(cursor)) throw new DeliveryError('invalid_response', result.status)
    if (cursor) seen.add(cursor)
    yield* result.data
  } while (cursor)
}
