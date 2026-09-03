'use client'

import Image from 'next/image'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import ProjectGallery, { type ProjectGalleryItem } from '@/components/project-gallery'
import {
  LivePreviewBridgeProvider,
  useLivePreviewBridge,
  type MediaLite,
  type RawGalleryEntry,
} from '@/components/live-preview-bridge'
import { useVisualEditorGestures, type GestureIntent } from '@/components/visual-editor-gestures'

export type GalleryPageConfig = {
  columns?: number
  gap?: number
  maxWidth?: number
  orderItemHeight?: number
}

type PageProject = {
  id: number | string
  title: string
  slug: string
}

export type ProjectVideo = {
  id?: number | string | null
  provider?: 'youtube' | 'vimeo' | string | null
  embedUrl?: string | null
  videoId?: string | null
  title?: string | null
  aspectRatio?: string | null
  captionOrCredit?: string | null
}

/** Only the two embed URL shapes supported by the migration schema. */
export function getSafeVideoEmbedURL(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null

  try {
    const url = new URL(value.trim())
    const host = url.hostname.toLowerCase()
    const isYouTube =
      (host === 'youtube.com' || host === 'www.youtube.com') &&
      /^\/embed\/[A-Za-z0-9_-]+$/.test(url.pathname)
    const isVimeo = host === 'player.vimeo.com' && /^\/video\/\d+$/.test(url.pathname)
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      (!isYouTube && !isVimeo) ||
      url.hash
    ) return null
    return url.toString()
  } catch {
    return null
  }
}

/**
 * The single renderer for project pages.
 *
 * Public site:  <ProjectPageRenderer editorMode={false} … />  — normal visitor
 * behaviour (zoom, lightbox, moodboard, layout switcher).
 *
 * Visual editor / live preview: <ProjectPageRenderer editorMode /> — identical
 * components and styling, but every visitor interaction is disabled and each
 * placement becomes a selectable, draggable, resizable editing target that
 * reports intents to the admin workspace.
 */
export function ProjectPageRenderer({
  editorMode = false,
  galleryConfig,
  initialItems,
  initialVideos = [],
  previewMode = false,
  project,
}: {
  editorMode?: boolean
  galleryConfig?: GalleryPageConfig
  initialItems: ProjectGalleryItem[]
  initialVideos?: ProjectVideo[]
  previewMode?: boolean
  project: PageProject | null
}) {
  return (
    <LivePreviewBridgeProvider>
      <RendererBody
        editorMode={editorMode}
        galleryConfig={galleryConfig}
        initialItems={initialItems}
        initialVideos={initialVideos}
        previewMode={previewMode}
        project={project}
      />
    </LivePreviewBridgeProvider>
  )
}

