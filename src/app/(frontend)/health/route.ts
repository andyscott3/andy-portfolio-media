export const dynamic = 'force-dynamic'

/** Lightweight liveness check that does not require a database round trip. */
export function GET(): Response {
  return Response.json(
    {
      service: 'andy-portfolio-media',
      status: 'ok',
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  )
}
