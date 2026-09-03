'use client'

import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties, PointerEvent } from 'react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { readMotionDuration } from '@/lib/motion'
import { useScrubPreloader, type ScrubInteraction } from '@/lib/scrub-preloader'
import { getStoredLayoutMode, layoutModeLabel, storeLayoutMode } from '@/lib/layout-mode'
import type { LayoutMode } from '@/lib/layout-mode'
import {
  calculateAnchoredScroll,
  isNearViewport,
  selectViewportAnchor,
  shouldAnchorLayoutTransition,
} from '@/lib/layout-transition'
import { computeCropStyle } from '@/components/admin/visual-editor/focal-point'
import type { IndexFocal } from '@/lib/index-focal'
import SequenceGrid from '@/components/sequence-grid'
import type { PairSlot } from '@/lib/visual-sequence'
import {
  resolveLiveCardProjects,
  useLiveCardLayoutPreview,
} from '@/components/card-layout-preview'
import { useVisualEditorGestures, type GestureIntent } from '@/components/visual-editor-gestures'

export type ProjectIndexCard = {
  id: number | string
  placementId?: string
  projectId?: string
  pairSlot?: PairSlot | null
  scale?: number | null
  renderId?: string
  slug: string
  title: string
  coverUrl?: string
  coverAlt: string
  /** Cover crop emphasis — honors the Media document's focal point. */
  focalPoint: IndexFocal
  doNotCrop: boolean
  /** Scrub frames: each image carries its own focal point + dimensions. */
  scrubFrames: Array<{
    url: string
    focalPoint: IndexFocal
    doNotCrop: boolean
    width: number
    height: number
  }>
  width: number
  height: number
}

const LAYOUT_MODES: LayoutMode[] = ['drift', 'columns', 'order']

function ModeIcon({ mode }: { mode: LayoutMode }) {
  if (mode === 'columns') {
    return (
      <svg aria-hidden="true" className="layout-icon" viewBox="0 0 24 24">
        <rect height="4.5" rx="0.8" width="6" x="2" y="2" />
        <rect height="4.5" rx="0.8" width="6" x="16" y="2" />
        <rect height="4.5" rx="0.8" width="6" x="2" y="9.75" />
        <rect height="4.5" rx="0.8" width="6" x="16" y="9.75" />
        <rect height="4.5" rx="0.8" width="6" x="2" y="17.5" />
        <rect height="4.5" rx="0.8" width="6" x="16" y="17.5" />
      </svg>
    )
  }

  if (mode === 'order') {
    return (
      <svg aria-hidden="true" className="layout-icon" viewBox="0 0 24 24">
        <rect height="5" rx="0.8" width="5" x="2" y="2.5" />
        <rect height="5" rx="0.8" width="5" x="9.5" y="2.5" />
        <rect height="5" rx="0.8" width="5" x="17" y="2.5" />
        <rect height="5" rx="0.8" width="5" x="2" y="16.5" />
        <rect height="5" rx="0.8" width="5" x="9.5" y="16.5" />
        <rect height="5" rx="0.8" width="5" x="17" y="16.5" />
      </svg>
    )
  }

  return (
    <svg aria-hidden="true" className="layout-icon" viewBox="0 0 24 24">
      <rect height="12" rx="1" width="9" x="2" y="6" />
      <rect height="12" rx="1" width="9" x="13" y="6" />
    </svg>
  )
}

