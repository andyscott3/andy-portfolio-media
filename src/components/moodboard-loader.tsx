'use client'

import dynamic from 'next/dynamic'

const MoodboardEditor = dynamic(() => import('./moodboard-editor'), {
  loading: () => <p className="moodboard-loading">Loading moodboard…</p>,
  ssr: false,
})

export default function MoodboardLoader() {
  return <MoodboardEditor />
}
