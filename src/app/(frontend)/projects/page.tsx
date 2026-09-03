import type { Metadata } from 'next'

import ProjectIndexGrid from '@/components/project-index-grid'
import { CardLayoutPreviewProvider } from '@/components/card-layout-preview'
import { mediaFocal } from '@/lib/index-focal'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import { getPayloadClient } from '@/lib/payload'
import { getProjectPrimaryMedia, getProjectScrubFrames } from '@/lib/project-media'
import { resolvePublicCardLayout } from '@/lib/public-card-layout'
import {
  amplifyForDevelopmentLanes,
  applyDevelopmentPreviewCovers,
  developmentRenderId,
} from '@/lib/development-preview'

export const metadata: Metadata = {
  title: 'Projects',
}

type ProjectsPageProps = {
  searchParams?: Promise<{ visualPreview?: string | string[] }>
}

export default async function ProjectsPage({ searchParams }: ProjectsPageProps = {}) {
  const params = await (searchParams ?? Promise.resolve<{ visualPreview?: string | string[] }>({}))
  const previewMode = params.visualPreview === '1'
  if (previewMode) {
    return (
      <CardLayoutPreviewProvider>
        <section aria-labelledby="projects-title" className="projects-index">
          <h1 className="visually-hidden" id="projects-title">Projects</h1>
          <ProjectIndexGrid previewMode projects={[]} />
        </section>
      </CardLayoutPreviewProvider>
    )
  }

  const payload = await getPayloadClient()
  const [result, layout] = await Promise.all([
    payload.find({
      collection: 'projects',
      depth: 1,
      limit: 100,
      sort: 'homepageOrder',
      select: {
        title: true,
        slug: true,
        coverImage: true,
        gallery: { image: true },
        scrubImages: { image: true },
        homepageImages: { image: true },
      },
      where: { status: { equals: 'published' } },
    }),
    payload.findGlobal({
      slug: 'projects-index-layout',
      depth: 0,
      select: {
        placements: {
          project: true,
          pairSlot: true,
          scale: true,
          id: true,
        },
      },
    }),
  ])

  const resolvedProjects = resolvePublicCardLayout(result.docs, layout.placements)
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
      renderId: developmentRenderId('projects-index', project.id, index),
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
    amplifyForDevelopmentLanes(sourceProjects, 13, (project, renderIndex) => ({
      ...project,
      renderId: developmentRenderId('projects-index', project.id, renderIndex),
    })),
  )

  return (
    <CardLayoutPreviewProvider>
      <section aria-labelledby="projects-title" className="projects-index">
        <h1 className="visually-hidden" id="projects-title">Projects</h1>
        <ProjectIndexGrid projects={projects} savedLayout={resolvedProjects.hasSavedLayout} />
      </section>
    </CardLayoutPreviewProvider>
  )
}
