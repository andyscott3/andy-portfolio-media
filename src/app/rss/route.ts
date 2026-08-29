import { getPayloadClient } from '@/lib/payload'
import { buildRssFeed, siteOrigin, type RssProject } from '@/lib/rss'

export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  let projects: RssProject[] = []

  try {
    const payload = await getPayloadClient()
    const result = await payload.find({
      collection: 'projects',
      depth: 0,
      limit: 1000,
      sort: '-updatedAt',
      where: { status: { equals: 'published' } },
    })
    projects = Array.isArray(result.docs) ? result.docs : []
  } catch {
    // Keep /rss valid while Payload/D1 is unavailable. Consumers can safely
    // retry an empty feed instead of receiving an HTML error document.
  }

  const body = buildRssFeed(projects, {
    siteUrl: siteOrigin(process.env.NEXT_PUBLIC_SITE_URL),
  })

  return new Response(body, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      'Content-Type': 'application/rss+xml; charset=utf-8',
    },
  })
}
