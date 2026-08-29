'use client'

/**
 * Frontend side of the visual-editor bridge.
 *
 * While embedded in the Payload admin (Live Preview iframe or popup), this
 * provider receives `payload-live-preview` messages carrying unsaved form
 * values, plus private `visual-editor:*` messages carrying the media lookup
 * table and selection commands. The public page keeps rendering its real
 * components — only the data source swaps. Outside the admin everything is a
 * passthrough and this file is effectively inert.
 *
 * Security: message handlers only accept events from the same-origin embedding
 * parent, and the server never renders unpublished content just because a
 * query parameter is present; draft data arrives exclusively through the
 * authenticated admin bridge.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

export type MediaLite = {
  id: string
  url?: string | null
  alt?: string | null
  caption?: string | null
  credit?: string | null
  filename?: string | null
  width?: number | null
  height?: number | null
  focalPoint?: { x: number; y: number } | null
  doNotCrop?: boolean | null
}

export type RawGalleryEntry = {
  id?: number | string | null
  image?: number | string | MediaLite | null
  pairSlot?: 'left' | 'right' | null
  scale?: number | null
  altOverride?: string | null
  captionOverride?: string | null
}

type BridgeState = {
  /** True once an admin editing context is talking to this window. */
  active: boolean
  /** Latest merged document values from the admin form (unsaved included). */
  doc: Record<string, unknown> | null
  /** Media lookup supplied by the editor workspace, when available. */
  mediaById: Record<string, MediaLite> | null
  selectedId: string | null
  reportSelect: (placementId: string | number) => void
  registerPlacementElement: (element: HTMLElement | null) => void
}

const BridgeContext = createContext<BridgeState>({
  active: false,
  doc: null,
  mediaById: null,
  selectedId: null,
  reportSelect: () => {},
  registerPlacementElement: () => {},
})

/**
 * Messages are only meaningful when this page is embedded by the Payload
 * admin. Checking both origin and source prevents another same-origin window
 * (or a top-level page opened with the preview query) from injecting draft
 * values into the renderer.
 */
export function isTrustedLivePreviewMessage(event: MessageEvent): boolean {
  try {
    if (event.origin !== window.location.origin) return false
    if (window.parent === window.self) return false
    return event.source === window.parent
  } catch {
    return false
  }
}

export function LivePreviewBridgeProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState(false)
  const [doc, setDoc] = useState<Record<string, unknown> | null>(null)
  const [mediaById, setMediaById] = useState<Record<string, MediaLite> | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const readySentRef = useRef(false)
  const rootElementRef = useRef<HTMLElement | null>(null)

  const postToParent = useCallback((message: Record<string, unknown>) => {
    if (typeof window === 'undefined') return
    if (window.parent === window.self) return
    window.parent.postMessage(message, window.location.origin)
  }, [])

  // Announce readiness so the admin starts streaming form updates. The
  // parent may reset its ready flag when the iframe's load event fires, so
  // re-announce on load and once more shortly after — idempotent either way.
  useEffect(() => {
    if (window.parent === window.self) return
    const announce = () => postToParent({ type: 'payload-live-preview', ready: true })
    readySentRef.current = true
    announce()
    window.addEventListener('load', announce)
    const timer = window.setTimeout(announce, 1000)
    return () => {
      window.removeEventListener('load', announce)
      window.clearTimeout(timer)
    }
  }, [postToParent])

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (!isTrustedLivePreviewMessage(event)) return
      const data = event.data as Record<string, unknown> | null
      if (!data || typeof data !== 'object') return
      ;(window as unknown as { __vedLog?: string[] }).__vedLog = (
        (window as unknown as { __vedLog?: string[] }).__vedLog ?? []
      ).concat(
        `${data.type}:${(data as { op?: string }).op ?? ''}:${String((data as { id?: unknown }).id ?? '')}`,
      )

      if (data.type === 'payload-live-preview' && data.data && typeof data.data === 'object') {
        setActive(true)
        setDoc(data.data as Record<string, unknown>)
        return
      }

      if (data.type === 'visual-editor:context') {
        const table = data.mediaById as Record<string, MediaLite> | undefined
        if (table && typeof table === 'object') setMediaById(table)
        return
      }

      if (data.type === 'visual-editor:selected') {
        const id = data.id == null ? null : String(data.id)
        setSelectedId(id)
        if (id && rootElementRef.current) {
          const element = rootElementRef.current.querySelector(`[data-placement-id="${CSS.escape(id)}"]`)
          element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  const registerPlacementElement = useCallback((element: HTMLElement | null) => {
    rootElementRef.current = element
  }, [])

  const reportSelect = useCallback(
    (placementId: string | number) => {
      setSelectedId(String(placementId))
      postToParent({ type: 'visual-editor:select', id: placementId })
    },
    [postToParent],
  )

  const value = useMemo(
    () => ({ active, doc, mediaById, selectedId, reportSelect, registerPlacementElement }),
    [active, doc, mediaById, selectedId, reportSelect, registerPlacementElement],
  )

  return <BridgeContext.Provider value={value}>{children}</BridgeContext.Provider>
}

export function useLivePreviewBridge(): BridgeState {
  return useContext(BridgeContext)
}
