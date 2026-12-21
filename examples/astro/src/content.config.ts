import { createClient, iterate } from '@librettocms/client'
import { defineCollection } from 'astro:content'
import { z } from 'astro/zod'

function required(name: string): string {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`Missing ${name}`)
  return value
}

const summary = z.object({
  locale: z.string(),
  path: z.string(),
  title: z.string(),
  excerpt: z.string(),
})

const catalogue = defineCollection({
  schema: summary,
  loader: async () => {
    const client = createClient({
      origin: required('LIBRETTO_ORIGIN'),
      installationId: required('LIBRETTO_INSTALLATION_ID'),
    })
    const key = required('LIBRETTO_COLLECTION')
    const locale = required('LIBRETTO_LOCALE')
    const size = process.env.LIBRETTO_PAGE_SIZE ?? '50'
    if (!/^(?:[1-9]|[1-4][0-9]|50)$/.test(size)) throw new Error('LIBRETTO_PAGE_SIZE must be an integer from 1 to 50')
    const limit = Number(size)

    // Return only a complete listing. A failed page must stop the build.
    const rows = new Map<string, z.infer<typeof summary> & { id: string }>()
    for await (const item of iterate(cursor => client.items({ key, locale, limit, cursor }))) {
      if (rows.has(item.path)) throw new Error('Duplicate Libretto catalogue path')
      rows.set(item.path, { ...item, locale, id: encodeURIComponent(item.path) })
    }
    return [...rows.values()]
  },
})

export const collections = { catalogue }