function ScrubCard({
  aboveFold,
  driftIndex,
  editorActive,
  mode,
  onAmbient,
  onPointerTitle,
  project,
  register,
  selected,
}: {
  aboveFold: boolean
  driftIndex: number
  editorActive: boolean
  mode: LayoutMode
  onAmbient: (url: string) => void
  onPointerTitle: (value: { title: string; x: number; y: number } | null) => void
  project: ProjectIndexCard
  register: (node: HTMLElement | null) => void
  selected: boolean
}) {
  const [frameIndex, setFrameIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [interaction, setInteraction] = useState<ScrubInteraction>(null)
  const [loadedUrls, setLoadedUrls] = useState<Set<string>>(() => new Set())
  const scrubResetRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const frames = project.scrubFrames
  const cardAspect = Math.max(1, project.width) / Math.max(1, project.height)
  const frameUrls = useMemo(() => frames.map((frame) => frame.url), [frames])
  const scrub = useScrubPreloader({
    interaction,
    targetRef: frameRef,
    urls: frameUrls,
  })

  const requestedFrameIndexes = useMemo(() => {
    if (!scrub.shouldLoad || frames.length === 0) return []
    if (scrub.loadAllFrames) return frames.map((_, index) => index)

    const index = Math.min(Math.max(frameIndex, 0), frames.length - 1)
    return [index]
  }, [frameIndex, frames, scrub.loadAllFrames, scrub.shouldLoad])

  // Keep only the cover in the initial DOM. A near card warms one frame; a
  // hover-capable interaction can mount the full sequence when the network
  // allows it. Every mounted frame is still lazy/low priority.
  const entries = [
    {
      url: project.coverUrl,
      focal: project.focalPoint,
      doNotCrop: project.doNotCrop,
      width: project.width,
      height: project.height,
      key: 'cover',
    },
    ...requestedFrameIndexes.map((index) => {
      const frame = frames[index]
      return {
        url: frame.url,
        focal: frame.focalPoint,
        doNotCrop: frame.doNotCrop,
        width: frame.width,
        height: frame.height,
        key: `frame-${index}`,
      }
    }),
  ].filter((entry): entry is typeof entry & { url: string } => Boolean(entry.url))

  const deduped: typeof entries = []
  const seen = new Set<string>()
  for (const entry of entries) {
    if (seen.has(entry.url)) continue
    seen.add(entry.url)
    deduped.push(entry)
  }

  const activeUrl = hovered ? (frames[frameIndex]?.url ?? project.coverUrl) : project.coverUrl
  const activeIndex = Math.max(0, deduped.findIndex((entry) => entry.url === activeUrl))
  const activeEntry = deduped[activeIndex]
  const activeFrameReady = Boolean(
    activeIndex > 0 && activeEntry && loadedUrls.has(activeEntry.url),
  )

  useEffect(
    () => () => {
      if (scrubResetRef.current) clearTimeout(scrubResetRef.current)
    },
    [],
  )

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch' || frames.length === 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    const edge = x < 0.1 || x > 0.9 || y < 0.1 || y > 0.9
    const nextIndex = edge
      ? 0
      : Math.round(((x + y) / 2) * (frames.length - 1))
    setFrameIndex(nextIndex)
    if (mode !== 'drift') {
      onPointerTitle({ title: project.title, x: event.clientX, y: event.clientY })
    }
  }

  return (
    <article
      className={`projects-index__card${hovered ? ' is-hovered' : ''}`}
      data-render-id={project.renderId ?? String(project.id)}
      data-placement-id={editorActive ? String(project.placementId ?? project.id) : undefined}
      data-placement-selected={editorActive && selected ? 'true' : undefined}
      data-placement-slot={editorActive ? project.pairSlot ?? undefined : undefined}
      ref={register}
      style={{
        '--project-card-aspect': cardAspect,
        '--project-drift-width': [31, 38, 28, 35, 30][driftIndex % 5],
        '--project-drift-offset': [0, 54, -22, 34, -10][driftIndex % 5],
        '--project-drift-x': [0, 2.5, -2, 1.5, -1][driftIndex % 5],
      } as CSSProperties}
    >
      <Link href={`/projects/${project.slug}`}>
        <div
          aria-label={`${project.title} thumbnail`}
          className="projects-index__frame"
          ref={frameRef}
          onPointerEnter={(event) => {
            setInteraction(event.pointerType === 'touch' ? 'touch' : 'hover')
            if (event.pointerType === 'touch') return
            if (scrubResetRef.current) clearTimeout(scrubResetRef.current)
            setHovered(true)
            setFrameIndex(0)
            const coverUrl = project.coverUrl ?? event.currentTarget.querySelector('img')?.currentSrc
            if (coverUrl) onAmbient(coverUrl)
          }}
          onPointerLeave={(event) => {
            setInteraction(null)
            if (event.pointerType === 'touch') return
            setHovered(false)
            onPointerTitle(null)
            const reducedMotion = window.matchMedia(
              '(prefers-reduced-motion: reduce)',
            ).matches
            const resetDelay = reducedMotion
              ? 0
              : readMotionDuration('--motion-ui-duration', 180)
            scrubResetRef.current = setTimeout(() => setFrameIndex(0), resetDelay)
          }}
          onPointerDown={(event) => {
            if (event.pointerType === 'touch') {
              setInteraction('touch')
              setFrameIndex(0)
            }
          }}
          onPointerMove={(event) => {
            const coverUrl = project.coverUrl ?? event.currentTarget.querySelector('img')?.getAttribute('src')
            if (coverUrl) onAmbient(coverUrl)
            handleMove(event)
          }}
          role="img"
          style={{ aspectRatio: String(cardAspect) }}
        >
          {deduped.map((entry, index) => (
            <Image
              alt={project.coverAlt}
              data-fit={entry.doNotCrop ? 'contain' : 'cover'}
              height={entry.height ?? project.height}
              key={entry.key}
              fetchPriority={index === 0 ? (aboveFold ? 'high' : 'auto') : 'low'}
              loading={index === 0 && aboveFold ? 'eager' : 'lazy'}
              sizes={
                mode === 'columns'
                  ? '(max-width: 720px) 50vw, 25vw'
                  : mode === 'order'
                    ? '(max-width: 720px) 50vw, 220px'
                    : project.pairSlot
                      ? '(max-width: 720px) 100vw, 50vw'
                      : '100vw'
              }
              src={entry.url}
              style={{
                ...computeCropStyle(
                  entry.width ?? project.width,
                  entry.height ?? project.height,
                  entry.focal.x,
                  entry.focal.y,
                  entry.doNotCrop,
                  cardAspect,
                ),
                opacity: index === 0 || (index === activeIndex && activeFrameReady) ? 1 : 0,
              }}
              onLoad={
                index === 0
                  ? undefined
                  : (event) => {
                      const image = event.currentTarget
                      const markReady = () => {
                        setLoadedUrls((current) => {
                          if (current.has(entry.url)) return current
                          const next = new Set(current)
                          next.add(entry.url)
                          return next
                        })
                      }
                      if (typeof image.decode !== 'function') {
                        markReady()
                        return
                      }
                      void image.decode().then(markReady, (): void => undefined)
                    }
              }
              onError={
                index === 0
                  ? undefined
                  : () => {
                      setLoadedUrls((current) => {
                        if (!current.has(entry.url)) return current
                        const next = new Set(current)
                        next.delete(entry.url)
                        return next
                      })
                    }
              }
              width={entry.width ?? project.width}
            />
          ))}
        </div>
        <h2>{project.title}</h2>
      </Link>
    </article>
  )
}

