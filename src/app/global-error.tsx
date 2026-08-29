'use client'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body>
        <main
          data-error-digest={error.digest}
          style={{ maxWidth: 720, margin: '0 auto', padding: '12rem 2rem' }}
        >
          <p style={{ marginBottom: '1rem', opacity: 0.6 }}>Service unavailable</p>
          <h1>We could not load the portfolio.</h1>
          <p style={{ margin: '1rem 0 2rem', opacity: 0.75 }}>
            Please try again in a moment.
          </p>
          <button type="button" onClick={() => reset()}>
            Try again
          </button>
        </main>
      </body>
    </html>
  )
}
