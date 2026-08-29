import type { AdminViewServerProps } from 'payload'

import { ProjectCreateScreen } from './settings-screen'
import { VisualEditorWorkspace } from './visual-editor/workspace'

/**
 * Keep Payload's document route and the custom visual route on the same editor
 * experience. The list title cell opens the visual route directly, while an
 * existing record opened through Payload lands here without the old
 * settings-only dead end.
 */
export function ProjectEditorEntry(props: AdminViewServerProps) {
  const segments = Array.isArray(props.params?.segments) ? props.params.segments : []
  const routeID = segments[2] && segments[2] !== 'create' ? segments[2] : undefined
  // The document view passes the loaded `doc` (with its id) rather than a
  // standalone docID prop in this version.
  const directID =
    props.docID ??
    (props as { doc?: { id?: number | string } }).doc?.id ??
    (props as { initPageResult?: { docID?: number | string } }).initPageResult?.docID
  const docID = directID != null && String(directID) !== 'create' ? directID : routeID

  if (!docID) {
    return <ProjectCreateScreen />
  }

  return <VisualEditorWorkspace projectId={String(docID)} initialMode="details" />
}

export default ProjectEditorEntry
