import type { Media } from '@/payload-types'

const MEDIA_PATH_PREFIX = '/api/media/file/'
const DEFAULT_MEDIA_DIMENSIONS = { width: 1200, height: 800 }
const MAX_MEDIA_DIMENSION = 16_384

function hasSafeMediaFilename(filename: string): boolean {
  let decoded: string
  try {
    decoded = decodeURIComponent(filename)
  } catch {
    return false
  }

  return (
    decoded.length > 0 &&
    !decoded.split(/[\\/]/u).some((segment) => segment === '' || segment === '.' || segment === '..') &&
    !/[\u0000\r\n]/u.test(decoded)
  )
}

/**
 * Keep media on the same-origin Payload route. Payload records normally store
 * a relative URL, but older imports may contain an absolute URL or an
 * uncontrolled Cargo URL. Reducing known media paths to their pathname keeps
 * those records usable without allowing `next/image` to proxy arbitrary hosts.
 */
function normalizeMediaPath(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith('//')) return undefined

  if (trimmed.startsWith(MEDIA_PATH_PREFIX)) {
    if (trimmed.includes('?') || trimmed.includes('#')) return undefined
    const filename = trimmed.slice(MEDIA_PATH_PREFIX.length)
    return hasSafeMediaFilename(filename) ? trimmed : undefined
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return undefined
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) return undefined
  if (parsed.search || parsed.hash || !parsed.pathname.startsWith(MEDIA_PATH_PREFIX)) {
    return undefined
  }

  const filename = parsed.pathname.slice(MEDIA_PATH_PREFIX.length)
  return hasSafeMediaFilename(filename) ? parsed.pathname : undefined
}

function mediaPathFromFilename(filename: unknown): string | undefined {
  if (typeof filename !== 'string') return undefined
  const trimmed = filename.trim()
  if (!trimmed || /[\\/\u0000\r\n?#]/u.test(trimmed) || !hasSafeMediaFilename(trimmed)) {
    return undefined
  }
  return `${MEDIA_PATH_PREFIX}${encodeURIComponent(trimmed)}`
}

export function getMediaUrl(media: Media | number | null | undefined): string | undefined {
  if (!media || typeof media === 'number') return undefined
  return normalizeMediaPath(media.url) ?? mediaPathFromFilename(media.filename)
}

export function getMediaDimensions(media: Media | number | null | undefined) {
  if (!media || typeof media === 'number') return { ...DEFAULT_MEDIA_DIMENSIONS }

  const dimension = (value: unknown, fallback: number) => {
    const parsed = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback
    return Math.min(MAX_MEDIA_DIMENSION, Math.max(1, Math.round(parsed)))
  }

  return {
    width: dimension(media.width, DEFAULT_MEDIA_DIMENSIONS.width),
    height: dimension(media.height, DEFAULT_MEDIA_DIMENSIONS.height),
  }
}
