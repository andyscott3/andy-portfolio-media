'use client'

import Image from 'next/image'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { getStoredLayoutMode, layoutModeLabel, storeLayoutMode } from '@/lib/layout-mode'
import type { LayoutMode } from '@/lib/layout-mode'
import { readMotionDuration } from '@/lib/motion'
import {
  clampScale,
  deriveDefaultDriftSequence,
  type PairSlot,
} from '@/lib/visual-sequence'
import { useCollection } from '@/components/collection-provider'
import { useResponsiveColumnCount } from '@/components/responsive-layout-columns'
import { splitIntoBalancedColumns } from '@/lib/layout-columns'
import {
  calculateAnchoredScroll,
  isNearViewport,
  selectViewportAnchor,
  shouldAnchorLayoutTransition,
} from '@/lib/layout-transition'
import SequenceGrid from '@/components/sequence-grid'

export type ProjectGalleryItem = {
  id: string | number
  renderId?: string
  mediaId: string
  url: string
  alt: string
  filename: string
  projectTitle: string
  projectSlug: string
  caption?: string | null
  width: number
  height: number
  layoutSize?: 'full' | 'wide' | 'large' | 'medium' | 'small' | null
  horizontalPosition?: number | null
  verticalOffset?: number | null
  pairSlot?: PairSlot | null
  scale?: number | null
}

const LAYOUT_MODES: LayoutMode[] = ['drift', 'columns', 'order']

type GalleryFrame = {
  left: number
  top: number
  width: number
  height: number
}

type ProjectFlipEntry = {
  key: string
  element: HTMLElement
  first: {
    item: GalleryFrame
    media: GalleryFrame | null
  }
}

type ProjectFlipState = {
  dx: number
  dy: number
  scale: number
  media: GalleryFrame
}

function getProjectImageSizes(
  mode: LayoutMode,
  activeColumnCount: number,
  item: ProjectGalleryItem,
  gap: number,
  orderItemHeight: number,
): string {
  const safeGap = Math.max(0, gap)
  const safeColumns = Math.max(1, Math.round(activeColumnCount))
  const aspect = Math.max(item.width, 1) / Math.max(item.height, 1)

  if (mode === 'order') {
    // Order fixes each item's rendered height, so its intrinsic aspect ratio
    // gives us a stable pixel width for the responsive image source.
    const desktopWidth = `${Math.max(1, Math.ceil(Math.max(1, orderItemHeight) * aspect))}px`
    return `(max-width: 720px) min(${desktopWidth}, calc(100vw - 24px)), ${desktopWidth}`
  }

  if (mode === 'columns') {
    const mobileColumns = Math.min(safeColumns, 2)
    const mobileGap = Math.min(safeGap, 16)
    const mobileWidth = `calc((100vw - 24px - ${Math.ceil(mobileGap)}px) / ${mobileColumns})`
    const tabletWidth = `calc((100vw - 64px - ${Math.ceil(safeGap * Math.max(safeColumns - 1, 0))}px) / ${safeColumns})`
    const desktopWidth = `calc((100vw - 2 * clamp(64px, 8vw, 140px) - ${Math.ceil(safeGap * Math.max(safeColumns - 1, 0))}px) / ${safeColumns})`
    return `(max-width: 720px) ${mobileWidth}, (max-width: 900px) ${tabletWidth}, ${desktopWidth}`
  }

  // Drift's saved sequence uses a full-width single zone and a half-width
  // pair zone on desktop; pairs stack to full width on small screens.
  return item.pairSlot
    ? '(max-width: 720px) 100vw, 50vw'
    : '(max-width: 720px) 100vw, 100vw'
}

/**
 * Legacy width mapping kept for reference when migrating old layoutSize
 * values into placement scale (full=100%, wide=82%, large=66%, medium=50%,
 * small=34%). No longer used by the renderer.
 */
const LEGACY_LAYOUT_WIDTHS = {
  full: 100,
  wide: 82,
  large: 66,
  medium: 50,
  small: 34,
} as const
void LEGACY_LAYOUT_WIDTHS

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

