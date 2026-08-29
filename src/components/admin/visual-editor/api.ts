/**
 * REST helpers for the visual sequence editor workspace.
 *
 * The workspace runs inside the admin (same-origin, cookie-authenticated) and
 * deliberately talks to the standard Payload REST API — no bespoke backend.
 */

export type EditorMedia = {
  id: string
  url?: string | null
  /** Media-library defaults. Editing these affects every use of the image. */
  alt?: string | null
  caption?: string | null
  credit?: string | null
  filename?: string | null
  width?: number | null
  height?: number | null
  fileSize?: number | null
  mimeType?: string | null
  focalPoint?: { x: number; y: number }
  doNotCrop?: boolean
}

export type EditorPlacement = {
  /** Payload array-row id; temporary ids start with `tmp-` until first save. */
  id: string
  imageId: string
  pairSlot?: 'left' | 'right' | null
  scale?: number | null
  altOverride?: string | null
  captionOverride?: string | null
  /** Project-specific phone image (stored under presentation.mobile.image). */
  mobileImageId?: string | null
  /** Legacy per-row values echoed back on save so nothing is lost. */
  presentation?: Record<string, unknown>
}

export type EditorProject = {
  id: string
  title: string
  slug: string
  status: 'draft' | 'published'
  client?: string | null
  year?: number | null
  coverImageId?: string | null
  gallery: EditorPlacement[]
}

async function parse(response: Response): Promise<unknown> {
  const body = await response.json().catch((): null => null)
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'errors' in body
        ? (body as { errors: Array<{ message?: string }> }).errors
            .map((error) => error.message)
            .filter(Boolean)
            .join(', ')
        : `Request failed (${response.status})`
    throw new Error(message || `Request failed (${response.status})`)
  }
  return body
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function toPlacement(value: unknown): EditorPlacement | null {
  const record = asRecord(value)
  if (!record?.id) return null
  const image = record.image
  const imageId = typeof image === 'number' ? String(image) : typeof image === 'string' ? image : null
  if (!imageId) return null

  const presentation = asRecord(record.presentation)
  const mobile = asRecord(presentation?.mobile)
  const mobileImage = mobile?.image
  const mobileImageId =
    typeof mobileImage === 'number'
      ? String(mobileImage)
      : typeof mobileImage === 'string'
        ? mobileImage
        : null

  return {
    id: String(record.id),
    imageId,
    pairSlot: record.pairSlot === 'left' || record.pairSlot === 'right' ? record.pairSlot : null,
    scale: typeof record.scale === 'number' ? record.scale : 1,
    altOverride: typeof record.altOverride === 'string' ? record.altOverride : '',
    captionOverride: typeof record.captionOverride === 'string' ? record.captionOverride : '',
    mobileImageId,
    presentation: presentation ?? {},
  }
}

export async function fetchProject(projectId: string): Promise<EditorProject> {
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}?depth=0`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  const document_ = asRecord(await parse(response))
  if (!document_) throw new Error('Project not found')

  return {
    id: String(document_.id),
    title: typeof document_.title === 'string' ? document_.title : 'Untitled',
    slug: typeof document_.slug === 'string' ? document_.slug : '',
    status: document_.status === 'published' ? 'published' : 'draft',
    client: typeof document_.client === 'string' ? document_.client : null,
    year: typeof document_.year === 'number' ? document_.year : null,
    coverImageId:
      typeof document_.coverImage === 'number'
        ? String(document_.coverImage)
        : typeof document_.coverImage === 'string'
          ? document_.coverImage
          : null,
    gallery: Array.isArray(document_.gallery)
      ? (document_.gallery.map(toPlacement).filter(Boolean) as EditorPlacement[])
      : [],
  }
}

export async function fetchMedia(): Promise<EditorMedia[]> {
  const response = await fetch('/api/media?limit=1000&sort=-updatedAt', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  const result = asRecord(await parse(response))
  const docs = (Array.isArray(result?.docs) ? result.docs : []).map((value) => {
    const record = asRecord(value)
    return record
      ? ({
          id: String(record.id),
          alt: typeof record.alt === 'string' ? record.alt : null,
          caption: typeof record.caption === 'string' ? record.caption : null,
          credit: typeof record.credit === 'string' ? record.credit : null,
          filename: typeof record.filename === 'string' ? record.filename : null,
          url: typeof record.url === 'string' ? record.url : null,
          width: typeof record.width === 'number' ? record.width : null,
          height: typeof record.height === 'number' ? record.height : null,
          fileSize: typeof record.fileSize === 'number' ? record.fileSize : null,
          mimeType: typeof record.mimeType === 'string' ? record.mimeType : null,
          focalPoint: (() => {
            const focal = asRecord(record.focalPoint)
            return {
              x: typeof focal?.x === 'number' ? focal.x : 0.5,
              y: typeof focal?.y === 'number' ? focal.y : 0.5,
            }
          })(),
          doNotCrop: record.doNotCrop === true,
        } satisfies EditorMedia)
      : null
  })
  return docs.filter(Boolean) as EditorMedia[]
}

/**
 * Patch a single Media document. These are library-level defaults, so a saved
 * change affects every project that uses the image unless that project has a
 * placement-specific override.
 */
export async function patchMediaDoc(
  mediaId: string,
  patch: Partial<Pick<EditorMedia, 'alt' | 'caption' | 'credit' | 'doNotCrop'>> & {
    focalPoint?: { x: number; y: number }
  },
): Promise<SaveResult> {
  try {
    const response = await fetch(`/api/media/${encodeURIComponent(mediaId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(patch),
    })
    await parse(response)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not save image' }
  }
}

export type SaveResult = { ok: boolean; error?: string }

/** Payload rejects string ids for integer-PK collections; coerce where safe. */
export function toId(value: string | number | null | undefined): number | string | null {
  if (value == null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value)
  const numeric = Number(value)
  return Number.isFinite(numeric) && String(numeric) === value.trim() ? numeric : value
}

/** Persist the sequence (and optionally a new cover). Partial PATCH. */
export async function saveSequence(
  projectId: string,
  gallery: EditorPlacement[],
  coverImageId?: string | null,
  options?: { status?: 'draft' | 'published' },
): Promise<SaveResult> {
  try {
    const payload = {
      gallery: gallery.map((placement) => {
        const row: Record<string, unknown> = {
          image: toId(placement.imageId),
          pairSlot: placement.pairSlot ?? null,
          scale: placement.scale ?? 1,
          altOverride: placement.altOverride ?? '',
          captionOverride: placement.captionOverride ?? '',
          // Echo legacy values untouched; only the mobile image is managed here.
          presentation: {
            ...(placement.presentation ?? {}),
            mobile: placement.mobileImageId
              ? { ...(asRecord((placement.presentation ?? {}).mobile) ?? {}), mode: 'replacement', image: placement.mobileImageId }
              : { mode: 'show' },
          },
        }
        if (!placement.id.startsWith('tmp-')) row.id = placement.id
        return row
      }),
      ...(coverImageId !== undefined ? { coverImage: toId(coverImageId) } : {}),
      ...(options?.status ? { status: options.status } : {}),
    }

    const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    })
    await parse(response)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not save' }
  }
}
