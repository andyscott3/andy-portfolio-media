import HomeGallery from '@/components/home-gallery'
import { CardLayoutPreviewProvider } from '@/components/card-layout-preview'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import { getSiteSettings } from '@/lib/metadata'
import { getPayloadClient } from '@/lib/payload'
import { getProjectPrimaryMedia, getProjectScrubFrames } from '@/lib/project-media'
import { mediaFocal } from '@/lib/index-focal'
import { resolveDriftPresentation } from '@/lib/drift-layout'
import { resolvePublicCardLayout } from '@/lib/public-card-layout'
import {
  amplifyForDevelopmentLanes,
  applyDevelopmentPreviewCovers,
  developmentRenderId,
} from '@/lib/development-preview'

// Payload's default find limit is 10. Keep this explicit and in line with
// the public Projects index so additional eligible homepage projects are not
// silently dropped before the saved layout is resolved.
const HOMEPAGE_PROJECT_QUERY_LIMIT = 100

function automaticDriftWidth(index: number) {
  return [37.8861, 40.905, 31.6397][index % 3]
}

type HomePageProps = {
  searchParams?: Promise<{ visualPreview?: string | string[] }>
}

export default async function HomePage({ searchParams }: HomePageProps = {}) {
  const params = await (searchParams ?? Promise.resolve<{ visualPreview?: string | string[] }>({}))
  const previewMode = params.visualPreview === '1'
  if (previewMode) {
    return (
      <CardLayoutPreviewProvider>
        <HomeGallery
          columns={4}
          initialMode="drift"
          maxWidth={100}
          orderItemHeight={220}
          previewMode
          projects={[]}
        />
      </CardLayoutPreviewProvider>
    )
  }

  const payload = await getPayloadClient()

  const [settingsResult, projectsResult, layoutResult] = await Promise.all([
    // The root layout and metadata use the same request-scoped helper. This
    // avoids a second Site Settings/D1 read during a normal page render.
    getSiteSettings(),
    payload.find({
      collection: 'projects',
      depth: 1,
      limit: HOMEPAGE_PROJECT_QUERY_LIMIT,
      sort: 'homepageOrder',
      select: {
        title: true,
        slug: true,
        homepagePresentation: {
          driftWidth: true,
          driftOffset: true,
          driftHorizontalOffset: true,
          driftOverrides: true,
        },
        coverImage: true,
        gallery: { image: true },
        scrubImages: { image: true },
        homepageImages: { image: true },
      },
      where: {
        status: { equals: 'published' },
        showOnHomepage: { equals: true },
      },
    }),
    payload.findGlobal({
      slug: 'homepage-layout',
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

  const resolvedProjects = resolvePublicCardLayout(
    projectsResult.docs,
    layoutResult.placements,
  )
  const sourceProjects = resolvedProjects.projects.map((project, index) => {
    const image = getProjectPrimaryMedia(project)
    const dimensions = getMediaDimensions(image)
    const scrubImages = getProjectScrubFrames(project)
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
    const drift = resolveDriftPresentation({
      ...project.homepagePresentation,
      driftWidth: project.homepagePresentation?.driftWidth ?? automaticDriftWidth(index),
    })
    return {
      id: project.id,
      renderId: developmentRenderId('home-project', project.id, index),
      slug: project.slug,
      title: project.title,
      coverUrl: getMediaUrl(image),
      images: scrubImages,
      coverAlt: image?.alt ?? project.title,
      focalPoint: mediaFocal(image),
      doNotCrop: image?.doNotCrop === true,
      width: dimensions.width,
      height: dimensions.height,
      driftWidth: drift.width,
      driftOffset: drift.offset,
      driftHorizontalOffset: drift.horizontalOffset,
      placementId: project.placementId,
      projectId: project.projectId,
      pairSlot: project.pairSlot,
      scale: project.scale,
    }
  })
  const projects = applyDevelopmentPreviewCovers(
    amplifyForDevelopmentLanes(sourceProjects, 13, (project, renderIndex) => ({
      ...project,
      renderId: developmentRenderId('home-project', project.id, renderIndex),
    })),
  )

  const initialMode =
    settingsResult.homepage?.defaultLayoutMode === 'columns' ||
    settingsResult.homepage?.defaultLayoutMode === 'order'
      ? settingsResult.homepage.defaultLayoutMode
      : 'drift'
  const intro = settingsResult.homepage?.intro?.trim()

  return (
    <CardLayoutPreviewProvider>
      {intro ? <p className="homepage-intro">{intro}</p> : null}
      <HomeGallery
        columns={settingsResult.homepage?.columns ?? 4}
        initialMode={initialMode}
        maxWidth={settingsResult.homepage?.maxWidth ?? 100}
        orderItemHeight={settingsResult.homepage?.orderItemHeight ?? 220}
        projects={projects}
        savedLayout={resolvedProjects.hasSavedLayout}
      />
    </CardLayoutPreviewProvider>
  )
}
