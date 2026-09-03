import { getCloudflareContext } from '@opennextjs/cloudflare'

export const dynamic = 'force-dynamic'

const ALLOWED_WIDTHS = [256, 480, 768, 1280, 1920, 2560] as const

function requestedWidth(value: string | null) {
  const width = Number(value)
  if (!Number.isFinite(width)) return 768
  return ALLOWED_WIDTHS.find((candidate) => candidate >= width) ?? ALLOWED_WIDTHS.at(-1)!
}

function validFilename(value: string | null): value is string {
  return Boolean(value && value.length <= 255 && !/[\\/\0-\x1f\x7f]/.test(value))
}

function contentTypeFor(filename: string) {
  const extension = filename.split('.').at(-1)?.toLowerCase()
  return (
    {
      avif: 'image/avif',
      gif: 'image/gif',
      jpeg: 'image/jpeg',
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    }[extension ?? ''] ?? 'application/octet-stream'
  )
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const filename = url.searchParams.get('file')

  if (!validFilename(filename)) return new Response('Invalid image', { status: 400 })

  // `next dev` already owns a Wrangler proxy through Payload. Opening a
  // second proxy here can trigger another remote-binding OAuth session, so
  // local authoring reuses Payload's same-origin file response. Production
  // runs in workerd and takes the direct R2 + Images path below.
  if (process.env.NODE_ENV !== 'production') {
    const originalUrl = new URL(`/api/media/file/${encodeURIComponent(filename)}`, url)
    const original = await fetch(originalUrl)
    if (!original.ok || !original.body) return new Response('Image not found', { status: 404 })

    return new Response(original.body, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': original.headers.get('Content-Type') ?? contentTypeFor(filename),
      },
    })
  }

  const { env } = await getCloudflareContext({ async: true })
  const object = await env.R2.get(filename)
  if (!object?.body) return new Response('Image not found', { status: 404 })

  const cacheControl = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'

  if (!env.IMAGES) {
    return new Response(object.body, {
      headers: {
        'Cache-Control': cacheControl,
        'Content-Type': object.httpMetadata?.contentType ?? contentTypeFor(filename),
        ETag: object.httpEtag,
      },
    })
  }

  const quality = Math.min(85, Math.max(50, Number(url.searchParams.get('q')) || 75))
  const transformed = await env.IMAGES.input(object.body)
    .transform({ fit: 'scale-down', width: requestedWidth(url.searchParams.get('w')) })
    .output({ format: 'image/webp', quality })

  return new Response(transformed.image(), {
    headers: {
      'Cache-Control': cacheControl,
      'Content-Type': 'image/webp',
      ETag: object.httpEtag,
      Vary: 'Accept',
    },
  })
}
