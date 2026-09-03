import type { ImageLoaderProps } from 'next/image'

const MEDIA_PREFIX = '/api/media/file/'

export default function cloudflareImageLoader({ src, width, quality }: ImageLoaderProps) {
  if (!src.startsWith(MEDIA_PREFIX)) return src

  const encodedFilename = src.slice(MEDIA_PREFIX.length)
  let filename: string

  try {
    filename = decodeURIComponent(encodedFilename)
  } catch {
    return src
  }

  const params = new URLSearchParams({
    file: filename,
    w: String(width),
    q: String(quality ?? 75),
  })

  return `/api/media-image?${params.toString()}`
}
