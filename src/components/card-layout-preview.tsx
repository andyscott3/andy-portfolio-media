'use client'

import { useCallback, useMemo, type ReactNode } from 'react'

import {
  LivePreviewBridgeProvider,
  useLivePreviewBridge,
  type MediaLite,
} from '@/components/live-preview-bridge'

export type LiveCardCandidate = {
  id: string
  title: string
  slug: string
  coverImageId: string | null
  coverUrl?: string | null
  coverAlt?: string | null
  coverWidth?: number | null
  coverHeight?: number | null
}

export type LiveCardPlacement = {
  id: string
  projectId: string
  pairSlot?: 'left' | 'right' | null
  scale?: number | null
}

export type CardLayoutPreviewState = {
  /** True only when the authenticated editor has supplied live data. */
  active: boolean
  /** True while a visual-preview iframe is waiting for the editor handshake. */
  waiting: boolean
  candidates: LiveCardCandidate[]
  placements: LiveCardPlacement[]
  mediaById: Record<string, MediaLite>
  pageSettings: {
    defaultLayoutMode: 'drift' | 'columns' | 'order'
    columns: number
    orderItemHeight: number
    maxWidth: number
  } | null
  selectedId: string | null
  reportSelect: (placementId: string | number) => void
  postToParent: (message: Record<string, unknown>) => void
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  const record = asRecord(value)
  if (!record) return null
  return readId(record.id ?? record.value)
}

function readCandidates(value: unknown): LiveCardCandidate[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((candidate) => {
    const record = asRecord(candidate)
    const id = readId(record?.id)
    if (!record || !id) return []
    return [{
      id,
      title: typeof record.title === 'string' ? record.title : 'Untitled',
      slug: typeof record.slug === 'string' ? record.slug : id,
      coverImageId: readId(record.coverImageId),
      coverUrl: typeof record.coverUrl === 'string' ? record.coverUrl : null,
      coverAlt: typeof record.coverAlt === 'string' ? record.coverAlt : null,
      coverWidth: typeof record.coverWidth === 'number' ? record.coverWidth : null,
      coverHeight: typeof record.coverHeight === 'number' ? record.coverHeight : null,
    }]
  })
}

function readPlacements(value: unknown): LiveCardPlacement[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((placement) => {
    const record = asRecord(placement)
    const id = readId(record?.id)
    const projectId = readId(record?.project ?? record?.projectId)
    if (!record || !id || !projectId) return []
    return [{
      id,
      projectId,
      pairSlot: record.pairSlot === 'left' || record.pairSlot === 'right' ? record.pairSlot : null,
      scale: typeof record.scale === 'number' ? record.scale : 1,
    }]
  })
}

function readPageSettings(value: unknown): CardLayoutPreviewState['pageSettings'] {
  const record = asRecord(value)
  if (!record) return null
  const mode = record.defaultLayoutMode
  return {
    defaultLayoutMode: mode === 'columns' || mode === 'order' ? mode : 'drift',
    columns: typeof record.columns === 'number' ? record.columns : 4,
    orderItemHeight: typeof record.orderItemHeight === 'number' ? record.orderItemHeight : 220,
    maxWidth: typeof record.maxWidth === 'number' ? record.maxWidth : 100,
  }
}

function useCardLayoutPreview(previewMode: boolean): CardLayoutPreviewState {
  const bridge = useLivePreviewBridge()
  const active = previewMode && bridge.active
  const waiting = previewMode && !bridge.active

  const candidates = useMemo(
    () => (active ? readCandidates(bridge.doc?.candidates) : []),
    [active, bridge.doc?.candidates],
  )
  const placements = useMemo(
    () => (active ? readPlacements(bridge.doc?.layout ?? bridge.doc?.placements) : []),
    [active, bridge.doc?.layout, bridge.doc?.placements],
  )
  const pageSettings = useMemo(
    () => (active ? readPageSettings(bridge.doc?.pageSettings) : null),
    [active, bridge.doc?.pageSettings],
  )

  const postToParent = useCallback((message: Record<string, unknown>) => {
    if (typeof window === 'undefined' || window.parent === window.self) return
    window.parent.postMessage(message, window.location.origin)
  }, [])

  return {
    active,
    waiting,
    candidates,
    placements,
    mediaById: bridge.mediaById ?? {},
    pageSettings,
    selectedId: bridge.selectedId,
    reportSelect: bridge.reportSelect,
    postToParent,
  }
}

/** Mount the bridge only as a compositional wrapper so server pages stay RSCs. */
export function CardLayoutPreviewProvider({ children }: { children: ReactNode }) {
  return <LivePreviewBridgeProvider>{children}</LivePreviewBridgeProvider>
}

export function useLiveCardLayoutPreview(previewMode: boolean): CardLayoutPreviewState {
  return useCardLayoutPreview(previewMode)
}

/**
 * Resolve the editor's flat placement list to the exact card order. A preview
 * never falls back to server candidates: missing media/candidates are omitted
 * until the authenticated editor sends a complete context.
 */
export function resolveLiveCardProjects(
  candidates: readonly LiveCardCandidate[],
  placements: readonly LiveCardPlacement[],
  mediaById: Record<string, MediaLite>,
): Array<LiveCardCandidate & LiveCardPlacement & { media: MediaLite | null }> {
  const candidatesById = new Map(candidates.map((candidate) => [candidate.id, candidate]))
  return placements.flatMap((placement) => {
    const candidate = candidatesById.get(placement.projectId)
    if (!candidate) return []
    const media = candidate.coverImageId ? mediaById[candidate.coverImageId] ?? null : null
    // The editor may send a fully hydrated candidate in future versions; keep
    // that URL as a safe fallback while still preferring the private media map.
    if (!media?.url && !candidate.coverUrl) return []
    return [{ ...candidate, ...placement, media }]
  })
}
