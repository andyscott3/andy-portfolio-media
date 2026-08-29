import type { AdminViewServerProps } from 'payload'

import { CardLayoutEditor } from './card-layout-editor'
import { RedirectToEditor } from './redirect-to-editor'

/** Full-window editor for the homepage layout: /admin/visual/homepage */
export function HomepageLayoutView() {
  return <CardLayoutEditor kind="homepage" />
}

/** Full-window editor for the Projects index layout: /admin/visual/projects-index */
export function ProjectsIndexLayoutView() {
  return <CardLayoutEditor kind="projectsIndex" />
}

/** Full-window editor for one category layout: /admin/visual/category/:id */
export async function CategoryLayoutView(props: AdminViewServerProps) {
  const segments = Array.isArray(props.params?.segments) ? (props.params.segments as string[]) : []
  const categoryId = segments[2]
  if (!categoryId) {
    return (
      <div className="ved-shell">
        <div className="ved-loading">No category selected.</div>
      </div>
    )
  }

  let slug = categoryId
  try {
    const category = await props.initPageResult.req.payload.findByID({
      collection: 'categories',
      id: categoryId,
      depth: 0,
    })
    if (category?.slug) slug = category.slug
  } catch {
    // Unknown id — keep the raw id as slug so the editor still opens.
  }

  return <CardLayoutEditor categoryId={categoryId} categorySlug={slug} kind="category" />
}

/** Global record view redirects into the visual editor. */
export function HomepageLayoutEntry() {
  return <RedirectToEditor href="/admin/visual/homepage" />
}

export function ProjectsIndexLayoutEntry() {
  return <RedirectToEditor href="/admin/visual/projects-index" />
}
