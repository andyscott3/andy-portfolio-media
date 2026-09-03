import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import PublicPageRenderer from '@/components/public-page-renderer'
import { createPageMetadata, getSiteSettings } from '@/lib/metadata'
import { getPayloadClient } from '@/lib/payload'

type PublicPageProps = {
  params: Promise<{ slug: string }>
}

// These paths have dedicated routes (or redirects). Keeping them out of this
// fallback makes a mistakenly-created Page record unable to shadow those
// public experiences if route precedence changes in a future Next.js upgrade.
const RESERVED_PUBLIC_SLUGS = new Set([
  'categories',
  'collection',
  'contact',
  'moodboard',
  'projects',
])

const getPublishedPage = cache(async (slug: string) => {
  if (RESERVED_PUBLIC_SLUGS.has(slug)) return null

  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'pages',
    depth: 1,
    limit: 1,
    select: {
      title: true,
      slug: true,
      status: true,
      body: true,
      gallery: {
        image: true,
        alt: true,
        caption: true,
        id: true,
      },
      seo: {
        title: true,
        description: true,
        socialImage: true,
      },
    },
    where: {
      slug: { equals: slug },
      status: { equals: 'published' },
    },
  })
  return result.docs[0] ?? null
})

export async function generateMetadata({ params }: PublicPageProps): Promise<Metadata> {
  const { slug } = await params
  const page = await getPublishedPage(slug)
  if (!page) return {}

  const settings = await getSiteSettings()
  return createPageMetadata(page, settings)
}

export default async function PublicPage({ params }: PublicPageProps) {
  const { slug } = await params
  const page = await getPublishedPage(slug)
  if (!page) notFound()

  return <PublicPageRenderer page={page} />
}
