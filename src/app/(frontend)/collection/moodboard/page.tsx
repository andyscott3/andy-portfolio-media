import type { Metadata } from 'next'

import MoodboardLoader from '@/components/moodboard-loader'

export const metadata: Metadata = {
  title: 'Moodboard',
  description: 'Arrange your private collection into a custom moodboard.',
}

export default function Page() {
  return <MoodboardLoader />
}
