'use client'

import Link from 'next/link'

/**
 * List-view title cell. Opening a project from the list leads directly to
 * the visual sequence editor, not the legacy record form.
 */
export function OpenEditorCell({
  rowData,
}: {
  rowData?: { id?: number | string; title?: string }
}) {
  const title = typeof rowData?.title === 'string' && rowData.title ? rowData.title : 'Untitled'
  const id = rowData?.id

  if (!id) {
    return <span>{title}</span>
  }

  return (
    <Link
      className="ved-open-link"
      href={`/admin/visual/projects/${id}`}
      onClick={(event) => event.stopPropagation()}
    >
      {title}
    </Link>
  )
}

export default OpenEditorCell