function Lightbox({
  closing,
  item,
  itemCount,
  onClose,
  onNavigate,
}: {
  closing: boolean
  item: ProjectGalleryItem
  itemCount: number
  onClose: () => void
  onNavigate: (delta: number) => void
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeButtonRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft') onNavigate(-1)
      if (event.key === 'ArrowRight') onNavigate(1)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose, onNavigate])

  return (
    <div
      aria-label="Expanded project image"
      aria-modal="true"
      className={`gallery-lightbox${closing ? ' is-closing' : ' is-open'}`}
      onClick={onClose}
      role="dialog"
    >
      <div
        aria-hidden="true"
        className="gallery-lightbox__backdrop"
      />
      <button
        aria-label="Close expanded image"
        className="gallery-lightbox__close"
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
        ref={closeButtonRef}
        type="button"
      >
        ×
      </button>
      <button
        aria-label="Previous image"
        className="gallery-lightbox__nav gallery-lightbox__nav--previous"
        disabled={itemCount < 2}
        onClick={(event) => {
          event.stopPropagation()
          onNavigate(-1)
        }}
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <button
        aria-label="Close expanded image"
        className="gallery-lightbox__stage"
        onClick={onClose}
        type="button"
      >
        <Image
          alt={item.alt}
          className="gallery-lightbox__image"
          height={item.height}
          loading="lazy"
          sizes="84vw"
          src={item.url}
          width={item.width}
        />
      </button>
      <button
        aria-label="Next image"
        className="gallery-lightbox__nav gallery-lightbox__nav--next"
        disabled={itemCount < 2}
        onClick={(event) => {
          event.stopPropagation()
          onNavigate(1)
        }}
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="m9 5 7 7-7 7" />
        </svg>
      </button>
    </div>
  )
}

