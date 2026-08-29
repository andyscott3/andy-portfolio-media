import type { MetadataRoute } from 'next'

import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

const SITEMAP_LIMIT = 1000
const RESERVED_PAGE_SLUGS = new Set([
  'admin',
  'api',
  'categories',
  'collection',
  'contact',
  'health',
  'moodboard',
  'projects',
])

function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://andyjscott.com').replace(/\/$/, '')
}

/** Build a complete sitemap when D1 is available, with static fallbacks below. */
function entry(url: string, lastModified?: string | null): MetadataRoute.Sitemap[number] {
  return {
    url,
    changeFrequency: 'weekly',
    ...(lastModified ? { lastModified } : {}),
  }
}

function staticEntries(origin: string): MetadataRoute.Sitemap {
  const paths = ['/', '/projects', '/moodboard', '/contact']

  return paths.map((path) => ({
    ...entry(`${origin}${path}`),
    priority: path === '/' ? 1 : 0.7,
  }))
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin()
  const base = staticEntries(origin)

  try {
    const payload = await getPayloadClient()
    const [projects, categories, pages] = await Promise.all([
      payload.find({
        collection: 'projects',
        depth: 0,
        limit: SITEMAP_LIMIT,
        where: { status: { equals: 'published' } },
      }),
      payload.find({
        collection: 'categories',
        depth: 0,
        limit: SITEMAP_LIMIT,
      }),
      payload.find({
        collection: 'pages',
        depth: 0,
        limit: SITEMAP_LIMIT,
        where: { status: { equals: 'published' } },
      }),
    ])

    return [
      ...base,
      ...projects.docs.flatMap((project) =>
        project.slug
          ? [entry(`${origin}/projects/${encodeURIComponent(project.slug)}`, project.updatedAt)]
          : [],
      ),
      ...categories.docs.flatMap((category) =>
        category.slug
          ? [entry(`${origin}/categories/${encodeURIComponent(category.slug)}`, category.updatedAt)]
          : [],
      ),
      ...pages.docs.flatMap((page) => {
        if (!page.slug || RESERVED_PAGE_SLUGS.has(page.slug)) return []
        return [entry(`${origin}/${encodeURIComponent(page.slug)}`, page.updatedAt)]
      }),
    ]
  } catch {
    // A sitemap should remain useful during a D1 incident or while a new
    // environment is being provisioned; static portfolio routes are safe.
    return base
  }
}
