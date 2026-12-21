import { createClient, DeliveryError, iterate, type Summary } from '@librettocms/client'

// Only the server chooses the installation and collection. Never forward request headers to delivery.
export default defineEventHandler(async event => {
  const { origin, installationId, collection, locale, pageSize } = useRuntimeConfig(event).libretto
  const failure = (statusCode: number, statusMessage: string, wait?: string | null) => {
    setResponseStatus(event, statusCode)
    const retryAfter = wait && /^[0-9]{1,9}$/.test(wait) ? wait : undefined
    if (retryAfter) setResponseHeader(event, 'Retry-After', Number(retryAfter))
    return {
      statusCode, statusMessage, retryAfter,
      locale: typeof locale === 'string' && /^it(?:-|$)/.test(locale) ? 'it' : 'en',
    }
  }
  if (Object.keys(getQuery(event)).length) return failure(400, 'Invalid catalogue request')
  if (!locale || !collection || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    return failure(500, 'Invalid catalogue configuration')
  }

  try {
    const client = createClient({ origin, installationId })
    const rows = new Map<string, Summary>()
    const signal = AbortSignal.timeout(15_000)
    for await (const item of iterate(cursor => client.items({ key: collection, locale, limit: pageSize, cursor, signal }))) {
      if (rows.has(item.path)) return failure(502, 'Invalid catalogue response')
      rows.set(item.path, item)
    }
    return { locale, items: [...rows.values()] }
  } catch (error) {
    if (error instanceof TypeError) return failure(500, 'Invalid catalogue configuration')
    if (error instanceof DeliveryError) {
      switch (error.code) {
        case 'not_found': return failure(404, 'Catalogue unavailable')
        case 'stale_cursor': return failure(409, 'Catalogue changed')
        case 'rate_limited': return failure(429, 'Too many requests', error.retryAfter)
        case 'unavailable': return failure(503, 'Catalogue temporarily unavailable', error.retryAfter)
        case 'network_error': return failure(503, 'Catalogue temporarily unavailable')
        default: return failure(502, 'Invalid catalogue response')
      }
    }
    return failure(503, 'Catalogue temporarily unavailable')
  }
})
