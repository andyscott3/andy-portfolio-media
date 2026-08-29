'use client'

import Image from 'next/image'
import Link from 'next/link'
import type { PointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'

import { readMotionDuration } from '@/lib/motion'
import { getStoredLayoutMode, layoutModeLabel, storeLayoutMode } from '@/lib/layout-mode'
import type { LayoutMode } from '@/lib/layout-mode'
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

/** Index thumbnails use a consistent 4:5 portrait frame; the focal point
 * pans the crop left-to-right (full height is always shown), matching the
 * admin's vertical-crop preview. */
const CARD_ASPECT = 4 / 5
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
  editorActive,
  project,
  selected,
}: {
  editorActive: boolean
  project: ProjectIndexCard
  selected: boolean
}) {
  const [frameIndex, setFrameIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const scrubResetRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const frames = project.scrubFrames

  // One permanently-positioned image per frame, stacked. Each image keeps
  // ITS OWN crop (object-fit/object-position) forever — scrubbing only
  // fades between them, so one frame's crop can never affect another.
  const entries = [
    {
      url: project.coverUrl,
      focal: project.focalPoint,
      doNotCrop: project.doNotCrop,
      width: project.width,
      height: project.height,
      key: 'cover',
    },
    ...frames.map((frame, index) => ({
      url: frame.url,
      focal: frame.focalPoint,
      doNotCrop: frame.doNotCrop,
      width: frame.width,
      height: frame.height,
      key: `frame-${index}`,
    })),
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
  }

  return (
    <article
      className={`projects-index__card${hovered ? ' is-hovered' : ''}`}
      data-placement-id={editorActive ? String(project.placementId ?? project.id) : undefined}
      data-placement-selected={editorActive && selected ? 'true' : undefined}
      data-placement-slot={editorActive ? project.pairSlot ?? undefined : undefined}
    >
      <Link href={`/projects/${project.slug}`}>
        <div
          aria-label={`${project.title} thumbnail`}
          className="projects-index__frame"
          onPointerEnter={(event) => {
            if (event.pointerType === 'touch') return
            if (scrubResetRef.current) clearTimeout(scrubResetRef.current)
            setHovered(true)
            setFrameIndex(0)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'touch') return
            setHovered(false)
            const reducedMotion = window.matchMedia(
              '(prefers-reduced-motion: reduce)',
            ).matches
            const resetDelay = reducedMotion
              ? 0
              : readMotionDuration('--motion-ui-duration', 180)
            scrubResetRef.current = setTimeout(() => setFrameIndex(0), resetDelay)
          }}
          onPointerMove={handleMove}
          role="img"
          style={{ aspectRatio: String(CARD_ASPECT) }}
        >
          {deduped.map((entry, index) => (
            <Image
              alt={project.coverAlt}
              height={entry.height ?? project.height}
              key={entry.key}
              priority={index === 0}
              sizes="(max-width: 720px) 100vw, 33vw"
              src={entry.url}
              style={{
                ...computeCropStyle(
                  entry.width ?? project.width,
                  entry.height ?? project.height,
                  entry.focal.x,
                  entry.focal.y,
                  entry.doNotCrop,
                  4 / 5,
                ),
                opacity: index === activeIndex ? 1 : 0,
              }}
              unoptimized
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
  const liveProjects = resolveLiveCardProjects(live.candidates, live.placements, live.mediaById).map((project) => {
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
  })
  const displayProjects = previewMode ? (editorActive ? liveProjects : []) : projects
  const [mode, setMode] = useState<LayoutMode>('drift')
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

  function changeMode(nextMode: LayoutMode) {
    setMode(nextMode)
    storeLayoutMode(nextMode)
  }
  const renderItem = (project: ProjectIndexCard) => (
    <ScrubCard
      editorActive={editorActive}
      key={project.renderId ?? project.id}
      project={project}
      selected={live.selectedId === String(project.placementId ?? project.id)}
    />
  )

  if (previewMode && live.waiting) {
    return <div aria-live="polite" className="project-preview-loading" role="status">Loading live preview…</div>
  }

  if (editorActive || savedLayout) {
    if (mode !== 'drift') {
      return (
        <>
          <div className={`projects-index__grid projects-index__grid--${mode}`} ref={gridRef}>{displayProjects.map(renderItem)}</div>
          {!editorActive ? <LayoutControl mode={mode} onChange={changeMode} /> : null}
        </>
      )
    }
    return (
      <>
        <SequenceGrid className="projects-index__grid projects-index__grid--sequence" containerRef={gridRef} items={displayProjects} renderItem={(project) => renderItem(project)} />
        {!editorActive ? <LayoutControl mode={mode} onChange={changeMode} /> : null}
      </>
    )
  }

  return (
    <>
      <div className={`projects-index__grid projects-index__grid--${mode}`} ref={gridRef}>{displayProjects.map(renderItem)}</div>
      {!previewMode ? <LayoutControl mode={mode} onChange={changeMode} /> : null}
    </>
  )
}

function LayoutControl({ mode, onChange }: { mode: LayoutMode; onChange: (mode: LayoutMode) => void }) {
  return <div className="layout-control"><div aria-label="Project layout" className="layout-toggle-group" role="group">
    {LAYOUT_MODES.map((layoutMode) => <button aria-label={`${layoutModeLabel(layoutMode)} layout`} aria-pressed={mode === layoutMode} className={`layout-mode${mode === layoutMode ? ' is-active' : ''}`} data-layout-mode={layoutMode} key={layoutMode} onClick={() => onChange(layoutMode)} title={layoutModeLabel(layoutMode)} type="button"><ModeIcon mode={layoutMode} /></button>)}
  </div></div>
}
