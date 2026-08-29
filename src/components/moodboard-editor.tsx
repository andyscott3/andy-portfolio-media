'use client'

// Kept as a compatibility entry point for the former /collection/moodboard
// route. The canonical Moodboard experience now lives on the board-first
// collection page so there is only one stateful editor to maintain.
import CollectionPage from './collection-page'

export default function MoodboardEditor() {
  return <CollectionPage />
}
