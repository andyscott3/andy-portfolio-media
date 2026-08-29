'use client'
import type { AdminViewServerProps } from 'payload'

import { CategorySettingsScreen } from './category-settings-screen'

/**
 * Category record view: Details is the stable starting point for both new and
 * existing categories. The Details screen links directly to Layout mode after
 * a category has an id, so there is no query-string-only navigation state.
 */
export function CategoryEditorEntry(props: AdminViewServerProps) {
  const segments = Array.isArray(props.params?.segments) ? props.params.segments : []
  const routeID = segments[2] && segments[2] !== 'create' ? segments[2] : undefined
  const directID =
    props.docID ??
    (props as { doc?: { id?: number | string } }).doc?.id ??
    (props as { initPageResult?: { docID?: number | string } }).initPageResult?.docID
  const id = directID != null && String(directID) !== 'create' ? directID : routeID

  return <CategorySettingsScreen categoryId={id ? String(id) : undefined} />
}

export default CategoryEditorEntry
