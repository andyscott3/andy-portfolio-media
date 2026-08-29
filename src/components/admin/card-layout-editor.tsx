'use client'

import { CardLayoutWorkspace } from './visual-editor/card-layout-workspace'
import { categoryAdapter, homepageAdapter, projectsIndexAdapter } from './card-layout-adapters'

/**
 * Client-side editor mount. The adapter (fetch/save logic) is constructed
 * here from primitive props so no functions cross the RSC boundary.
 */
export function CardLayoutEditor({
  categoryId,
  categorySlug,
  kind,
}: {
  categoryId?: string
  categorySlug?: string
  kind: 'homepage' | 'projectsIndex' | 'category'
}) {
  const adapter =
    kind === 'homepage'
      ? homepageAdapter()
      : kind === 'projectsIndex'
        ? projectsIndexAdapter()
        : categoryAdapter(categoryId ?? '', categorySlug ?? categoryId ?? '')

  return <CardLayoutWorkspace adapter={adapter} />
}
