import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import { ProjectPageRenderer, type ProjectVideo } from '@/components/project-page-renderer'
import type { ProjectGalleryItem } from '@/components/project-gallery'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import { absoluteSiteUrl, getSiteSettings, getSiteUrl } from '@/lib/metadata'
import { getPayloadClient } from '@/lib/payload'
import { getProjectPrimaryMedia } from '@/lib/project-media'
import { amplifyForDevelopment, developmentRenderId } from '@/lib/development-preview'

type ProjectPageProps = {
  params: Promise<{
    slug: string
  }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// Keep the public project payload focused on fields rendered by the gallery,
// video embeds, and page metadata. In particular, omit migration/admin fields
// and unrelated relationships (categories, related projects, poster uploads).
const PROJECT_PAGE_SELECT = {
  title: true,
  slug: true,
  shortDescription: true,
  coverImage: true,
  gallery: {
    image: true,
    pairSlot: true,
    scale: true,
    altOverride: true,
    captionOverride: true,
    id: true,
  },
  videos: {
    provider: true,
    embedUrl: true,
    videoId: true,
    title: true,
    aspectRatio: true,
    captionOrCredit: true,
    id: true,
  },
  seo: {
    title: true,
    description: true,
    socialImage: true,
  },
} as const

const getPublishedProject = cache(async (slug: string) => {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'projects',
    depth: 1,
    limit: 1,
    select: PROJECT_PAGE_SELECT,
    where: {
      slug: { equals: slug },
      status: { equals: 'published' },
    },
  })
  return result.docs[0] ?? null
})

export async function generateMetadata({ params, searchParams }: ProjectPageProps): Promise<Metadata> {
  const previewParams = await searchParams
  // Preview metadata must not turn into a cached public lookup. The iframe is
  // populated through the authenticated live-preview bridge after load.
  if (previewParams.visualPreview === '1') return { title: 'Project preview' }

  const { slug } = await params
  const project = await getPublishedProject(slug)
  if (!project) return {}

  const primary = getProjectPrimaryMedia(project)
  const socialImage =
    project.seo?.socialImage && typeof project.seo.socialImage !== 'number'
      ? project.seo.socialImage
      : primary
  const metadataBase = getSiteUrl()
  const socialImageUrl = absoluteSiteUrl(getMediaUrl(socialImage), metadataBase)
  const socialDimensions = getMediaDimensions(socialImage)
  const title = project.seo?.title ?? project.title
  const description = project.seo?.description ?? project.shortDescription ?? undefined

  return {
    metadataBase,
    title,
    description,
    openGraph: {
      title,
      description,
      images: socialImageUrl
        ? [
            {
              alt: primary?.alt ?? project.title,
              height: socialDimensions.height,
              url: socialImageUrl,
              width: socialDimensions.width,
            },
          ]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [socialImageUrl].filter((url): url is string => Boolean(url)),
    },
  }
}

export default async function ProjectPage({ params, searchParams }: ProjectPageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([params, searchParams])
  // The admin visual editor embeds this page with the marker set. In that
  // mode the server renders an empty shell — unpublished content must never
  // be served to the browser directly; it arrives via authenticated
  // postMessage from the admin instead.
  const previewMode = resolvedSearchParams.visualPreview === '1'

  // Do not query Payload at all for a visual-preview request. Payload's local
  // API is intentionally privileged and can return drafts, so even a
  // correctly filtered query here would risk putting unpublished fields into
  // the HTML/RSC payload before the authenticated admin bridge is established.
  // The live-preview iframe receives its current document through
  // postMessage after it proves it is the same-origin admin parent.
  if (previewMode) {
    return <ProjectPageRenderer editorMode initialItems={[]} previewMode project={null} />
  }

  const project = await getPublishedProject(slug)
  if (!project) notFound()

  const settings = await getSiteSettings()
  const sourceItems: ProjectGalleryItem[] =
    project.gallery?.flatMap((item, index) => {
      const media = item.image
      if (typeof media === 'number') return []
      const url = getMediaUrl(media)
      if (!url) return []
      const dimensions = getMediaDimensions(media)
      return [
        {
          id: item.id ?? index,
          renderId: developmentRenderId(`gallery-${project.slug}`, item.id ?? index, index),
          mediaId: String(media.id),
          url,
          alt: item.altOverride ?? media.alt,
          filename: media.filename ?? `image-${index + 1}`,
          projectTitle: project.title,
          projectSlug: project.slug,
          caption: item.captionOverride ?? media.caption,
          width: dimensions.width,
          height: dimensions.height,
          pairSlot: item.pairSlot ?? null,
          scale: item.scale ?? 1,
        },
      ]
    }) ?? []
  const items = amplifyForDevelopment(sourceItems, 18, (item, renderIndex) => ({
    ...item,
    renderId: developmentRenderId(`gallery-${project.slug}`, item.id, renderIndex),
  }))

  return (
    <ProjectPageRenderer
      editorMode={previewMode}
      galleryConfig={{
        maxWidth: 100,
        orderItemHeight: settings.homepage?.orderItemHeight ?? 220,
      }}
      initialItems={items}
      initialVideos={((project as unknown as { videos?: ProjectVideo[] }).videos ?? [])}
      previewMode={previewMode}
      project={{ id: project.id, slug: project.slug, title: project.title }}
    />
  )
}
