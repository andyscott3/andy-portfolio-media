import { clampScale, type PairSlot } from '@/lib/visual-sequence'

/** A sanitized layout row safe to pass from a Server Component to the client. */
export type PublicCardPlacement = {
  placementId: string
  projectId: string
  pairSlot: PairSlot | null
  scale: number
}

export type PublicCardProject<T> = T & PublicCardPlacement

export type PublicCardLayoutResult<T> = {
  /** Candidates in the public display order, with presentation metadata. */
  projects: PublicCardProject<T>[]
  /** True only when at least one saved row resolved to an eligible candidate. */
  hasSavedLayout: boolean
}

type RawLayoutRow = {
  id?: unknown
  project?: unknown
  pairSlot?: unknown
  scale?: unknown
}

function readId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (!value || typeof value !== 'object') return null

  const record = value as Record<string, unknown>
  if ('id' in record) return readId(record.id)
  if ('value' in record) return readId(record.value)
  return null
}

function parseRows(value: readonly unknown[] | null | undefined): RawLayoutRow[] {
  if (!Array.isArray(value)) return []

  return value.filter(
    (row): row is RawLayoutRow => Boolean(row && typeof row === 'object'),
  )
}

/**
 * Resolve Payload layout rows against a query that already contains only
 * public candidates. Payload relationships are accepted both as ids and as
 * populated objects so changing the query depth cannot accidentally break the
 * public renderer.
 *
 * A non-empty saved sequence is authoritative: omitted candidates stay
 * omitted, which preserves the editor's "unplaced" meaning. Invalid or stale
 * rows are ignored. If no row resolves, the caller's existing query order is
 * retained as a safe fallback.
 */
export function resolvePublicCardLayout<T extends { id: string | number }>(
  candidates: readonly T[],
  rawRows: readonly unknown[] | null | undefined,
): PublicCardLayoutResult<T> {
  const fallbackProjects = candidates.map((project): PublicCardProject<T> => ({
    ...project,
    placementId: `fallback-${String(project.id)}`,
    projectId: String(project.id),
    pairSlot: null,
    scale: 1,
  }))

  const rows = parseRows(rawRows)
  if (rows.length === 0) {
    return { projects: fallbackProjects, hasSavedLayout: false }
  }

  const candidatesById = new Map(candidates.map((project) => [String(project.id), project]))
  const seenProjectIds = new Set<string>()
  const projects: PublicCardProject<T>[] = []

  rows.forEach((row, index): void => {
    const projectId = readId(row.project)
    if (!projectId || seenProjectIds.has(projectId)) return

    const project = candidatesById.get(projectId)
    if (!project) return

    seenProjectIds.add(projectId)
    projects.push({
      ...project,
      placementId: readId(row.id) ?? `saved-${projectId}-${index}`,
      projectId,
      pairSlot: row.pairSlot === 'left' || row.pairSlot === 'right' ? row.pairSlot : null,
      scale: clampScale(row.scale),
    })
  })

  if (projects.length === 0) {
    return { projects: fallbackProjects, hasSavedLayout: false }
  }

  return { projects, hasSavedLayout: true }
}
