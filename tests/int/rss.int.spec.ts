import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildRssFeed, escapeXml } from '@/lib/rss'

const mocks = vi.hoisted(() => ({
  getPayloadClient: vi.fn(),
}))

vi.mock('@/lib/payload', () => ({ getPayloadClient: mocks.getPayloadClient }))

describe('RSS feed helper', () => {
  it('escapes XML metacharacters and removes invalid control characters', () => {
    expect(escapeXml(`A & <B> "C" 'D'\u0001`)).toBe('A &amp; &lt;B&gt; &quot;C&quot; &apos;D&apos;')
  })

  it('builds RSS 2.0 project items with absolute project links', () => {
    const xml = buildRssFeed(
      [
        {
          title: 'A & <B>',
          slug: 'portrait & studio',
          shortDescription: 'A <short> description',
          updatedAt: '2026-08-23T12:00:00.000Z',
        },
      ],
      { siteUrl: 'https://andyjscott.com/' },
    )

    expect(xml).toContain('<rss version="2.0">')
    expect(xml).toContain('<title>A &amp; &lt;B&gt;</title>')
    expect(xml).toContain('https://andyjscott.com/projects/portrait%20%26%20studio')
    expect(xml).toContain('<description>A &lt;short&gt; description</description>')
    expect(xml).toContain('<pubDate>Sun, 23 Aug 2026 12:00:00 GMT</pubDate>')
  })
})

describe('GET /rss', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it('returns an RSS content type and a published project feed', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://andyjscott.com')
    const find = vi.fn().mockResolvedValue({
      docs: [{ title: 'Published', slug: 'published', status: 'published' }],
    })
    mocks.getPayloadClient.mockResolvedValue({
      find,
    })

    const { GET } = await import('@/app/rss/route')
    const response = await GET()
    const xml = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8')
    expect(response.headers.get('cache-control')).toContain('max-age=300')
    expect(xml).toContain('<title>Published</title>')
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'projects',
        where: { status: { equals: 'published' } },
      }),
    )
  })

  it('returns a valid empty feed when Payload is unavailable', async () => {
    mocks.getPayloadClient.mockRejectedValue(new Error('D1 unavailable'))

    const { GET } = await import('@/app/rss/route')
    const response = await GET()
    const xml = await response.text()

    expect(response.status).toBe(200)
    expect(xml).toContain('<rss version="2.0">')
    expect(xml).toContain('<channel>')
    expect(xml).not.toContain('<item>')
  })
})