export default function ProjectGallery({
  columns = 4,
  eagerFirstImage = false,
  editorActive = false,
  editorSelectedId = null,
  gap = 48,
  initialMode = 'drift',
  items,
  layoutLabel = 'Project gallery layout',
  maxWidth = 100,
  orderItemHeight = 220,
  renderPlacementChrome,
  renderSeparator,
  showCaptions = false,
}: {
  columns?: number
  eagerFirstImage?: boolean
  /** When the admin visual editor drives this gallery, suppress every
   * visitor interaction: lightbox, collection adds, and the mode switcher.
   * Selection, drag, and resize belong to the editor bridge alone. */
  editorActive?: boolean
  editorSelectedId?: string | null
  gap?: number
  initialMode?: LayoutMode
  items: ProjectGalleryItem[]
  layoutLabel?: string
  maxWidth?: number
  orderItemHeight?: number
  renderPlacementChrome?: (item: ProjectGalleryItem) => ReactNode
  renderSeparator?: (afterRowIndex: number) => ReactNode
  showCaptions?: boolean
}) {
  const { addAsset, hasAsset, removeAsset } = useCollection()
  const [mode, setMode] = useState<LayoutMode>(initialMode)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [lightboxClosing, setLightboxClosing] = useState(false)
  const galleryRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef(new Map<string, HTMLElement>())
  const transitionRafRef = useRef<number | null>(null)
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const transitionCleanupRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lightboxCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeItem = activeIndex === null ? null : items[activeIndex]
  const responsiveColumnCount = useResponsiveColumnCount(columns)
  const activeColumnCount = Math.max(
    1,
    Math.min(responsiveColumnCount, items.length || 1),
  )
  const hasAuthoredDrift = items.some(
    (item) =>
      item.pairSlot != null ||
      (item.scale != null && Math.abs(item.scale - 1) > 0.001),
  )
  const driftItems = editorActive || hasAuthoredDrift
    ? items
    : deriveDefaultDriftSequence(items)

  useEffect(() => {
    // Visitors get their persisted layout preference; the editor always
    // starts from the project's canonical sequence layout.
    if (editorActive) return
    const frame = requestAnimationFrame(() => {
      const storedMode = getStoredLayoutMode()
      if (storedMode) setMode(storedMode)
    })
    return () => cancelAnimationFrame(frame)
  }, [editorActive])

  useEffect(
    () => () => {
      if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current)
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
      if (transitionCleanupRef.current) clearTimeout(transitionCleanupRef.current)
      if (lightboxCloseTimerRef.current) clearTimeout(lightboxCloseTimerRef.current)
      galleryRef.current?.classList.remove('is-layout-transitioning')
    },
    [],
  )

  const navigate = useCallback((delta: number) => {
    setActiveIndex((current) => {
      if (current === null || items.length === 0) return current
      return (current + delta + items.length) % items.length
    })
  }, [items.length])

  const openLightbox = useCallback((index: number) => {
    if (lightboxCloseTimerRef.current) {
      clearTimeout(lightboxCloseTimerRef.current)
      lightboxCloseTimerRef.current = null
    }
    setLightboxClosing(false)
    setActiveIndex(index)
  }, [])

  const closeLightbox = useCallback(() => {
    setLightboxClosing((alreadyClosing) => {
      if (alreadyClosing) return alreadyClosing
      const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
      const duration = reducedMotion
        ? 0
        : readMotionDuration('--motion-dissolve-duration', 1000)
      lightboxCloseTimerRef.current = setTimeout(() => {
        lightboxCloseTimerRef.current = null
        setActiveIndex(null)
        setLightboxClosing(false)
      }, duration)
      return true
    })
  }, [])

  function changeMode(nextMode: LayoutMode) {
    if (nextMode === mode) return
    storeLayoutMode(nextMode)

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

    const entries: ProjectFlipEntry[] = items.flatMap((item) => {
      const element = itemRefs.current.get(item.renderId ?? String(item.id))
      if (!element) return []
      const key = item.renderId ?? String(item.id)
      const itemRect = element.getBoundingClientRect()
      const mediaRect = element.querySelector<HTMLElement>('.project-gallery__media')?.getBoundingClientRect()
      if (!itemRect.width || !itemRect.height) return []
      const currentTransform = window.getComputedStyle(element).transform
      element.style.transition = 'none'
      element.style.willChange = 'transform'
      element.style.transform = currentTransform === 'none' ? 'none' : currentTransform
      return [{
        key,
        element,
        first: {
          item: {
            left: itemRect.left,
            top: itemRect.top,
            width: itemRect.width,
            height: itemRect.height,
          },
          media: mediaRect
            ? {
                left: mediaRect.left,
                top: mediaRect.top,
                width: mediaRect.width,
                height: mediaRect.height,
              }
            : null,
        },
      }]
    })
    const anchorEntry = shouldAnchorLayoutTransition(window.scrollY, window.innerHeight)
      ? selectViewportAnchor(
          entries,
          (entry) => entry.first.media ?? entry.first.item,
          window.innerHeight,
        )
      : null
    const anchorViewportTop = anchorEntry
      ? (anchorEntry.first.media ?? anchorEntry.first.item).top
      : null

    flushSync(() => setMode(nextMode))
    const gallery = galleryRef.current
    gallery?.classList.add('is-layout-transitioning')

    // Columns introduces a lane wrapper around each figure. React therefore
    // may replace the figure node even though its key is stable. Rebind the
    // captured First-frame entries to the mounted figure before measuring the
    // Last frame so FLIP still covers wrapper changes.
    for (const entry of entries) {
      const rebound = itemRefs.current.get(entry.key)
      if (rebound) entry.element = rebound
      const { element } = entry
      element.style.transition = 'none'
      element.style.transform = 'none'
      element.style.transformOrigin = '0 0'
      element.style.willChange = ''
    }
    void document.querySelector<HTMLElement>('.project-gallery')?.offsetWidth

    if (anchorEntry && anchorViewportTop !== null) {
      const anchorElement = itemRefs.current.get(anchorEntry.key) ?? anchorEntry.element
      const anchorMedia = anchorElement.querySelector<HTMLElement>('.project-gallery__media')
      const anchorRect = (anchorMedia ?? anchorElement).getBoundingClientRect()
      const nextScrollY = calculateAnchoredScroll({
        anchorViewportTop,
        scrollHeight: document.documentElement.scrollHeight,
        targetDocumentTop: anchorRect.top + window.scrollY,
        viewportHeight: window.innerHeight,
      })
      window.scrollTo({ behavior: 'auto', left: window.scrollX, top: nextScrollY })
      void document.documentElement.offsetWidth
    }

    const flipStates = new Map<HTMLElement, ProjectFlipState>()

    for (const { element, first } of entries) {
      const last = element.getBoundingClientRect()
      if (!last.width || !last.height) continue

      const media = element.querySelector<HTMLElement>('.project-gallery__media')
      const lastMedia = media?.getBoundingClientRect()
      const firstMedia = first.media ?? first.item
      const currentMedia = lastMedia && lastMedia.width && lastMedia.height
        ? lastMedia
        : last
      if (
        !isNearViewport(firstMedia, window.innerHeight) &&
        !isNearViewport(currentMedia, window.innerHeight)
      ) continue
      const originX = currentMedia.left - last.left
      const originY = currentMedia.top - last.top
      const dx = firstMedia.left - currentMedia.left
      const dy = firstMedia.top - currentMedia.top
      const scale = Math.min(
        firstMedia.width / currentMedia.width,
        firstMedia.height / currentMedia.height,
      )

      element.style.transformOrigin = `${originX}px ${originY}px`
      element.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`
      flipStates.set(element, {
        dx,
        dy,
        scale,
        media: firstMedia,
      })
    }

    void document.querySelector<HTMLElement>('.project-gallery')?.offsetWidth

    // Correct against the browser's actual transformed media frame. Image
    // decoding and fractional column calculations can shift a measured frame
    // by a subpixel between the First and Last reads; this pass keeps the
    // first painted frame visually identical to the pre-click gallery.
    for (const { element } of entries) {
      const state = flipStates.get(element)
      if (!state) continue
      const media = element.querySelector<HTMLElement>('.project-gallery__media')
      const actual = media?.getBoundingClientRect() ?? element.getBoundingClientRect()
      if (!actual.width || !actual.height) continue

      const correctionX = state.media.left - actual.left
      const correctionY = state.media.top - actual.top
      const correctionScale = Math.min(
        state.media.width / actual.width,
        state.media.height / actual.height,
      )

      if (
        Math.abs(correctionX) > 0.01 ||
        Math.abs(correctionY) > 0.01 ||
        Math.abs(correctionScale - 1) > 0.0001
      ) {
        element.style.transform = `translate3d(${state.dx + correctionX}px, ${state.dy + correctionY}px, 0) scale(${state.scale * correctionScale})`
      }
    }

    void document.querySelector<HTMLElement>('.project-gallery')?.offsetWidth

    transitionRafRef.current = requestAnimationFrame(() => {
      transitionRafRef.current = requestAnimationFrame(() => {
        transitionRafRef.current = null
        transitionTimerRef.current = setTimeout(() => {
          transitionTimerRef.current = null
          const animatedElements = Array.from(flipStates.keys())
          for (const element of animatedElements) {
            element.style.transition =
              `transform ${layoutDuration}ms cubic-bezier(0.25, 0.1, 0.25, 1)`
            element.style.transform = 'translate3d(0, 0, 0) scale(1)'
          }
          transitionCleanupRef.current = setTimeout(() => {
            transitionCleanupRef.current = null
            for (const element of animatedElements) {
              element.style.transition = ''
              element.style.transform = ''
              element.style.transformOrigin = ''
              element.style.willChange = ''
            }
            gallery?.classList.remove('is-layout-transitioning')
          }, layoutDuration > 0 ? layoutDuration + 100 : 0)
        }, layoutDuration > 0 ? 48 : 0)
      })
    })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openLightbox(index)
    }
  }

  const galleryStyle = {
    '--gallery-columns': Math.max(1, Math.round(columns)),
    '--gallery-gap': `${Math.max(0, gap)}px`,
    '--gallery-item-gap': `${Math.max(0, gap)}px`,
    '--gallery-max-width': `${Math.min(100, Math.max(40, maxWidth))}%`,
    '--gallery-order-height': `${Math.min(600, Math.max(80, orderItemHeight))}px`,
    '--layout-columns': Math.max(1, Math.round(columns)),
    '--gallery-column-count': activeColumnCount,
    '--layout-column-count': activeColumnCount,
    '--layout-order-height': `${Math.min(600, Math.max(80, orderItemHeight))}px`,
  } as CSSProperties

  const renderFigure = (item: ProjectGalleryItem, index: number) => {
    const imageSizes = getProjectImageSizes(
      mode,
      activeColumnCount,
      item,
      gap,
      orderItemHeight,
    )
    const style = {
      '--gallery-item-aspect': Math.max(item.width, 1) / Math.max(item.height, 1),
      ...(mode === 'drift'
        ? {
            '--gallery-item-y': `${item.verticalOffset ?? 0}px`,
            '--seq-scale': clampScale(item.scale ?? 1),
          }
        : {}),
    } as CSSProperties

    const selectedInEditor = editorActive && editorSelectedId === String(item.id)

    return (
      <figure
        className={`project-gallery__item${editorActive ? ' is-editable' : ''}${selectedInEditor ? ' is-editor-selected' : ''}`}
        data-placement-id={String(item.id)}
        data-placement-selected={selectedInEditor || undefined}
        data-placement-slot={item.pairSlot ?? undefined}
        data-render-id={item.renderId ?? String(item.id)}
        key={item.renderId ?? item.id}
        ref={(element) => {
          const key = item.renderId ?? String(item.id)
          if (element) itemRefs.current.set(key, element)
          else itemRefs.current.delete(key)
        }}
        style={style}
      >
        <div className="project-gallery__media">
          {editorActive ? (
            <Image
              alt={item.alt}
              draggable={false}
              fetchPriority={eagerFirstImage && index === 0 ? 'high' : 'auto'}
              height={item.height}
              loading={eagerFirstImage && index === 0 ? 'eager' : 'lazy'}
              sizes={imageSizes}
              src={item.url}
              width={item.width}
            />
          ) : (
            <button
              aria-label={`Open image ${index + 1} of ${items.length}`}
              className="project-gallery__open"
              onClick={() => openLightbox(index)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              type="button"
            >
              <Image
                alt={item.alt}
                fetchPriority={eagerFirstImage && index === 0 ? 'high' : 'auto'}
                height={item.height}
                loading={eagerFirstImage && index === 0 ? 'eager' : 'lazy'}
                sizes={imageSizes}
                src={item.url}
                width={item.width}
              />
            </button>
          )}
          {!editorActive ? (
            <button
              aria-label={hasAsset(item.mediaId) ? `Remove ${item.alt} from collection` : `Add ${item.alt} to collection`}
              aria-pressed={hasAsset(item.mediaId)}
              className={`collection-add${hasAsset(item.mediaId) ? ' is-added' : ''}`}
              onClick={(event) => {
                event.stopPropagation()
                if (hasAsset(item.mediaId)) removeAsset(item.mediaId)
                else addAsset({
                  mediaId: item.mediaId,
                  url: item.url,
                  alt: item.alt,
                  filename: item.filename,
                  projectTitle: item.projectTitle,
                  projectSlug: item.projectSlug,
                  width: item.width,
                  height: item.height,
                })
              }}
              type="button"
            >
              <span aria-hidden="true" className="collection-add__icon">{hasAsset(item.mediaId) ? '✓' : '+'}</span>
              <span className="collection-add__label">{hasAsset(item.mediaId) ? 'Added to collection' : 'Add to collection'}</span>
            </button>
          ) : null}
        </div>
        {showCaptions && item.caption ? (
          <figcaption className="project-gallery__caption">{item.caption}</figcaption>
        ) : null}
        {editorActive ? renderPlacementChrome?.(item) ?? null : null}
      </figure>
    )
  }
  const renderedItems = items.map(renderFigure)
  const balancedColumns = splitIntoBalancedColumns(
    renderedItems.map((node, index) => ({ item: items[index], node })),
    activeColumnCount,
    ({ item }) => Math.max(1, item.height) / Math.max(1, item.width),
  ).map((column) => column.map(({ node }) => node))

  return (
    <div
      className={`project-gallery-shell${activeIndex !== null ? ' is-lightbox-open' : ''}`}
    >
      <div
        className={`project-gallery project-gallery--${mode}${mode === 'drift' ? ' is-sequence' : ''}`}
        data-layout={mode}
        ref={galleryRef}
        style={galleryStyle}
      >
        {mode === 'columns' ? (
          balancedColumns.map((column, columnIndex) => (
            <div className="project-gallery__column" key={`column-${columnIndex}`}>
              {column}
            </div>
          ))
        ) : mode === 'drift' ? (
          <SequenceGrid
            items={driftItems}
            renderSeparator={editorActive ? renderSeparator : undefined}
            renderItem={renderFigure}
          />
        ) : (
          renderedItems
        )}
      </div>

      {!editorActive ? (
      <div className="layout-control">
        <div aria-label={layoutLabel} className="layout-toggle-group" role="group">
          {LAYOUT_MODES.map((layoutMode) => (
            <button
              aria-label={`${layoutModeLabel(layoutMode)} layout`}
              aria-pressed={mode === layoutMode}
              className={`layout-mode${mode === layoutMode ? ' is-active' : ''}`}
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

      {activeItem && activeIndex !== null ? (
        <>
          <Lightbox
            closing={lightboxClosing}
            item={activeItem}
            itemCount={items.length}
            onClose={closeLightbox}
            onNavigate={navigate}
          />
          <p
            aria-live="polite"
            className={`gallery-lightbox__status${lightboxClosing ? ' is-closing' : ' is-open'}`}
          >
            {activeIndex + 1} / {items.length}
          </p>
        </>
      ) : null}
    </div>
  )
}
