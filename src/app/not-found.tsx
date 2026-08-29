import Link from 'next/link'

/** Fallback for URLs that do not resolve to either the public or admin tree. */
export default function NotFound() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '12rem 2rem' }}>
      <p style={{ marginBottom: '1rem', opacity: 0.6 }}>404</p>
      <h1>That page is not available.</h1>
      <p style={{ margin: '1rem 0 2rem', opacity: 0.75 }}>
        The link may be outdated, or the work may have moved.
      </p>
      <Link href="/">Return home</Link>
    </main>
  )
}
