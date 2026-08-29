import type { Media } from '@/payload-types'

export function getMediaUrl(media: Media | number | null | undefined): string | undefined {
  if (!media || typeof media === 'number') return undefined
  if (media.url) return media.url
  if (media.filename) return `/api/media/file/${encodeURIComponent(media.filename)}`
  return undefined
}

export function getMediaDimensions(media: Media | number | null | undefined) {
  if (!media || typeof media === 'number') {
    return { width: 1200, height: 800 }
  }
  return {
    width: media.width ?? 1200,
    height: media.height ?? 800,
  }
}