export default function ProjectIndexGrid({
  projects,
  savedLayout = false,
  previewMode = false,
}: {
  projects: ProjectIndexCard[]
  /** Render the saved one-up/two-up sequence instead of the legacy grid. */
  savedLayout?: boolean
  /** Render only authenticated live-preview data when true. */
  previewMode?: boolean
}) {
  const live = useLiveCardLayoutPreview(previewMode)
  const editorActive = previewMode && live.active
  const liveProjects = useMemo(
    () => resolveLiveCardProjects(live.candidates, live.placements, live.mediaById).map((project) => {
      const numericId = Number(project.id)
      const cover = project.media
      return {
        id: Number.isFinite(numericId) ? numericId : project.id,
        placementId: project.id,
        projectId: project.projectId,
        pairSlot: project.pairSlot,
        scale: project.scale,
        renderId: `live-index-${project.id}`,
        slug: project.slug,
        title: project.title,
        coverUrl: cover?.url ?? project.coverUrl ?? undefined,
        coverAlt: project.coverAlt ?? cover?.alt ?? project.title,
        focalPoint: cover?.focalPoint ?? { x: 0.5, y: 0.5 },
        doNotCrop: cover?.doNotCrop === true,
        scrubFrames: [] as ProjectIndexCard['scrubFrames'],
        width: Math.max(1, cover?.width ?? project.coverWidth ?? 1200),
        height: Math.max(1, cover?.height ?? project.coverHeight ?? 800),
      } satisfies ProjectIndexCard
    }),
    [live.candidates, live.mediaById, live.placements],
  )
  const displayProjects = useMemo(
    () => (previewMode ? (editorActive ? liveProjects : []) : projects),
    [editorActive, liveProjects, previewMode, projects],
  )
  const [mode, setMode] = useState<LayoutMode>('drift')
  useEffect(() => {
    if (!editorActive) return
    document.body.classList.add('vb-editing')
    return () => document.body.classList.remove('vb-editing')
  }, [editorActive])
  const [ambientLayers, setAmbientLayers] = useState<[string | null, string | null]>([null, null])
  const [activeAmbient, setActiveAmbient] = useState(0)
  const [pointerTitle, setPointerTitle] = useState<{ title: string; x: number; y: number } | null>(null)
  const pointerTitleRef = useRef<HTMLDivElement>(null)
  const ambientBusyRef = useRef(false)
  const ambientIndexRef = useRef(0)
  const ambientCurrentUrlRef = useRef<string | null>(null)
  const ambientPendingRef = useRef<string | null>(null)
  const ambientTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cardsRef = useRef(new Map<string, HTMLElement>())
  const transitionRafRef = useRef<number | null>(null)
  const transitionCleanupRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const onIntent = (intent: GestureIntent) => live.postToParent({ type: 'visual-editor:intent', intent })
  const onSelect = (placementId: string) => live.reportSelect(placementId)
  useVisualEditorGestures(gridRef, editorActive, { onIntent, onSelect })
  useEffect(() => {
    if (editorActive) return
    const frame = requestAnimationFrame(() => {
      const stored = getStoredLayoutMode()
      if (stored) setMode(stored)
    })
    return () => cancelAnimationFrame(frame)
  }, [editorActive])

  useLayoutEffect(() => {
    const overlay = pointerTitleRef.current
    if (!overlay || !pointerTitle) return
    let x = pointerTitle.x
    let y = pointerTitle.y + 24
    const half = overlay.offsetWidth / 2
    x = Math.max(half, Math.min(window.innerWidth - half, x))
    if (y + overlay.offsetHeight > window.innerHeight) y = pointerTitle.y - overlay.offsetHeight - 24
    overlay.style.left = `${x}px`
    overlay.style.top = `${Math.max(0, y)}px`
  }, [pointerTitle])

  useEffect(() => () => {
    document.body.classList.remove('has-ambient-background')
    if (ambientTimerRef.current) clearTimeout(ambientTimerRef.current)
    if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current)
    if (transitionCleanupRef.current) clearTimeout(transitionCleanupRef.current)
    gridRef.current?.classList.remove('is-layout-transitioning')
  }, [])

  function showAmbient(url: string) {
    if (ambientCurrentUrlRef.current === url) return

    // Never interrupt an in-progress dissolve. Keep only the newest hover so
    // fast pointer movement cannot flash through every card in between.
    if (ambientBusyRef.current) {
      ambientPendingRef.current = url
      return
    }

    ambientBusyRef.current = true
    ambientCurrentUrlRef.current = url
    const incoming = ambientIndexRef.current % 2
    setAmbientLayers((current) => {
      const next: [string | null, string | null] = [...current]
      next[incoming] = url
      return next
    })
    setActiveAmbient(incoming)
    document.body.classList.add('has-ambient-background')

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reducedMotion
      ? 0
      : readMotionDuration('--motion-ambient-dissolve-duration', 6000)
    ambientTimerRef.current = setTimeout(() => {
      ambientTimerRef.current = null
      ambientIndexRef.current = (ambientIndexRef.current + 1) % 2
      ambientBusyRef.current = false
      const pending = ambientPendingRef.current
      ambientPendingRef.current = null
      if (pending) showAmbient(pending)
    }, duration > 0 ? duration + 100 : 0)
  }

  function changeMode(nextMode: LayoutMode) {
    if (nextMode === mode) return
    storeLayoutMode(nextMode)
    setPointerTitle(null)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reducedMotion ? 0 : readMotionDuration('--motion-layout-duration', 900)
    if (reducedMotion) {
      setMode(nextMode)
      return
    }

    if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current)
    if (transitionCleanupRef.current) {
      clearTimeout(transitionCleanupRef.current)
      transitionCleanupRef.current = null
    }
    const first = new Map<string, DOMRect>()
    for (const project of displayProjects) {
      const key = project.renderId ?? String(project.id)
      const card = cardsRef.current.get(key)
      const frame = card?.querySelector<HTMLElement>('.projects-index__frame')
      if (frame) first.set(key, frame.getBoundingClientRect())
    }
    const anchor = shouldAnchorLayoutTransition(window.scrollY, window.innerHeight)
      ? selectViewportAnchor(
          Array.from(first.entries()),
          ([, rect]) => rect,
          window.innerHeight,
        )
      : null
    const anchorViewportTop = anchor?.[1].top ?? null

    flushSync(() => setMode(nextMode))
    const grid = gridRef.current
    grid?.classList.add('is-layout-transitioning')

    // Measure the destination layout without a previous or interrupted FLIP
    // transform contaminating the Last rectangle.
    for (const card of cardsRef.current.values()) {
      card.style.transition = 'none'
      card.style.transform = 'none'
      card.style.transformOrigin = '0 0'
      card.style.willChange = ''
    }
    void gridRef.current?.offsetWidth

    if (anchor && anchorViewportTop !== null) {
      const anchorCard = cardsRef.current.get(anchor[0])
      const anchorFrame = anchorCard?.querySelector<HTMLElement>('.projects-index__frame')
      if (anchorFrame) {
        const anchorRect = anchorFrame.getBoundingClientRect()
        const nextScrollY = calculateAnchoredScroll({
          anchorViewportTop,
          scrollHeight: document.documentElement.scrollHeight,
          targetDocumentTop: anchorRect.top + window.scrollY,
          viewportHeight: window.innerHeight,
        })
        window.scrollTo({ behavior: 'auto', left: window.scrollX, top: nextScrollY })
        void document.documentElement.offsetWidth
      }
    }

    const animatedCards: HTMLElement[] = []
    for (const project of displayProjects) {
      const key = project.renderId ?? String(project.id)
      const card = cardsRef.current.get(key)
      const frame = card?.querySelector<HTMLElement>('.projects-index__frame')
      const before = first.get(key)
      if (!card || !frame || !before) continue
      const after = frame.getBoundingClientRect()
      if (!after.width || !after.height) continue
      if (
        !isNearViewport(before, window.innerHeight) &&
        !isNearViewport(after, window.innerHeight)
      ) continue
      const dx = before.left - after.left
      const dy = before.top - after.top
      const scale = Math.min(before.width / after.width, before.height / after.height)
      card.style.transition = 'none'
      card.style.transformOrigin = `${after.left - card.getBoundingClientRect().left}px ${after.top - card.getBoundingClientRect().top}px`
      card.style.willChange = 'transform'
      card.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`
      animatedCards.push(card)
    }

    void gridRef.current?.offsetWidth
    transitionRafRef.current = requestAnimationFrame(() => {
      transitionRafRef.current = requestAnimationFrame(() => {
        transitionRafRef.current = null
        for (const card of animatedCards) {
          card.style.transition = `transform ${duration}ms cubic-bezier(0.25, 0.1, 0.25, 1)`
          card.style.transform = 'translate3d(0, 0, 0) scale(1)'
        }
        transitionCleanupRef.current = setTimeout(() => {
          transitionCleanupRef.current = null
          for (const card of animatedCards) card.style.willChange = ''
          grid?.classList.remove('is-layout-transitioning')
        }, duration > 0 ? duration + 100 : 0)
      })
    })
  }
  const renderItem = (project: ProjectIndexCard, index: number) => (
    <ScrubCard
      aboveFold={index === 0}
      driftIndex={index}
      editorActive={editorActive}
      key={project.renderId ?? project.id}
      mode={mode}
      onAmbient={showAmbient}
      onPointerTitle={setPointerTitle}
      project={project}
      register={(node) => {
        const key = project.renderId ?? String(project.id)
        if (node) cardsRef.current.set(key, node)
        else cardsRef.current.delete(key)
      }}
      selected={live.selectedId === String(project.placementId ?? project.id)}
    />
  )

  if (previewMode && live.waiting) {
    return <div aria-live="polite" className="project-preview-loading" role="status">Loading live preview…</div>
  }

  const ambientUi = !editorActive ? (
    <div aria-hidden="true" className="ambient-backgrounds">
      {ambientLayers.map((url, index) => (
        <div className={`ambient-background${activeAmbient === index && url ? ' is-visible' : ''}`} key={index}>
          {url ? <Image alt="" fill loading="lazy" sizes="100vw" src={url} /> : null}
        </div>
      ))}
    </div>
  ) : null
  const pointerTitleUi = !editorActive ? (
    <div aria-hidden="true" className={`pointer-title${pointerTitle ? ' is-visible' : ''}`} ref={pointerTitleRef}>
      {pointerTitle?.title}
    </div>
  ) : null

  if (editorActive || savedLayout) {
    if (mode !== 'drift') {
      return (
        <>
          {ambientUi}
          <div className={`projects-index__grid projects-index__grid--${mode}`} ref={gridRef}>{displayProjects.map(renderItem)}</div>
          {pointerTitleUi}
          {!editorActive ? <LayoutControl mode={mode} onChange={changeMode} /> : null}
        </>
      )
    }
    return (
      <>
        {ambientUi}
        <SequenceGrid className="projects-index__grid projects-index__grid--drift projects-index__grid--sequence" containerRef={gridRef} items={displayProjects} renderItem={renderItem} />
        {pointerTitleUi}
        {!editorActive ? <LayoutControl mode={mode} onChange={changeMode} /> : null}
      </>
    )
  }

  return (
    <>
      {ambientUi}
      <div className={`projects-index__grid projects-index__grid--${mode}`} ref={gridRef}>{displayProjects.map(renderItem)}</div>
      {pointerTitleUi}
      {!previewMode ? <LayoutControl mode={mode} onChange={changeMode} /> : null}
    </>
  )
}

function LayoutControl({ mode, onChange }: { mode: LayoutMode; onChange: (mode: LayoutMode) => void }) {
  return <div className="layout-control"><div aria-label="Project layout" className="layout-toggle-group" role="group">
    {LAYOUT_MODES.map((layoutMode) => <button aria-label={`${layoutModeLabel(layoutMode)} layout`} aria-pressed={mode === layoutMode} className={`layout-mode${mode === layoutMode ? ' is-active' : ''}`} data-layout-mode={layoutMode} key={layoutMode} onClick={() => onChange(layoutMode)} title={layoutModeLabel(layoutMode)} type="button"><ModeIcon mode={layoutMode} /></button>)}
  </div></div>
}
