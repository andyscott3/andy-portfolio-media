'use client'

import Link from 'next/link'
import { useEffect } from 'react'

export default function FrontendError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '12rem 2rem' }}>
      <p style={{ marginBottom: '1rem', opacity: 0.6 }}>Something went wrong</p>
      <h1>We could not load this page.</h1>
      <p style={{ margin: '1rem 0 2rem', opacity: 0.75 }}>
        Please try again, or return to the portfolio home.
      </p>
      <button type="button" onClick={() => reset()} style={{ marginRight: '1rem' }}>
        Try again
      </button>
      <Link href="/">Return home</Link>
    </main>
  )
}
