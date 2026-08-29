import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { isTrustedLivePreviewMessage } from '@/components/live-preview-bridge'

const mocks = vi.hoisted(() => ({
  getPayloadClient: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
  projectPageRenderer: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
}))

vi.mock('@/lib/payload', () => ({
  getPayloadClient: mocks.getPayloadClient,
}))

vi.mock('@/components/project-page-renderer', () => ({
  ProjectPageRenderer: mocks.projectPageRenderer,
}))

vi.mock('@/lib/media', () => ({
  getMediaDimensions: vi.fn(() => ({ width: 3, height: 2 })),
  getMediaUrl: vi.fn(() => '/media/image.jpg'),
}))

vi.mock('@/lib/project-media', () => ({
  getProjectPrimaryMedia: vi.fn(() => null),
}))

vi.mock('@/lib/development-preview', () => ({
  amplifyForDevelopment: vi.fn((items: unknown[]) => items),
  developmentRenderId: vi.fn((...parts: unknown[]) => parts.join('-')),
}))

describe('project visual preview security', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders an empty shell without querying Payload for a visual preview request', async () => {
    mocks.projectPageRenderer.mockImplementation((props) => React.createElement('preview-shell', props))
    const { default: ProjectPage } = await import('@/app/(frontend)/projects/[slug]/page')

    const result = await ProjectPage({
      params: Promise.resolve({ slug: 'unpublished-project' }),
      searchParams: Promise.resolve({ visualPreview: '1' }),
    })

    expect(mocks.getPayloadClient).not.toHaveBeenCalled()
    expect(mocks.notFound).not.toHaveBeenCalled()
    expect((result as React.ReactElement).props).toEqual(
      expect.objectContaining({
        editorMode: true,
        initialItems: [],
        previewMode: true,
        project: null,
      }),
    )
  })

  it('keeps the published query for ordinary project requests', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    mocks.getPayloadClient.mockResolvedValue({ find })
    const { default: ProjectPage } = await import('@/app/(frontend)/projects/[slug]/page')

    await expect(
      ProjectPage({
        params: Promise.resolve({ slug: 'published-project' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow()

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'projects',
        where: {
          slug: { equals: 'published-project' },
          status: { equals: 'published' },
        },
      }),
    )
  })

  it('accepts preview messages only from the same-origin embedding admin window', () => {
    const originalParent = window.parent
    const adminWindow = {} as Window
    Object.defineProperty(window, 'parent', { configurable: true, value: adminWindow })

    try {
      expect(
        isTrustedLivePreviewMessage(
          new MessageEvent('message', {
            data: { type: 'payload-live-preview', data: { title: 'Draft' } },
            origin: window.location.origin,
            source: adminWindow,
          }),
        ),
      ).toBe(true)
      expect(
        isTrustedLivePreviewMessage(
          new MessageEvent('message', {
            data: { type: 'payload-live-preview', data: { title: 'Draft' } },
            origin: window.location.origin,
            source: {} as Window,
          }),
        ),
      ).toBe(false)
      expect(
        isTrustedLivePreviewMessage(
          new MessageEvent('message', {
            data: { type: 'payload-live-preview', data: { title: 'Draft' } },
            origin: 'https://evil.example',
            source: adminWindow,
          }),
        ),
      ).toBe(false)
    } finally {
      Object.defineProperty(window, 'parent', { configurable: true, value: originalParent })
    }
  })
})
