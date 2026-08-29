import type { CardLayoutAdapter, CardPlacement, CardProject, PageSettings } from './visual-editor/card-layout-workspace'
import { toId } from './visual-editor/api'

type RawRow = { id?: unknown; project?: unknown; pairSlot?: unknown; scale?: unknown }

function rowToPlacement(value: unknown): CardPlacement | null {
  const record = value as RawRow | null
  if (!record?.id) return null
  const projectId =
    typeof record.project === 'number'
      ? String(record.project)
      : typeof record.project === 'string'
        ? record.project
        : null
  if (!projectId) return null
  return {
    id: String(record.id),
    projectId,
    pairSlot: record.pairSlot === 'left' || record.pairSlot === 'right' ? record.pairSlot : null,
    scale: typeof record.scale === 'number' ? record.scale : 1,
  }
}

async function parse<T>(response: Response): Promise<T> {
  const body = await response.json().catch((): null => null)
  if (!response.ok) {
    throw new Error(
      body && typeof body === 'object' && 'errors' in body
        ? (body as { errors: Array<{ message?: string }> }).errors
            .map((e) => e.message)
            .filter(Boolean)
            .join(', ')
        : `Request failed (${response.status})`,
    )
  }
  return body as T
}

function toCardProject(project: Record<string, unknown>): CardProject {
  const cover = project.coverImage as Record<string, unknown> | null
  const coverUrl = typeof cover?.url === 'string' ? cover.url : null
  return {
    id: String(project.id),
    title: typeof project.title === 'string' ? project.title : 'Untitled',
    slug: typeof project.slug === 'string' ? project.slug : String(project.id),
    coverImageId: cover?.id != null ? String(cover.id) : null,
    coverAlt: typeof cover?.alt === 'string' ? cover.alt : String(project.title ?? ''),
    coverUrl,
    coverWidth: typeof cover?.width === 'number' ? cover.width : 3,
    coverHeight: typeof cover?.height === 'number' ? cover.height : 2,
    status: project.status === 'published' ? 'published' : 'draft',
  }
}

async function fetchProjects(where: Record<string, unknown>): Promise<CardProject[]> {
  const params = new URLSearchParams({
    depth: '1',
    limit: '200',
    sort: 'homepageOrder',
  })
  for (const [key, value] of Object.entries(where)) {
    params.set(`where[${key}]`, String(value))
  }
  const result = await parse<{ docs?: Array<Record<string, unknown>> }>(
    await fetch(`/api/projects?${params.toString()}`, { credentials: 'same-origin' }),
  )
  return (result.docs ?? []).map(toCardProject)
}

async function fetchGlobalPlacements(slug: string): Promise<CardPlacement[]> {
  const doc = await parse<{ placements?: unknown[] }>(
    await fetch(`/api/globals/${slug}?depth=0`, { credentials: 'same-origin' }),
  )
  return (doc.placements ?? []).map(rowToPlacement).filter(Boolean) as CardPlacement[]
}

async function saveGlobalPlacements(slug: string, placements: CardPlacement[]) {
  try {
    await parse(
      await fetch(`/api/globals/${slug}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          placements: placements.map((p) => ({
            id: p.id.startsWith('tmp-') ? undefined : p.id,
            project: toId(p.projectId),
            pairSlot: p.pairSlot ?? null,
            scale: p.scale ?? 1,
          })),
        }),
      }),
    )
    return { ok: true as const }
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save' }
  }
}

async function fetchHomepageSettings(): Promise<PageSettings> {
  const doc = await parse<{ homepage?: Partial<PageSettings> }>(
    await fetch('/api/globals/site-settings?depth=0', { credentials: 'same-origin' }),
  )
  const homepage = doc.homepage ?? {}
  const mode = homepage.defaultLayoutMode
  return {
    defaultLayoutMode: mode === 'columns' || mode === 'order' ? mode : 'drift',
    columns: typeof homepage.columns === 'number' ? homepage.columns : 4,
    orderItemHeight: typeof homepage.orderItemHeight === 'number' ? homepage.orderItemHeight : 220,
    maxWidth: typeof homepage.maxWidth === 'number' ? homepage.maxWidth : 100,
  }
}

async function saveHomepageSettings(settings: PageSettings) {
  try {
    const current = await parse<{ homepage?: Record<string, unknown> }>(
      await fetch('/api/globals/site-settings?depth=0', { credentials: 'same-origin' }),
    )
    await parse(
      await fetch('/api/globals/site-settings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          homepage: {
            ...(current.homepage ?? {}),
            ...settings,
          },
        }),
      }),
    )
    return { ok: true as const }
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save homepage settings' }
  }
}

/** Main Projects index adapter. */
export function projectsIndexAdapter(): CardLayoutAdapter {
  return {
    kind: 'projectsIndex',
    title: 'Projects index',
    editorHref: '/admin/visual/projects-index',
    settingsHref: '/admin/design',
    previewPath: '/projects?visualPreview=1',
    fetchPlacements: () => fetchGlobalPlacements('projects-index-layout'),
    savePlacements: (placements) => saveGlobalPlacements('projects-index-layout', placements),
    fetchCandidates: () => fetchProjects({ 'status[equals]': 'published' }),
  }
}

/** Homepage adapter — eligibility stays on the Project's showOnHomepage. */
export function homepageAdapter(): CardLayoutAdapter {
  return {
    kind: 'homepage',
    title: 'Homepage',
    editorHref: '/admin/visual/homepage',
    settingsHref: '/admin/design',
    pageSettings: {
      fetch: fetchHomepageSettings,
      save: saveHomepageSettings,
    },
    previewPath: '/?visualPreview=1',
    fetchPlacements: () => fetchGlobalPlacements('homepage-layout'),
    savePlacements: (placements) => saveGlobalPlacements('homepage-layout', placements),
    fetchCandidates: () => fetchProjects({ 'status[equals]': 'published', 'showOnHomepage[equals]': 'true' }),
  }
}

/** Category adapter — saved per-category sequence, independent from the index. */
export function categoryAdapter(categoryId: string, categorySlug: string): CardLayoutAdapter {
  return {
    kind: 'category',
    title: 'Category layout',
    editorHref: `/admin/visual/category/${categoryId}`,
    settingsHref: `/admin/collections/categories/${categoryId}`,
    previewPath: `/categories/${encodeURIComponent(categorySlug)}?visualPreview=1`,
    fetchPlacements: async () => {
      const category = await parse<{ layout?: unknown[] }>(
        await fetch(`/api/categories/${categoryId}?depth=0`, { credentials: 'same-origin' }),
      )
      return (category.layout ?? []).map(rowToPlacement).filter(Boolean) as CardPlacement[]
    },
    savePlacements: async (placements) => {
      try {
        await parse(
          await fetch(`/api/categories/${categoryId}`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              layout: placements.map((p) => ({
                id: p.id.startsWith('tmp-') ? undefined : p.id,
                project: toId(p.projectId),
                pairSlot: p.pairSlot ?? null,
                scale: p.scale ?? 1,
              })),
            }),
          }),
        )
        return { ok: true as const }
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save' }
      }
    },
    fetchCandidates: () =>
      fetchProjects({ 'status[equals]': 'published', 'categories[contains]': categoryId }),
  }
}
