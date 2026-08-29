'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import Link from 'next/link'
import React from 'react'

/**
 * Entry point from the standard project form into the full-screen visual
 * sequence editor. Rendered as a UI field directly above the gallery array.
 */
export function OpenVisualEditor() {
  const { id } = useDocumentInfo()

  if (!id) {
    return (
      <p className="open-visual-editor__hint">
        Save the project once to enable the visual sequence editor.
      </p>
    )
  }

  return (
    <Link className="open-visual-editor" href={`/admin/visual/projects/${id}`}>
      <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
        <rect height="14" rx="1.5" width="17" x="3.5" y="5" />
        <rect height="8" width="6" x="6" y="8" />
        <rect height="8" width="4" x="14" y="8" />
      </svg>
      Open visual sequence editor
    </Link>
  )
}

export default OpenVisualEditor
