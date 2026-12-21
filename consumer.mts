import {
  createClient, iterate, type Client, type Collection, type Detail,
  type MenuLink, type PageMedia, type PageSeo, type Result, type Summary, type Tokens,
} from '@librettocms/client'

globalThis.fetch = async () => { throw new Error('Unexpected network request') }

const installationId = '500a9c8b-7daa-42ec-b8e9-7487d968684c'
const origin = 'https://cms.example.test'
const base = origin + '/api/v1/installations/' + installationId + '/'
const summary: Summary = { title: 'Lamp', path: '/lamp', excerpt: 'Glass lamp' }
const detail: Detail = { ...summary, headings: ['Lamp'], text: 'Glass lamp', truncated: false }
const images: PageMedia = {
  path: '/lamp', images: [{ src: '/api/media/1b29134a-fa78-4493-b5f1-b7a886a256a6/lamp.jpg', alt: 'Lamp' }], truncated: false,
}
const seo: PageSeo = { path: '/lamp', title: 'Lamp', canonical: 'https://studio.example/lamp' }
const collection: Collection = { key: 'catalogue', name: 'Lighting' }
const menu: MenuLink[] = [{ label: 'Lamp', path: '/lamp' }]
const tokens: Tokens = { spacing: { $type: 'dimension', $value: { value: 8, unit: 'px' } } }
const data = new Map<string, unknown>([
  ['pages', [summary]],
  ['pages/by-path?path=%2Flamp', detail],
  ['pages/media?path=%2Flamp', images],
  ['pages/seo?path=%2Flamp', seo],
  ['collections/catalogue/items/media?path=%2Flamp', images],
  ['collections/catalogue/items/seo?path=%2Flamp', seo],
  ['collections', [collection]],
  ['collections/catalogue', collection],
  ['collections/catalogue/items', [summary]],
  ['collections/catalogue/items/by-path?path=%2Flamp', detail],
  ['navigation/main', menu],
  ['tokens', tokens],
])

const client: Client = createClient({
  origin, installationId,
  fetch: async (url, init) => {
    if (!url.startsWith(base) || init.method !== 'GET' || init.credentials !== 'omit') throw new Error('Unexpected request')
    const route = url.slice(base.length)
    if (!data.has(route)) throw new Error('Unexpected resource')
    return Response.json({ installationId, locale: 'en', data: data.get(route) })
  },
})

async function check<T>(request: Promise<Result<T>>, expected: T) {
  const result = await request
  if (result.status !== 200 || result.installationId !== installationId || result.locale !== 'en'
    || JSON.stringify(result.data) !== JSON.stringify(expected)) throw new Error('Unexpected delivery response')
}

const { key } = collection
const { path } = summary
await check<Summary[]>(client.pages(), [summary])
await check<Detail>(client.page({ path }), detail)
await check<Collection[]>(client.collections(), [collection])
await check<Collection>(client.collection({ key }), collection)
await check<Summary[]>(client.items({ key }), [summary])
await check<Detail>(client.item({ key, path }), detail)
await check<MenuLink[]>(client.navigation({ key: 'main' }), menu)
await check<PageMedia>(client.pageMedia({ path }), images)
await check<PageMedia>(client.itemMedia({ key, path }), images)
await check<PageSeo>(client.pageSeo({ path }), seo)
await check<PageSeo>(client.itemSeo({ key, path }), seo)
await check<Tokens>(client.tokens(), tokens)

const titles: string[] = []
for await (const item of iterate(cursor => client.items({ key, cursor }))) titles.push(item.title)
if (titles.join() !== 'Lamp') throw new Error('Unexpected iteration result')
