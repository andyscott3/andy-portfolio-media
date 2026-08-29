import { getPayload } from 'payload'
import { cache } from 'react'

import configPromise from '@/payload.config'

// React's cache is request-scoped during an App Router render. It prevents
// the root layout and nested pages from constructing separate Payload clients
// for the same request without introducing cross-request content caching.
export const getPayloadClient = cache(async () => {
  const config = await configPromise
  return getPayload({ config })
})
