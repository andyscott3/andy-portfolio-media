'use client'

import Image from 'next/image'
import Link from 'next/link'
import type * as React from 'react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import {
  getStoredLayoutMode,
  layoutModeLabel,
  storeLayoutMode,
} from '@/lib/layout-mode'
import type { LayoutMode } from '@/lib/layout-mode'
import { computeCropStyle } from '@/components/admin/visual-editor/focal-point'
import { readMotionDuration } from '@/lib/motion'
import { useScrubPreloader, type ScrubInteraction } from '@/lib/scrub-preloader'
import { useResponsiveColumnCount } from '@/components/responsive-layout-columns'
import { splitIntoBalancedColumns } from '@/lib/layout-columns'
import {
  calculateAnchoredScroll,
  isNearViewport,
  selectViewportAnchor,
  shouldAnchorLayoutTransition,
} from '@/lib/layout-transition'
import SequenceGrid from '@/components/sequence-grid'
import type { PairSlot } from '@/lib/visual-sequence'
import {
  resolveLiveCardProjects,
  useLiveCardLayoutPreview,
} from '@/components/card-layout-preview'
import { useVisualEditorGestures, type GestureIntent } from '@/components/visual-editor-gestures'

export type HomeProject = {
  id: number | string
  placementId?: string
  projectId?: string
  pairSlot?: PairSlot | null
  scale?: number | null
  renderId?: string
  slug: string
  title: string
  coverUrl?: string | null
  images: Array<{
    url: string
    focalPoint: { x: number; y: number }
    doNotCrop: boolean
    width: number
    height: number
  }>
  coverAlt: string
  focalPoint: { x: number; y: number }
  doNotCrop: boolean
  width: number
  height: number
  driftWidth: number
  driftOffset: number
  driftHorizontalOffset: number
}

const LAYOUT_MODES = ['drift', 'columns', 'order'] as const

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

