'use client'

import type { RefObject } from 'react'
import { useEffect, useState } from 'react'

/**
 * Keep this margin large enough for a pointer to reach a card before its first
 * frame is needed, but small enough that scrolling through a long gallery does
 * not turn every scrub sequence into a request queue.
 */
export const SCRUB_VIEWPORT_MARGIN = '360px 0px'

type ConnectionLike = {
  effectiveType?: string
  saveData?: boolean
  addEventListener?: (type: 'change', listener: () => void) => void
  removeEventListener?: (type: 'change', listener: () => void) => void
}

type NavigatorWithConnection = Navigator & {
  connection?: ConnectionLike
}

export type ScrubNetworkPolicy = {
  /** Save-Data or a non-fast connection should not trigger warm-up loads. */
  constrained: boolean
  effectiveType?: string
  saveData: boolean
}

/**
 * Read the browser's data-saving hints without assuming NetworkInformation is
 * present. Unknown connections are treated as unconstrained, while 3G and
 * slower connections opt out of speculative work.
 */
export function getScrubNetworkPolicy(): ScrubNetworkPolicy {
  if (typeof navigator === 'undefined') {
    return { constrained: false, effectiveType: undefined, saveData: false }
  }

  const connection = (navigator as NavigatorWithConnection).connection
  const effectiveType = connection?.effectiveType?.toLowerCase()
  const saveData = connection?.saveData === true
  const constrained =
    saveData ||
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    effectiveType === '3g'

  return { constrained, effectiveType, saveData }
}

export type ScrubInteraction = 'hover' | 'touch' | null

export type ScrubPreloaderOptions = {
  /** Element whose near-viewport state should enable one warm scrub frame. */
  targetRef: RefObject<Element | null>
  /** URLs are used only to know whether this card has frames. The actual
   * requests come from responsive next/image elements in the card. */
  urls: readonly string[]
  /** A real pointer interaction takes precedence over the network policy. */
  interaction: ScrubInteraction
}

export type ScrubPreloaderState = {
  /** True when this card may mount scrub frame images. */
  shouldLoad: boolean
  /** Hover can fetch the full sequence; touch and constrained links fetch one
   * requested frame at a time instead. */
  loadAllFrames: boolean
  nearViewport: boolean
  network: ScrubNetworkPolicy
  hoverCapable: boolean
}

/**
 * Gate scrub-frame mounting per card.
 *
 * Earlier versions accepted one page-wide URL list and created a background
 * Image for every frame. That made a gallery visit download hundreds of MB
 * before the user interacted with anything. This hook intentionally does not
 * create requests itself: callers mount their responsive next/image frames
 * only after this card is near the viewport or has been interacted with.
 */
export function useScrubPreloader({
  interaction,
  targetRef,
  urls,
}: ScrubPreloaderOptions): ScrubPreloaderState {
  const hasFrames = urls.some(Boolean)
  const [nearViewport, setNearViewport] = useState(false)
  const [network, setNetwork] = useState<ScrubNetworkPolicy>(() =>
    getScrubNetworkPolicy(),
  )
  const [hoverCapable, setHoverCapable] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return

    let cancelled = false

    const connection = (navigator as NavigatorWithConnection).connection
    const updateNetwork = () => {
      if (!cancelled) setNetwork(getScrubNetworkPolicy())
    }
    updateNetwork()
    connection?.addEventListener?.('change', updateNetwork)

    const hoverQuery = window.matchMedia?.('(hover: hover)')
    const updateHover = () => {
      if (!cancelled) setHoverCapable(hoverQuery?.matches === true)
    }
    updateHover()
    hoverQuery?.addEventListener?.('change', updateHover)

    const target = targetRef.current
    if (!hasFrames || !target || !('IntersectionObserver' in window)) {
      return () => {
        cancelled = true
        connection?.removeEventListener?.('change', updateNetwork)
        hoverQuery?.removeEventListener?.('change', updateHover)
      }
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!cancelled) setNearViewport(entry?.isIntersecting === true)
      },
      { rootMargin: SCRUB_VIEWPORT_MARGIN, threshold: 0.01 },
    )
    observer.observe(target)

    return () => {
      cancelled = true
      observer.disconnect()
      connection?.removeEventListener?.('change', updateNetwork)
      hoverQuery?.removeEventListener?.('change', updateHover)
    }
  }, [hasFrames, targetRef, urls])

  // Proximity warming is useful only on a hover-capable connection. A real
  // touch/hover interaction still loads the requested frame on constrained
  // links, so the feature remains functional for Save-Data users.
  const canWarmNearViewport = nearViewport && hoverCapable && !network.constrained
  const shouldLoad = hasFrames && (interaction !== null || canWarmNearViewport)
  const loadAllFrames = shouldLoad && interaction === 'hover' && !network.constrained

  return {
    shouldLoad,
    loadAllFrames,
    nearViewport,
    network,
    hoverCapable,
  }
}
