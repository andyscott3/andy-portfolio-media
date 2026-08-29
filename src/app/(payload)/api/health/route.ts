export const dynamic = 'force-dynamic'

/** Keep the conventional API health URL independent from Payload/D1. */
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