function RendererBody({
  editorMode,
  galleryConfig,
  initialItems,
  initialVideos,
  previewMode,
  project,
}: {
  editorMode: boolean
  galleryConfig?: GalleryPageConfig
  initialItems: ProjectGalleryItem[]
  initialVideos: ProjectVideo[]
  previewMode: boolean
  project: PageProject | null
}) {
  const bridge = useLivePreviewBridge()
  const shellRef = useRef<HTMLDivElement>(null)
  const [hydratedMedia, setHydratedMedia] = useState<Map<string, MediaLite>>(new Map())

  const active = editorMode || bridge.active
  // A preview request starts as an intentionally empty shell. Keep server
  // props out of the render until the authenticated parent has supplied a
  // live document, even if a future caller accidentally passes fallback data
  // alongside `previewMode`.
  const previewProject = previewMode ? null : project

  // Raw placements only exist while the admin is streaming; otherwise the
  // server-rendered sequence stands.
  const rawGallery: RawGalleryEntry[] | null =
    bridge.active && Array.isArray(bridge.doc?.gallery)
      ? (bridge.doc.gallery as RawGalleryEntry[])
      : null

  const projectId =
    bridge.doc && bridge.doc.id != null
      ? String(bridge.doc.id)
      : previewProject
        ? String(previewProject.id)
        : ''

  const resolveMedia = useCallback(
    (id: unknown): MediaLite | undefined => {
      if (id == null) return undefined
      const key = String(id)
      if (bridge.mediaById?.[key]) return bridge.mediaById[key]
      return hydratedMedia.get(key)
    },
    [bridge.mediaById, hydratedMedia],
  )

  // Standalone Live Preview (no editor workspace supplying a media table):
  // hydrate referenced media via REST so composition still works.
  useEffect(() => {
    if (!bridge.active || bridge.mediaById || !projectId || !rawGallery) return

    const missing = rawGallery
      .map((entry) => entry.image)
      .some((value) => value != null && !resolveMedia(value))
    if (!missing) return

    const controller = new AbortController()
    const next = new Map<string, MediaLite>()
    const timer = setTimeout(() => {
      fetch(`/api/projects/${projectId}?depth=1`, {
        credentials: 'same-origin',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
        .then((response) => (response.ok ? response.json() : null))
        .then(
          (
            document_: {
              coverImage?: MediaLite
              gallery?: Array<{ image?: MediaLite }>
            } | null,
          ) => {
            let added = false
            const record = (media?: MediaLite | null) => {
              if (media && typeof media === 'object' && media.id != null) {
                next.set(String(media.id), media)
                added = true
              }
            }
            record(document_?.coverImage ?? undefined)
            for (const entry of document_?.gallery ?? []) record(entry.image)
            if (added) setHydratedMedia((current) => new Map([...current, ...next]))
          },
        )
        .catch(() => {})
    }, 180)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [bridge.active, bridge.mediaById, projectId, rawGallery, resolveMedia])

  const items: ProjectGalleryItem[] = useMemo(() => {
    if (previewMode && !bridge.active) return []
    if (!bridge.active || rawGallery === null) return initialItems

    const composed: ProjectGalleryItem[] = []
    rawGallery.forEach((entry, index) => {
      const media = resolveMedia(entry.image)
      if (!media?.url) return
      composed.push({
        id: entry.id ?? `tmp-${index}`,
        mediaId: String(media.id ?? entry.image),
        url: media.url,
        alt: entry.altOverride?.trim() || media.alt || 'Untitled image',
        filename: media.filename ?? `image-${index + 1}`,
        projectTitle: previewProject?.title ?? '',
        projectSlug: previewProject?.slug ?? '',
        caption: entry.captionOverride?.trim() || media.caption,
        width: Number(media.width ?? 3),
        height: Number(media.height ?? 2),
        pairSlot: entry.pairSlot ?? null,
        scale: entry.scale ?? 1,
      })
    })
    return composed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge.active, bridge.doc, bridge.mediaById, initialItems, previewMode, previewProject, rawGallery, resolveMedia, hydratedMedia])

  const videos = useMemo(() => {
    const source =
      bridge.active && Array.isArray(bridge.doc?.videos)
        ? bridge.doc.videos
        : initialVideos

    return source.flatMap((entry, index) => {
      if (!entry || typeof entry !== 'object') return []
      const record = entry as ProjectVideo
      const embedUrl = getSafeVideoEmbedURL(record.embedUrl)
      if (!embedUrl) return []

      const aspectRatio =
        typeof record.aspectRatio === 'string' &&
        /^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(record.aspectRatio.trim())
          ? record.aspectRatio.trim().replace(':', ' / ')
          : '16 / 9'
      return [{
        ...record,
        embedUrl,
        aspectRatio,
        key: record.id ?? `${embedUrl}-${index}`,
      }]
    })
  }, [bridge.active, bridge.doc, initialVideos])

  // ---- editor interactions ---------------------------------------------------

  const postToParent = useCallback((message: Record<string, unknown>) => {
    if (typeof window === 'undefined') return
    if (window.parent === window.self) return
    window.parent.postMessage(message, window.location.origin)
  }, [])

  const onIntent = useCallback(
    (intent: GestureIntent) => {
      postToParent({ type: 'visual-editor:intent', intent })
    },
    [postToParent],
  )

  const onSelect = useCallback(
    (placementId: string) => {
      bridge.reportSelect(placementId)
    },
    [bridge],
  )

  useVisualEditorGestures(shellRef, active, { onIntent, onSelect })

  // Placement chrome: corner resize handle + floating action bar.
  const renderPlacementChrome = useCallback(
    (item: ProjectGalleryItem) => {
      const selected = bridge.selectedId === String(item.id)

      const beginResize = (event: React.PointerEvent<HTMLDivElement>) => {
        event.preventDefault()
        event.stopPropagation()
        const figure = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-placement-id]')
        if (!figure) return

        const zone = figure.parentElement ?? figure
        const startX = event.clientX
        const startScale = item.scale ?? 1
        const zoneWidth = zone.getBoundingClientRect().width || 600
        let latest = startScale

        const onMove = (moveEvent: PointerEvent) => {
          latest = Math.min(1, Math.max(0.3, startScale + (moveEvent.clientX - startX) / zoneWidth))
          figure.style.setProperty('--seq-scale', String(latest))
        }
        const onUp = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          // Let the authoritative state round-trip through live preview.
          figure.style.removeProperty('--seq-scale')
          postToParent({ type: 'visual-editor:scale', id: item.id, scale: latest })
        }

        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }

      const act = (op: 'togglePair' | 'duplicate' | 'delete') => {
        postToParent({ type: 'visual-editor:action', op, id: item.id })
      }

      const stop = (handler: () => void) => (clickEvent: React.MouseEvent) => {
        clickEvent.stopPropagation()
        clickEvent.preventDefault()
        handler()
      }

      return (
        <>
          <div className="vedp-bar" contentEditable={false} spellCheck={false}>
            <button onClick={stop(() => act('togglePair'))} title={item.pairSlot ? 'Break into single row' : 'Create two-up row'} type="button">
              {item.pairSlot ? 'Unpair' : 'Pair'}
            </button>
            <button onClick={stop(() => act('duplicate'))} title="Duplicate" type="button">⧉</button>
            <button className="vedp-danger" onClick={stop(() => act('delete'))} title="Remove from sequence" type="button">
              ✕
            </button>
          </div>
          {selected ? (
            <div
              className="vedp-resize"
              onPointerDown={beginResize}
              role="presentation"
              title="Drag to resize"
            />
          ) : null}
        </>
      )
    },
    [bridge.selectedId, postToParent],
  )

  const renderSeparator = useCallback(
    (afterRowIndex: number) => (
      <div className="vedp-separator" key={`sep-${afterRowIndex}`}>
        <button
          aria-label="Insert images here"
          className="vedp-insert"
          onClick={(event) => {
            event.stopPropagation()
            postToParent({ type: 'visual-editor:pickerAt', index: afterRowIndex })
          }}
          title="Add images at this position"
          type="button"
        >
          +
        </button>
      </div>
    ),
    [postToParent],
  )

  // Keep selection attribute in sync (CSS draws the outline).
  useEffect(() => {
    if (!shellRef.current) return
    for (const element of shellRef.current.querySelectorAll<HTMLElement>('[data-placement-id]')) {
      const selected = active && bridge.selectedId === element.dataset.placementId
      if (selected) element.dataset.placementSelected = 'true'
      else delete element.dataset.placementSelected
    }
  }, [active, bridge.selectedId, items])

  const backgroundUrl = items[0]?.url ?? null
  const waitingForPreview = previewMode && (!bridge.active || items.length === 0)

  return (
    <article
      className={`project-page${editorMode ? ' project-page--editor' : ''}`}
      data-editor-active={active || undefined}
    >
      {backgroundUrl && !editorMode ? (
        <div aria-hidden="true" className="project-page__background">
          <Image
            alt=""
            fetchPriority="high"
            fill
            loading="eager"
            sizes="(max-width: 720px) 480px, 768px"
            src={backgroundUrl}
          />
        </div>
      ) : null}
      <h1 className="visually-hidden">{previewProject?.title ?? ''}</h1>
      <div ref={shellRef}>
        {waitingForPreview ? (
          <p className="project-preview-loading" role="status">
            Loading live preview…
          </p>
        ) : (
          <>
            {videos.length ? (
              <section
                aria-label="Project videos"
                className="project-page__videos"
                style={{ display: 'grid', gap: 'clamp(1.5rem, 4vw, 4rem)', margin: '0 auto 4rem', maxWidth: '100%' }}
              >
                {videos.map((video) => (
                  <figure key={video.key} style={{ margin: 0 }}>
                    <div style={{ aspectRatio: video.aspectRatio, width: '100%' }}>
                      <iframe
                        allow="autoplay; fullscreen; picture-in-picture"
                        allowFullScreen
                        loading="lazy"
                        referrerPolicy="strict-origin-when-cross-origin"
                        src={video.embedUrl}
                        style={{ border: 0, display: 'block', height: '100%', width: '100%' }}
                        title={video.title?.trim() || 'Project video'}
                      />
                    </div>
                    {video.captionOrCredit?.trim() ? (
                      <figcaption style={{ marginTop: '0.65rem' }}>{video.captionOrCredit.trim()}</figcaption>
                    ) : null}
                  </figure>
                ))}
              </section>
            ) : null}
            <ProjectGallery
              columns={galleryConfig?.columns ?? 4}
              editorActive={active}
              editorSelectedId={bridge.selectedId}
              gap={galleryConfig?.gap ?? 48}
              initialMode="drift"
              items={items}
              maxWidth={galleryConfig?.maxWidth ?? 100}
              orderItemHeight={galleryConfig?.orderItemHeight ?? 220}
              renderPlacementChrome={active ? renderPlacementChrome : undefined}
              renderSeparator={renderSeparator}
            />
          </>
        )}
      </div>
    </article>
  )
}

// Re-export for existing imports.
export default ProjectPageRenderer
