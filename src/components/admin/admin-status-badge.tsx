'use client'

/**
 * Quiet, consistent status badge. Reusable across list cells.
 */
export function AdminStatusBadge({ status }: { status?: string | null }) {
  const value = status === 'published' ? 'published' : status === 'draft' ? 'draft' : null
  if (!value) return null
  return <span className={`admin-status admin-status--${value}`}>{value}</span>
}

/**
 * Payload cell wrapper for the Projects status column.
 */
export function ProjectStatusCell({ cellData }: { cellData?: unknown }) {
  return <AdminStatusBadge status={typeof cellData === 'string' ? cellData : undefined} />
}

export default ProjectStatusCell
