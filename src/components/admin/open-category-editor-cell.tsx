'use client'

import Link from 'next/link'

/**
 * Categories list: the name cell opens the category Details view. Layout mode
 * is available from the same editor after the category has been created.
 */
export function OpenCategoryEditorCell({
  rowData,
}: {
  rowData?: { id?: number | string; name?: string }
}) {
  const name = rowData?.name || 'Untitled'
  const id = rowData?.id

  if (!id) return <span>{name}</span>

  return (
    <Link
      className="ved-open-link"
      href={`/admin/collections/categories/${id}`}
      onClick={(event) => event.stopPropagation()}
    >
      {name}
    </Link>
  )
}

export default OpenCategoryEditorCell
