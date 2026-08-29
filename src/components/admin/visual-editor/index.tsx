import type { AdminViewServerProps } from 'payload'
import Link from 'next/link'

import { VisualEditorWorkspace } from './workspace'

/**
 * Full-window admin view: /admin/visual/projects/:id
 *
 * Custom views matched by route render without the admin template, giving the
 * workspace the entire viewport. Auth is still enforced by the admin route.
 */
export function VisualEditorView(props: AdminViewServerProps) {
  const segments = Array.isArray(props.params?.segments)
    ? (props.params?.segments as string[])
    : []
  const [, collectionSlug, docId] = segments

  if (collectionSlug !== 'projects' || !docId) {
    return (
      <div className="ved-shell">
        <div className="ved-loading" role="alert">
          The visual editor currently supports projects.{' '}
          <Link href="/admin/collections/projects">Back to projects</Link>.
        </div>
      </div>
    )
  }

  return <VisualEditorWorkspace projectId={docId} />
}

export default VisualEditorView
