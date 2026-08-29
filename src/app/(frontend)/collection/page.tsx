import type { Metadata } from 'next'

import CollectionPage from '@/components/collection-page'

export const metadata: Metadata = {
  title: 'Moodboard',
  description: 'Build a private moodboard from selected Andy J. Scott photographs.',
}

export default function Page() {
  return <CollectionPage />
}
