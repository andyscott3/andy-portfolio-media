/**
 * Local-only repair for Cargo projects imported before homepage eligibility
 * was derived from their media. It never talks to remote Cloudflare bindings.
 */
import 'dotenv/config'
import path from 'node:path'

import { getPayload } from 'payload'

function resolveId(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if ('value' in record) return resolveId(record.value)
    if ('id' in record) return resolveId(record.id)
  }
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

function assertLocalOnly() {
  if (process.env.CLOUDFLARE_LOCAL_ONLY !== 'true') {
    throw new Error('Refusing homepage repair without CLOUDFLARE_LOCAL_ONLY=true')
  }

  const configured = String(process.env.CLOUDFLARE_LOCAL_PERSIST_PATH ?? '').trim()
  const wranglerRoot = path.resolve('.wrangler')
  const persistPath = path.resolve(configured)
  const relative = path.relative(wranglerRoot, persistPath)
  if (!configured || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Refusing homepage repair outside the local .wrangler directory')
  }
}

async function main() {
  assertLocalOnly()
  const { default: config } = await import('../src/payload.config.js')
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'projects',
    depth: 0,
    limit: 100,
    sort: 'id',
  })

  let enabled = 0
  let disabled = 0

  for (const project of result.docs) {
    const galleryIds = (project.gallery ?? [])
      .map((placement) => resolveId(placement.image))
      .filter((id): id is number => id !== null)
    const uniqueGalleryIds = [...new Set(galleryIds)]
    const hasCover = resolveId(project.coverImage) !== null
    const eligible = hasCover && uniqueGalleryIds.length >= 4
    const provenance = project.migrationMetadata?.provenance
    const rawSourceOrder =
      provenance && typeof provenance === 'object' && !Array.isArray(provenance)
        ? (provenance as Record<string, unknown>).sourceOrder
        : undefined
    const sourceOrder = Number(rawSourceOrder)
    const homepageOrder = Number.isFinite(sourceOrder) ? sourceOrder : Number(project.id)

    await payload.update({
      collection: 'projects',
      id: project.id,
      data: {
        showOnHomepage: eligible,
        homepageOrder: eligible ? homepageOrder : null,
        homepageImages: eligible
          ? uniqueGalleryIds.slice(0, 4).map((image) => ({ image }))
          : [],
      },
    })

    if (eligible) enabled += 1
    else disabled += 1
  }

  if (typeof payload.destroy === 'function') await payload.destroy()
  console.log(`Homepage content repaired: ${enabled} enabled, ${disabled} excluded for insufficient media.`)
}

void main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
