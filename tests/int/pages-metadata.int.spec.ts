import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getPayloadClient: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
}))

vi.mock('next/navigation', () => ({ notFound: mocks.notFound }))
vi.mock('@/components/public-page-renderer', () => ({
  default: vi.fn((props) => props),
}))
vi.mock('@/lib/payload', () => ({ getPayloadClient: mocks.getPayloadClient }))

describe('public Pages route', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('only fetches published pages and renders the resolved document', async () => {
    const page = {
      id: 1,
      slug: 'about',
      status: 'published' as const,
      title: 'About',
      body: null as unknown,
    }
    const find = vi.fn().mockResolvedValue({ docs: [page] })
    mocks.getPayloadClient.mockResolvedValue({ find })

    const { default: PublicPage } = await import('@/app/(frontend)/[slug]/page')
    const rendered = await PublicPage({ params: Promise.resolve({ slug: 'about' }) })

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'pages',
        where: {
          slug: { equals: 'about' },
          status: { equals: 'published' },
        },
      }),
    )
    expect(rendered).toEqual(
      expect.objectContaining({
        props: expect.objectContaining({ page }),
      }),
    )
  })

  it('returns a 404 when a matching page is not published', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    mocks.getPayloadClient.mockResolvedValue({ find })

    const { default: PublicPage } = await import('@/app/(frontend)/[slug]/page')
    await expect(
      PublicPage({ params: Promise.resolve({ slug: 'draft-only' }) }),
    ).rejects.toThrow('NOT_FOUND')

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          slug: { equals: 'draft-only' },
          status: { equals: 'published' },
        },
      }),
    )
  })

  it('does not let a generic page shadow a dedicated public path', async () => {
    const find = vi.fn()
    mocks.getPayloadClient.mockResolvedValue({ find })

    const { default: PublicPage } = await import('@/app/(frontend)/[slug]/page')
    await expect(
      PublicPage({ params: Promise.resolve({ slug: 'projects' }) }),
    ).rejects.toThrow('NOT_FOUND')

    expect(find).not.toHaveBeenCalled()
  })
})

describe('public metadata', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('uses Site Settings defaults and resolves social images against the site URL', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://portfolio.example')
    const { createPageMetadata, createSiteMetadata } = await import('@/lib/metadata')
    const metadata = createPageMetadata(
      {
        slug: 'about',
        title: 'About',
        seo: {
          title: 'About the photographer',
          description: 'A short biography.',
          socialImage: {
            id: 9,
            alt: 'Portrait',
            focalPoint: { x: 0.5, y: 0.5 },
            url: '/api/media/file/portrait.jpg',
            width: 1200,
            height: 800,
            updatedAt: '2026-08-23T00:00:00.000Z',
            createdAt: '2026-08-23T00:00:00.000Z',
          },
        },
      },
      {
        siteName: 'Portfolio',
        seo: {
          title: 'Portfolio defaults',
          description: 'Default description.',
          socialImage: null,
        },
        logo: null,
      },
    )

    expect(metadata.metadataBase).toEqual(new URL('https://portfolio.example'))
    expect(metadata.title).toBe('About the photographer')
    expect(metadata.description).toBe('A short biography.')
    expect(metadata.openGraph).toEqual(
      expect.objectContaining({
        siteName: 'Portfolio',
        url: 'https://portfolio.example/about',
        images: [
          expect.objectContaining({
            url: 'https://portfolio.example/api/media/file/portrait.jpg',
          }),
        ],
      }),
    )
  })

  it('uses the Site Settings logo as the root sharing fallback', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://portfolio.example')
    const { createSiteMetadata } = await import('@/lib/metadata')
    const metadata = createSiteMetadata({
      siteName: 'Portfolio',
      seo: { description: 'The portfolio.', socialImage: null },
      logo: {
        id: 4,
        alt: 'Portfolio logo',
        focalPoint: { x: 0.5, y: 0.5 },
        url: '/api/media/file/logo.png',
        width: 800,
        height: 400,
        updatedAt: '2026-08-23T00:00:00.000Z',
        createdAt: '2026-08-23T00:00:00.000Z',
      },
    })

    expect(metadata.title).toEqual(
      expect.objectContaining({ default: 'Portfolio', template: '%s - Portfolio' }),
    )
    expect(metadata.openGraph).toEqual(
      expect.objectContaining({
        images: [
          expect.objectContaining({
            alt: 'Portfolio logo',
            url: 'https://portfolio.example/api/media/file/logo.png',
          }),
        ],
      }),
    )
  })
})