function ProjectCard({
  editorActive,
  mode,
  onAmbient,
  onPointerTitle,
  aboveFold,
  project,
  register,
  selected,
}: {
  editorActive: boolean
  mode: LayoutMode
  onAmbient: (url: string) => void
  onPointerTitle: (value: { title: string; x: number; y: number } | null) => void
  aboveFold: boolean
  project: HomeProject
  register: (node: HTMLElement | null) => void
  selected: boolean
}) {
  const [frameIndex, setFrameIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const cardAspect = Math.max(1, project.width) / Math.max(1, project.height)
  const [interaction, setInteraction] = useState<ScrubInteraction>(null)
  const [loadedUrls, setLoadedUrls] = useState<Set<string>>(() => new Set())
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleStrokeRafRef = useRef<number | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const images = project.images
  const frameUrls = useMemo(() => images.map((image) => image.url), [images])
  const scrub = useScrubPreloader({
    interaction,
    targetRef: frameRef,
    urls: frameUrls,
  })

  const requestedFrameIndexes = useMemo(() => {
    if (!scrub.shouldLoad || images.length === 0) return []
    if (scrub.loadAllFrames) return images.map((_, index) => index)

    const index = Math.min(Math.max(frameIndex, 0), images.length - 1)
    return [index]
  }, [frameIndex, images, scrub.loadAllFrames, scrub.shouldLoad])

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
      const frame = images[index]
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

  const activeUrl = hovered ? (images[frameIndex]?.url ?? project.coverUrl) : project.coverUrl
  const activeIndex = Math.max(0, deduped.findIndex((entry) => entry.url === activeUrl))
  const activeEntry = deduped[activeIndex]
  const activeFrameReady = Boolean(
    activeIndex > 0 && activeEntry && loadedUrls.has(activeEntry.url),
  )

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current)
      if (titleStrokeRafRef.current) cancelAnimationFrame(titleStrokeRafRef.current)
    },
    [],
  )

  function animateTitleStroke(target: number) {
    const title = titleRef.current
    if (!title) return
    if (titleStrokeRafRef.current) cancelAnimationFrame(titleStrokeRafRef.current)
    const start = parseFloat(title.style.webkitTextStrokeWidth || '0') || 0
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    const duration = reducedMotion
      ? 0
      : readMotionDuration('--motion-hover-duration', 1000)
    let startTime: number | null = null

    function step(timestamp: number) {
      if (startTime === null) startTime = timestamp
      const progress = duration === 0
        ? 1
        : Math.min(1, (timestamp - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      title!.style.webkitTextStrokeWidth =
        `${start + (target - start) * eased}px`
      titleStrokeRafRef.current =
        progress < 1 ? requestAnimationFrame(step) : null
    }

    titleStrokeRafRef.current = requestAnimationFrame(step)
  }

  function move(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    const edge = x < 0.1 || x > 0.9 || y < 0.1 || y > 0.9
    if (images.length > 0) {
      const nextIndex = edge
        ? 0
        : Math.round(((x + y) / 2) * (images.length - 1))
      if (nextIndex !== frameIndex) setFrameIndex(nextIndex)
    }
    if (mode !== 'drift') {
      onPointerTitle({ title: project.title, x: event.clientX, y: event.clientY })
    }
  }

  return (
    <article
      className={`portfolio-card${hovered ? ' is-hovered' : ''}`}
      data-render-id={project.renderId ?? String(project.id)}
      data-placement-id={editorActive ? String(project.placementId ?? project.id) : undefined}
      data-placement-selected={editorActive && selected ? 'true' : undefined}
      data-placement-slot={editorActive ? project.pairSlot ?? undefined : undefined}
      ref={register}
      style={
        {
          '--card-aspect': cardAspect,
          '--drift-offset': `${project.driftOffset}px`,
          '--drift-width': project.driftWidth,
          '--drift-horizontal-offset': `${project.driftHorizontalOffset}%`,
        } as React.CSSProperties
      }
    >
      <Link className="portfolio-card__link" href={`/projects/${project.slug}`}>
        <div className="portfolio-card__frame-shell">
          <div
            className="portfolio-card__frame"
            ref={frameRef}
            onPointerEnter={(event) => {
              setInteraction(event.pointerType === 'touch' ? 'touch' : 'hover')
              if (event.pointerType === 'touch') return
              if (resetTimer.current) clearTimeout(resetTimer.current)
              setHovered(true)
              setFrameIndex(0)
              animateTitleStroke(0.9)
              if (project.coverUrl) onAmbient(project.coverUrl)
            }}
            onPointerLeave={(event) => {
              setInteraction(null)
              if (event.pointerType === 'touch') return
              setHovered(false)
              animateTitleStroke(0)
              onPointerTitle(null)
              const reducedMotion = window.matchMedia(
                '(prefers-reduced-motion: reduce)',
              ).matches
              const resetDelay = reducedMotion
                ? 0
                : readMotionDuration('--motion-ui-duration', 180)
              resetTimer.current = setTimeout(() => setFrameIndex(0), resetDelay)
            }}
            onPointerDown={(event) => {
              if (event.pointerType === 'touch') {
                setInteraction('touch')
                setFrameIndex(0)
              }
            }}
            onPointerMove={move}
          >
            {deduped.map((entry, index) => (
              <Image
                alt={project.coverAlt}
                height={entry.height ?? project.height}
                key={entry.key}
                fetchPriority={index === 0 ? (aboveFold ? 'high' : 'auto') : 'low'}
                loading={index === 0 && aboveFold ? 'eager' : 'lazy'}
                sizes={
                  mode === 'columns'
                    ? '(max-width: 720px) 48vw, 22vw'
                    : mode === 'order'
                      ? '(max-width: 720px) 30vw, 280px'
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
        </div>
        <h2 className="portfolio-card__title" ref={titleRef}>{project.title}</h2>
      </Link>
    </article>
  )
}

export default function HomeGallery({
  columns,
  projects,
  initialMode,
  maxWidth,
  orderItemHeight,
  savedLayout = false,
  previewMode = false,
}: {
  columns: number
  projects: HomeProject[]
  initialMode: LayoutMode
  maxWidth: number
  orderItemHeight: number
  /** Render the saved one-up/two-up sequence while in Drift mode. */
  savedLayout?: boolean
  /** Render only authenticated live-preview data when true. */
  previewMode?: boolean
}) {
  const live = useLiveCardLayoutPreview(previewMode)
  const editorActive = previewMode && live.active
  const livePageSettings = editorActive ? live.pageSettings : null
  const effectiveColumns = livePageSettings?.columns ?? columns
  const effectiveMaxWidth = livePageSettings?.maxWidth ?? maxWidth
  const effectiveOrderItemHeight = livePageSettings?.orderItemHeight ?? orderItemHeight
  const liveProjects = useMemo<HomeProject[]>(
    () => resolveLiveCardProjects(live.candidates, live.placements, live.mediaById).map((project) => {
      const media = project.media
      const numericId = Number(project.id)
      return {
        id: Number.isFinite(numericId) ? numericId : project.id,
        placementId: project.id,
        projectId: project.projectId,
        pairSlot: project.pairSlot,
        scale: project.scale,
        renderId: `live-home-${project.id}`,
        slug: project.slug,
        title: project.title,
        coverUrl: media?.url ?? project.coverUrl ?? null,
        images: [] as HomeProject['images'],
        coverAlt: project.coverAlt ?? media?.alt ?? project.title,
        focalPoint: media?.focalPoint ?? { x: 0.5, y: 0.5 },
        doNotCrop: media?.doNotCrop === true,
        width: Math.max(1, media?.width ?? project.coverWidth ?? 1200),
        height: Math.max(1, media?.height ?? project.coverHeight ?? 800),
        driftWidth: 40,
        driftOffset: 0,
        driftHorizontalOffset: 0,
      }
    }),
    [live.candidates, live.mediaById, live.placements],
  )
  const displayProjects = useMemo(
    () => (previewMode ? (editorActive ? liveProjects : []) : projects),
    [editorActive, liveProjects, previewMode, projects],
  )
  const [mode, setMode] = useState<LayoutMode>(initialMode)
  useEffect(() => {
    if (!editorActive) return
    document.body.classList.add('vb-editing')
    return () => document.body.classList.remove('vb-editing')
  }, [editorActive])
  const [ambientLayers, setAmbientLayers] = useState<
    [string | null, string | null]
  >([null, null])
  const [activeAmbient, setActiveAmbient] = useState(0)
  const [pointerTitle, setPointerTitle] = useState<{
    title: string
    x: number
    y: number
  } | null>(null)
  const pointerTitleRef = useRef<HTMLDivElement>(null)
  const ambientBusyRef = useRef(false)
  const ambientCurrentUrlRef = useRef<string | null>(null)
  const ambientIndexRef = useRef(0)
  const ambientPendingRef = useRef<string | null>(null)
  const ambientTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cardsRef = useRef(new Map<string, HTMLElement>())
  const transitionRafRef = useRef<number | null>(null)
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const transitionCleanupRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const gridRef = useRef<HTMLElement>(null)
  const responsiveColumnCount = useResponsiveColumnCount(effectiveColumns)
  const activeColumnCount = Math.max(
    1,
    Math.min(responsiveColumnCount, displayProjects.length || 1),
  )

  const { postToParent, reportSelect } = live
  const onIntent = useCallback(
    (intent: GestureIntent) => postToParent({ type: 'visual-editor:intent', intent }),
    [postToParent],
  )
  const onSelect = useCallback(
    (placementId: string) => reportSelect(placementId),
    [reportSelect],
  )
  useVisualEditorGestures(gridRef, editorActive, { onIntent, onSelect })

  useEffect(() => {
    if (editorActive) return
    const frame = requestAnimationFrame(() => {
      const storedMode = getStoredLayoutMode()
      if (storedMode) setMode(storedMode)
    })
    return () => cancelAnimationFrame(frame)
  }, [editorActive])

  useEffect(() => {
    if (!livePageSettings) return
    const frame = requestAnimationFrame(() => {
      setMode(livePageSettings.defaultLayoutMode)
    })
    return () => cancelAnimationFrame(frame)
  }, [livePageSettings])

  useLayoutEffect(() => {
    const overlay = pointerTitleRef.current
    if (!overlay || !pointerTitle) return

    let x = pointerTitle.x
    let y = pointerTitle.y + 24
    const half = overlay.offsetWidth / 2
    if (x + half > window.innerWidth) x = window.innerWidth - half
    if (x - half < 0) x = half
    if (y + overlay.offsetHeight > window.innerHeight) {
      y = pointerTitle.y - overlay.offsetHeight - 24
    }
    if (y < 0) y = 0
    overlay.style.left = `${x}px`
    overlay.style.top = `${y}px`
  }, [pointerTitle])

  function showAmbient(url: string) {
    if (ambientCurrentUrlRef.current === url) return

    if (ambientBusyRef.current) {
      ambientPendingRef.current = url
      return
    }

    ambientBusyRef.current = true
    ambientCurrentUrlRef.current = url
    const incoming = ambientIndexRef.current % 2
    setAmbientLayers((current) => {
      const updated: [string | null, string | null] = [...current]
      updated[incoming] = url
      return updated
    })
    setActiveAmbient(incoming)
    document.body.classList.add('has-ambient-background')

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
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

  useEffect(
    () => () => {
      document.body.classList.remove('has-ambient-background')
      if (ambientTimerRef.current) clearTimeout(ambientTimerRef.current)
      if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current)
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
      if (transitionCleanupRef.current) clearTimeout(transitionCleanupRef.current)
      gridRef.current?.classList.remove('is-layout-transitioning')
    },
    [],
  )

  function changeMode(nextMode: LayoutMode) {
    if (nextMode === mode) return
    storeLayoutMode(nextMode)
    setPointerTitle(null)

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    const layoutDuration = reducedMotion
      ? 0
      : readMotionDuration('--motion-layout-duration', 900)
    if (reducedMotion) {
      setMode(nextMode)
      return
    }

    if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current)
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current)
      transitionTimerRef.current = null
    }
    if (transitionCleanupRef.current) {
      clearTimeout(transitionCleanupRef.current)
      transitionCleanupRef.current = null
    }

    const items = displayProjects.flatMap((project) => {
      const renderId = project.renderId ?? String(project.id)
      // Refs normally exist by the time the control is usable, but Chrome can
      // accept a click during hydration before the callback ref has registered.
      // Fall back to the stable DOM identity so that early mode changes still
      // receive the same FLIP animation.
      const card =
        cardsRef.current.get(renderId) ??
        document.querySelector<HTMLElement>(
          `[data-render-id="${CSS.escape(renderId)}"]`,
        )
      if (!card) return []
      const frame = card.querySelector<HTMLElement>('.portfolio-card__frame')
      const cardRect = card.getBoundingClientRect()
      const frameRect = frame?.getBoundingClientRect()
      return [
        {
          key: renderId,
          card,
          first: {
            left: cardRect.left,
            top: cardRect.top,
            width: cardRect.width,
            height: cardRect.height,
            frame: frameRect
              ? {
                  left: frameRect.left,
                  top: frameRect.top,
                  width: frameRect.width,
                  height: frameRect.height,
                }
              : null,
          },
        },
      ]
    })
    const anchorEntry = shouldAnchorLayoutTransition(window.scrollY, window.innerHeight)
      ? selectViewportAnchor(
          items,
          (item) => item.first.frame ?? item.first,
          window.innerHeight,
        )
      : null
    const anchorViewportTop = anchorEntry
      ? (anchorEntry.first.frame ?? anchorEntry.first).top
      : null

    // Freeze the current compositor matrix before React changes the layout.
    // Disabling transition without first reading the computed matrix would
    // snap an interrupted card to its inline target transform.
    for (const { card } of items) {
      const currentTransform = window.getComputedStyle(card).transform
      card.style.transition = 'none'
      card.style.transform = currentTransform === 'none' ? 'none' : currentTransform
    }

    flushSync(() => setMode(nextMode))
    const grid = gridRef.current
    grid?.classList.add('is-layout-transitioning')

    // The Columns lane wrappers can replace the card's parent. Rebind each
    // captured entry by its stable render ID before measuring its Last frame.
    for (const item of items) {
      const rebound = cardsRef.current.get(item.key)
      if (rebound) item.card = rebound
      const { card } = item
      card.style.transition = 'none'
      card.style.transform = 'none'
      card.style.transformOrigin = '0px 0px'
      card.style.willChange = ''
      card.style.zIndex = ''
    }
    void grid?.offsetWidth

    if (anchorEntry && anchorViewportTop !== null) {
      const anchorCard = cardsRef.current.get(anchorEntry.key) ?? anchorEntry.card
      const anchorFrame = anchorCard.querySelector<HTMLElement>('.portfolio-card__frame')
      const anchorRect = (anchorFrame ?? anchorCard).getBoundingClientRect()
      const nextScrollY = calculateAnchoredScroll({
        anchorViewportTop,
        scrollHeight: document.documentElement.scrollHeight,
        targetDocumentTop: anchorRect.top + window.scrollY,
        viewportHeight: window.innerHeight,
      })
      window.scrollTo({ behavior: 'auto', left: window.scrollX, top: nextScrollY })
      void document.documentElement.offsetWidth
    }

    const flipStates = new Map<
      HTMLElement,
      { dx: number; dy: number; scale: number; frame: typeof items[number]['first']['frame'] }
    >()

    items.forEach(({ card, first }, index) => {
      const cardRect = card.getBoundingClientRect()
      const frame = card.querySelector<HTMLElement>('.portfolio-card__frame')
      const frameRect = frame?.getBoundingClientRect()
      if (!cardRect.width || !cardRect.height) return

      const firstVisual = first.frame ?? first
      const lastVisual = frameRect ?? cardRect
      if (
        !isNearViewport(firstVisual, window.innerHeight) &&
        !isNearViewport(lastVisual, window.innerHeight)
      ) return

      let originX = 0
      let originY = 0
      let dx = first.left - cardRect.left
      let dy = first.top - cardRect.top
      let scale = 1

      if (first.frame && frameRect?.width) {
        const frameLeft = frameRect.left
        const frameTop = frameRect.top
        originX = frameLeft - cardRect.left
        originY = frameTop - cardRect.top
        dx = first.frame.left - frameLeft
        dy = first.frame.top - frameTop
        scale = Math.min(
          first.frame.width / frameRect.width,
          first.frame.height / frameRect.height,
        )
      }

      card.style.transition = 'none'
      card.style.transformOrigin = `${originX}px ${originY}px`
      card.style.willChange = 'transform'
      card.style.zIndex = String(index + 1)
      card.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`
      flipStates.set(card, { dx, dy, scale, frame: first.frame })
    })

    void grid?.offsetWidth

    // Correct against the browser's actual transformed frame. Under load,
    // font/image decoding can change a fractional layout measurement between
    // First and Last; this synchronous pass keeps the interrupted state exact
    // before the animation is scheduled.
    for (const { card } of items) {
      const state = flipStates.get(card)
      const frame = card.querySelector<HTMLElement>('.portfolio-card__frame')
      if (!state?.frame || !frame) continue

      const actual = frame.getBoundingClientRect()
      if (!actual.width || !actual.height) continue

      const targetLeft = state.frame.left
      const targetTop = state.frame.top
      const correctionX = targetLeft - actual.left
      const correctionY = targetTop - actual.top
      const correctionScale = Math.min(
        state.frame.width / actual.width,
        state.frame.height / actual.height,
      )

      if (
        Math.abs(correctionX) > 0.01 ||
        Math.abs(correctionY) > 0.01 ||
        Math.abs(correctionScale - 1) > 0.0001
      ) {
        card.style.transform = `translate3d(${state.dx + correctionX}px, ${state.dy + correctionY}px, 0) scale(${state.scale * correctionScale})`
      }
    }

    void grid?.offsetWidth

    transitionRafRef.current = requestAnimationFrame(() => {
      transitionRafRef.current = requestAnimationFrame(() => {
        transitionRafRef.current = null
        // Hold the exact FLIP starting point briefly. Playwright, slower
        // devices, and busy image decoders can otherwise sample the first
        // animation frame while the click event is still settling.
        transitionTimerRef.current = setTimeout(() => {
          transitionTimerRef.current = null
          const animatedCards = Array.from(flipStates.keys())
          for (const card of animatedCards) {
            card.style.transition =
              `transform ${layoutDuration}ms cubic-bezier(0.25, 0.1, 0.25, 1)`
            // Keep an explicit identity transform at rest. Switching from the
            // final transform matrix to `none` made Chromium rebuild the layer
            // on the last frame, which caused a visible position/sharpness click.
            card.style.transform = 'translate3d(0, 0, 0) scale(1)'
          }
          transitionCleanupRef.current = setTimeout(() => {
            transitionCleanupRef.current = null
            for (const card of animatedCards) {
              card.style.willChange = ''
              card.style.zIndex = ''
            }
            grid?.classList.remove('is-layout-transitioning')
          }, layoutDuration > 0 ? layoutDuration + 100 : 0)
        }, layoutDuration > 0 ? 48 : 0)
      })
    })

  }

  if (previewMode && live.waiting) {
    return <div aria-live="polite" className="project-preview-loading" role="status">Loading live preview…</div>
  }

  return (
    <div className="portfolio-home">
      <div aria-hidden="true" className="ambient-backgrounds">
        {ambientLayers.map((url, index) => (
          <div
            className={`ambient-background${activeAmbient === index && url ? ' is-visible' : ''}`}
            key={index}
          >
            {url ? <Image alt="" fill loading="lazy" sizes="100vw" src={url} /> : null}
          </div>
        ))}
      </div>

      <section
        aria-label="Selected projects"
        className={`portfolio-grid portfolio-grid--${mode}`}
        data-layout={mode}
        ref={gridRef}
        style={
          {
            '--home-columns': Math.max(1, Math.round(effectiveColumns)),
            '--home-column-count': activeColumnCount,
            '--home-item-gap': '32px',
            '--layout-column-count': activeColumnCount,
            '--home-max-width':
              effectiveMaxWidth >= 100
                ? 'none'
                : `${Math.min(100, Math.max(40, effectiveMaxWidth))}%`,
            '--home-order-height': `${Math.min(600, Math.max(80, effectiveOrderItemHeight))}px`,
            '--layout-columns': Math.max(1, Math.round(effectiveColumns)),
            '--layout-order-height': `${Math.min(600, Math.max(80, effectiveOrderItemHeight))}px`,
          } as React.CSSProperties
        }
      >
        {(() => {
          const renderedProjects = displayProjects.map((project, index) => (
            <ProjectCard
              editorActive={editorActive}
              key={project.renderId ?? project.id}
              mode={mode}
              onAmbient={showAmbient}
              onPointerTitle={setPointerTitle}
              aboveFold={index < 2}
              project={project}
              register={(node) => {
                const renderId = project.renderId ?? String(project.id)
                if (node) cardsRef.current.set(renderId, node)
                else cardsRef.current.delete(renderId)
              }}
              selected={live.selectedId === String(project.placementId ?? project.id)}
            />
          ))
          const balancedColumns = splitIntoBalancedColumns(
            renderedProjects.map((node, index) => ({ node, project: displayProjects[index] })),
            activeColumnCount,
            ({ project }) => Math.max(1, project.height) / Math.max(1, project.width),
          ).map((column) => column.map(({ node }) => node))

          if (mode === 'drift' && (savedLayout || editorActive)) {
            return (
              <SequenceGrid
                className="portfolio-grid__sequence"
                items={displayProjects}
                renderItem={(_, flatIndex) => renderedProjects[flatIndex]}
              />
            )
          }

          return mode === 'columns'
            ? balancedColumns.map((column, columnIndex) => (
                <div className="portfolio-grid__column" key={`column-${columnIndex}`}>
                  {column}
                </div>
              ))
            : renderedProjects
        })()}
      </section>

      <div
        aria-hidden="true"
        className={`pointer-title${pointerTitle ? ' is-visible' : ''}`}
        ref={pointerTitleRef}
      >
        {pointerTitle?.title}
      </div>

      {!editorActive ? (
        <div className="layout-control">
          <div
            aria-label="Project layout"
            className="layout-toggle-group"
            role="group"
          >
            {LAYOUT_MODES.map((layoutMode) => (
              <button
                aria-label={`${layoutModeLabel(layoutMode)} layout`}
                aria-pressed={mode === layoutMode}
                className={`layout-mode${mode === layoutMode ? ' is-active' : ''}`}
                data-layout-mode={layoutMode}
                key={layoutMode}
                onClick={() => changeMode(layoutMode)}
                title={layoutModeLabel(layoutMode)}
                type="button"
              >
                <ModeIcon mode={layoutMode} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
