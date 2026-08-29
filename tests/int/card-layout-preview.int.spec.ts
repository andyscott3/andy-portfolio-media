import React, { useEffect } from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  LivePreviewBridgeProvider,
  useLivePreviewBridge,
} from '@/components/live-preview-bridge'
import { resolveLiveCardProjects } from '@/components/card-layout-preview'

describe('card layout live preview', () => {
  let root: Root | null = null
  let host: HTMLDivElement | null = null
  const originalParent = window.parent

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    host?.remove()
    host = null
    Object.defineProperty(window, 'parent', { configurable: true, value: originalParent })
    vi.restoreAllMocks()
  })

  it('resolves unsaved placement order and media without falling back to public candidates', () => {
    const projects = resolveLiveCardProjects(
      [
        { id: 'a', title: 'A', slug: 'a', coverImageId: 'm1' },
        { id: 'b', title: 'B', slug: 'b', coverImageId: 'missing' },
      ],
      [
        { id: 'tmp-b', projectId: 'b', pairSlot: 'left', scale: 0.7 },
        { id: 'tmp-a', projectId: 'a', pairSlot: 'right', scale: 0.9 },
      ],
      { m1: { id: 'm1', url: '/m1.jpg', width: 1200, height: 800 } },
    )

    expect(projects).toHaveLength(1)
    expect(projects[0]).toMatchObject({ id: 'tmp-a', projectId: 'a', media: { url: '/m1.jpg' } })
  })

  it('announces readiness and hydrates only after the embedding editor sends a message', async () => {
    const adminWindow = { postMessage: vi.fn() } as unknown as Window
    Object.defineProperty(window, 'parent', { configurable: true, value: adminWindow })

    function Probe() {
      const bridge = useLivePreviewBridge()
      useEffect(() => {
        document.body.dataset.previewActive = String(bridge.active)
      }, [bridge.active])
      return React.createElement('div', { 'data-preview-active': String(bridge.active) })
    }

    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(
        React.createElement(
          LivePreviewBridgeProvider,
          null,
          React.createElement(Probe),
        ),
      )
    })

    expect(adminWindow.postMessage).toHaveBeenCalledWith(
      { type: 'payload-live-preview', ready: true },
      window.location.origin,
    )
    expect(host.querySelector('[data-preview-active="false"]')).not.toBeNull()

    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'payload-live-preview',
          data: {
            layout: [{ id: 'tmp-1', project: '1', pairSlot: null, scale: 1 }],
            candidates: [{ id: '1', title: 'Unsaved', slug: 'unsaved', coverImageId: 'm1' }],
          },
        },
        origin: window.location.origin,
        source: adminWindow,
      }))
    })

    expect(host.querySelector('[data-preview-active="true"]')).not.toBeNull()
  })
})
