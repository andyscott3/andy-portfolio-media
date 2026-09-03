import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import type { CSSProperties } from 'react'

import ProjectIndexGrid from '@/components/project-index-grid'
import { CardLayoutPreviewProvider } from '@/components/card-layout-preview'
import { mediaFocal } from '@/lib/index-focal'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import { getPayloadClient } from '@/lib/payload'
import { getProjectPrimaryMedia, getProjectScrubFrames } from '@/lib/project-media'
import { resolvePublicCardLayout } from '@/lib/public-card-layout'
import {
  amplifyForDevelopment,
  applyDevelopmentPreviewCovers,
  developmentRenderId,
} from '@/lib/development-preview'

type CategoryPageProps = {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ visualPreview?: string | string[] }>
}

export const dynamic = 'force-dynamic'

const getCategory = cache(async (slug: string) => {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'categories',
    depth: 1,
    limit: 1,
    where: { slug: { equals: slug } },
  })
  return { payload, category: result.docs[0] }
})

export async function generateMetadata({ params, searchParams }: CategoryPageProps): Promise<Metadata> {
  const previewParams = await (
    searchParams ?? Promise.resolve<{ visualPreview?: string | string[] }>({})
  )
  if (previewParams.visualPreview === '1') return { title: 'Category preview' }

  const { slug } = await params
  const { category } = await getCategory(slug)
  if (!category) return {}

  const socialImage =
    category.seo?.socialImage && typeof category.seo.socialImage !== 'number'
      ? category.seo.socialImage
      : null
  const socialImageUrl = getMediaUrl(socialImage)
  const socialDimensions = getMediaDimensions(socialImage)
  const title = category.seo?.title ?? category.name
  const description = category.seo?.description ?? category.description ?? undefined

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: socialImageUrl
        ? [
            {
              alt: socialImage?.alt ?? category.name,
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

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const { slug } = await params
  const previewParams = await (
    searchParams ?? Promise.resolve<{ visualPreview?: string | string[] }>({})
  )
  if (previewParams.visualPreview === '1') {
    return (
      <CardLayoutPreviewProvider>
        <section aria-labelledby="category-title" className="projects-index category-index">
          <h1 className="visually-hidden" id="category-title">Category preview</h1>
          <ProjectIndexGrid previewMode projects={[]} />
        </section>
      </CardLayoutPreviewProvider>
    )
  }

  const { payload, category } = await getCategory(slug)
  if (!category) notFound()

  const result = await payload.find({
    collection: 'projects',
    depth: 1,
    limit: 100,
    sort: 'homepageOrder',
    where: {
      categories: { contains: category.id },
      status: { equals: 'published' },
    },
  })

  const resolvedProjects = resolvePublicCardLayout(result.docs, category.layout)
  const sourceProjects = resolvedProjects.projects.map((project, index) => {
    const cover = getProjectPrimaryMedia(project)
    const dimensions = getMediaDimensions(cover)
    const scrubFrames = getProjectScrubFrames(project)
      .map((media) => ({
        url: getMediaUrl(media),
        focalPoint: mediaFocal(media),
        doNotCrop: media?.doNotCrop === true,
        width: Math.max(1, Number(media?.width ?? 4)),
        height: Math.max(1, Number(media?.height ?? 3)),
      }))
      .filter(
        (frame): frame is {
          url: string
          focalPoint: { x: number; y: number }
          doNotCrop: boolean
          width: number
          height: number
        } => Boolean(frame.url),
      )
    return {
      id: project.id,
      renderId: developmentRenderId(`category-${slug}`, project.id, index),
      slug: project.slug,
      title: project.title,
      coverUrl: getMediaUrl(cover),
      coverAlt: cover?.alt ?? project.title,
      focalPoint: mediaFocal(cover),
      doNotCrop: cover?.doNotCrop === true,
      scrubFrames,
      width: dimensions.width,
      height: dimensions.height,
      placementId: project.placementId,
      projectId: project.projectId,
      pairSlot: project.pairSlot,
      scale: project.scale,
    }
  })
  const projects = applyDevelopmentPreviewCovers(
    amplifyForDevelopment(sourceProjects, 12, (project, renderIndex) => ({
      ...project,
      renderId: developmentRenderId(`category-${slug}`, project.id, renderIndex),
    })),
  )

  const backgroundMedia =
    category.backgroundImage && typeof category.backgroundImage !== 'number'
      ? category.backgroundImage
      : null
  const backgroundUrl = getMediaUrl(backgroundMedia)
  const rawBackgroundBlur = Number(category.backgroundBlur ?? 0)
  const backgroundBlur = Number.isFinite(rawBackgroundBlur)
    ? Math.min(24, Math.max(0, rawBackgroundBlur))
    : 0
  const categoryStyle = backgroundUrl
    ? ({ '--category-background-blur': `${backgroundBlur}px` } as CSSProperties)
    : undefined
  // The first project cover is the content LCP when it exists. Otherwise the
  // full-bleed category artwork is the only meaningful image on the route.
  const categoryBackgroundIsLcp = !projects[0]?.coverUrl

  return (
    <CardLayoutPreviewProvider>
      <section
        aria-labelledby="category-title"
        className={`projects-index category-index${backgroundUrl ? ' category-index--has-background' : ''}`}
        style={categoryStyle}
      >
        {backgroundUrl ? (
          <div aria-hidden="true" className="category-index__background">
            <Image
              alt=""
              fetchPriority={categoryBackgroundIsLcp ? 'high' : 'low'}
              fill
              loading={categoryBackgroundIsLcp ? 'eager' : 'lazy'}
              sizes="116vw"
              src={backgroundUrl}
            />
          </div>
        ) : null}
        <h1 id="category-title">{category.name}</h1>
        {category.description ? <p className="category-index__description">{category.description}</p> : null}
        <ProjectIndexGrid projects={projects} savedLayout={resolvedProjects.hasSavedLayout} />
      </section>
    </CardLayoutPreviewProvider>
  )
}
