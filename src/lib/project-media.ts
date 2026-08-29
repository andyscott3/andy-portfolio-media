import type { Media, Project } from '@/payload-types'

type MediaReference = Media | number | null | undefined

function asMedia(value: MediaReference): Media | undefined {
  return value && typeof value !== 'number' ? value : undefined
}

function orderedMedia(
  items:
    | {
        image: MediaReference
      }[]
    | null
    | undefined,
): Media[] {
  return (
    items
      ?.map((item) => asMedia(item.image))
      .filter((media): media is Media => Boolean(media)) ?? []
  )
}

/**
 * The explicit cover is authoritative. Older records fall back to the first
 * homepage image and then the first permanent gallery image.
 */
export function getProjectPrimaryMedia(project: Pick<Project, 'coverImage' | 'gallery' | 'homepageImages'>) {
  const cover = asMedia(project.coverImage)
  if (cover) return cover

  const homepageImage = orderedMedia(project.homepageImages)[0]
  if (homepageImage) return homepageImage

  return asMedia(project.gallery?.[0]?.image)
}

/**
 * Explicit scrub references take precedence. The four legacy homepage
 * references remain a backwards-compatible fallback until they are replaced.
 */
export function getProjectScrubMedia(
  project: Pick<Project, 'scrubImages' | 'homepageImages'>,
): Media[] {
  const scrubImages = orderedMedia(project.scrubImages)
  if (scrubImages.length > 0) return scrubImages

  return orderedMedia(project.homepageImages)
}

/**
 * Scrub frames for thumbnails. When no scrub references are configured at
 * all, the project's gallery itself becomes the scrub sequence — so focal
 * targets saved on gallery images are reflected on the hover thumbnails.
 */
export function getProjectScrubFrames(
  project: Pick<Project, 'scrubImages' | 'homepageImages' | 'gallery'>,
): Media[] {
  const explicit = getProjectScrubMedia(project)
  if (explicit.length > 0) return explicit

  return orderedMedia(project.gallery)
}
