'use client'

/**
 * Pointer-based reordering gestures for the live preview while the visual
 * editor is driving the page.
 *
 * Intents are computed here and handed to the admin workspace, which owns the
 * document state and streams updates back through Live Preview:
 * - drop onto another item            → swap (slot role + scale inherited)
 * - drop near a row boundary          → insert before/after
 * - drop on the outer band of a single row → create a two-up pair on that side
 * - click                             → select
 */

import { useCallback, useEffect, useRef, type RefObject } from 'react'

export type GestureIntent =
  | { kind: 'swap'; sourceId: string; targetId: string }
  | { kind: 'insertBefore'; sourceId: string; targetRowId: string }
  | { kind: 'insertAfter'; sourceId: string; targetRowId: string }
  | { kind: 'pairLeft' | 'pairRight'; sourceId: string; targetId: string }
  | { kind: 'break'; sourceId: string }

type DragSession = {
  sourceId: string
  sourceElement: HTMLElement
  ghost: HTMLElement
  pointerId: number
  offsetX: number
  offsetY: number
  started: boolean
  startX: number
  startY: number
}

const DRAG_THRESHOLD_PX = 6
const EDGE_BAND_RATIO = 0.26
const EDGE_SCROLL_ZONE = 90
const INSERT_ZONE_PX = 60
const BREAK_ZONE_PX = 100

function clearIndicators(root: HTMLElement) {
  root.querySelectorAll('.vb-drop-swap').forEach((el) => el.classList.remove('vb-drop-swap'))
  root.querySelectorAll('.vb-insert-line').forEach((el) => el.remove())
  root.querySelectorAll('.vb-zone-hint').forEach((el) => el.remove())
  root.querySelectorAll('.vb-break-pill').forEach((el) => el.remove())
}

function placementRect(element: HTMLElement): DOMRect {
  const media = element.querySelector('.project-gallery__media, .portfolio-card__frame-shell')
  return (media as HTMLElement | null)?.getBoundingClientRect() ?? element.getBoundingClientRect()
}

export function useVisualEditorGestures(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  handlers: {
    onIntent: (intent: GestureIntent) => void
    onSelect: (placementId: string) => void
  },
) {
  const sessionRef = useRef<DragSession | null>(null)
  const handlersRef = useRef(handlers)

  useEffect(() => {
    handlersRef.current = handlers
  }, [handlers])

  const detach = useCallback(() => {
    const session = sessionRef.current
    if (!session) return
    session.ghost.remove()
    session.sourceElement.classList.remove('vb-drag-source')
    sessionRef.current = null
    document.body.classList.remove('vb-dragging')
    if (containerRef.current) clearIndicators(containerRef.current)
  }, [containerRef])

  useEffect(() => {
    const container = containerRef.current
    ;(window as unknown as { __vedGestures?: string }).__vedGestures = active
      ? container
        ? 'attached'
        : 'no-container'
      : 'inactive'
    if (!active || !container) return

    let cleanupFrame = 0

    const computeIntent = (pointerX: number, pointerY: number): GestureIntent | null => {
      const session = sessionRef.current
      if (!session) return null

      const previousPointerEvents = session.ghost.style.display
      session.ghost.style.display = 'none'
      const rawTarget = document.elementFromPoint(pointerX, pointerY)
      session.ghost.style.display = previousPointerEvents

      const hovered = rawTarget?.closest<HTMLElement>('[data-placement-id]')
      const sourceId = session.sourceId

      if (hovered && hovered !== session.sourceElement) {
        const targetId = hovered.dataset.placementId
        if (!targetId || targetId === sourceId) return null

        const rect = placementRect(hovered)
        const ratio = rect.width ? (pointerX - rect.left) / rect.width : 0.5
        const isSingleRowItem = !hovered.dataset.placementSlot

        if (isSingleRowItem && ratio < EDGE_BAND_RATIO) {
          return { kind: 'pairLeft', sourceId, targetId }
        }
        if (isSingleRowItem && ratio > 1 - EDGE_BAND_RATIO) {
          return { kind: 'pairRight', sourceId, targetId }
        }
        return { kind: 'swap', sourceId, targetId }
      }

      // Not over another item: look for a nearby row boundary to insert at.
      const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-row-index]'))
      let best: { delta: number; kind: 'insertBefore' | 'insertAfter'; targetRowId: string } | null =
        null

      for (const row of rows) {
        const firstPlacement = row.querySelector<HTMLElement>('[data-placement-id]')
        if (!firstPlacement) continue
        const targetRowId = firstPlacement.dataset.placementId ?? ''
        const rect = row.getBoundingClientRect()
        const deltaTop = Math.abs(pointerY - rect.top)
        const deltaBottom = Math.abs(pointerY - rect.bottom)

        if (deltaTop <= INSERT_ZONE_PX && (!best || deltaTop < best.delta)) {
          best = { delta: deltaTop, kind: 'insertBefore', targetRowId }
        }
        if (deltaBottom <= INSERT_ZONE_PX && (!best || deltaBottom < best.delta)) {
          best = { delta: deltaBottom, kind: 'insertAfter', targetRowId }
        }
      }

      if (best) return { kind: best.kind, sourceId, targetRowId: best.targetRowId }

      // Breaking a pair must be deliberate: only when the pointer is far
      // from every row (e.g. page margins), never on a sloppy mid-page drop.
      if (session.sourceElement.dataset.placementSlot && rows.length > 0) {
        let nearest = Infinity
        for (const row of rows) {
          const rect = row.getBoundingClientRect()
          nearest = Math.min(
            nearest,
            pointerY < rect.top
              ? rect.top - pointerY
              : pointerY > rect.bottom
                ? pointerY - rect.bottom
                : Math.min(Math.abs(pointerX - rect.left), Math.abs(pointerX - rect.right)),
          )
        }
        if (nearest > BREAK_ZONE_PX) {
          return { kind: 'break', sourceId }
        }
      }

      return null
    }

    const paintIndicator = (intent: GestureIntent | null) => {
      clearIndicators(container)
      if (!intent) return

      if (intent.kind === 'swap') {
        container
          .querySelector(`[data-placement-id="${CSS.escape(intent.targetId)}"]`)
          ?.classList.add('vb-drop-swap')
        return
      }

      if (intent.kind === 'pairLeft' || intent.kind === 'pairRight') {
        const target = container.querySelector(
          `[data-placement-id="${CSS.escape(intent.targetId)}"]`,
        )
        const zone = document.createElement('div')
        zone.className = `vb-zone-hint ${intent.kind === 'pairLeft' ? 'vb-zone-hint--left' : 'vb-zone-hint--right'}`
        ;((target?.closest('[data-row-index]') as HTMLElement | null) ??
          (target as HTMLElement | null))?.appendChild(zone)
        return
      }

      if (intent.kind === 'break') {
        const pill = document.createElement('div')
        pill.className = 'vb-break-pill'
        pill.textContent = 'Drop to break into a single row'
        container.appendChild(pill)
        return
      }

      if (intent.kind === 'insertBefore' || intent.kind === 'insertAfter') {
        const row = container.querySelector(
          `[data-placement-id="${CSS.escape(intent.targetRowId)}"]`,
        )?.closest('[data-row-index]') as HTMLElement | null
        if (!row || !row.parentElement) return
        const line = document.createElement('div')
        line.className = 'vb-insert-line'
        if (intent.kind === 'insertBefore') {
          row.parentElement.insertBefore(line, row)
        } else {
          row.parentElement.insertBefore(line, row.nextSibling)
        }
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const placement = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-placement-id]',
      )
      if (!placement?.dataset.placementId) return

      event.preventDefault()
      const rect = placement.getBoundingClientRect()
      sessionRef.current = {
        sourceId: placement.dataset.placementId,
        sourceElement: placement,
        ghost: placement.cloneNode(true) as HTMLElement,
        pointerId: event.pointerId,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        started: false,
        startX: event.clientX,
        startY: event.clientY,
      }
      sessionRef.current.ghost.classList.add('vb-ghost')
    }

    const tick = () => {
      const session = sessionRef.current
      if (!session?.started) return
      const last = lastPointRef.current
      if (!last) return

      if (last.clientY < EDGE_SCROLL_ZONE) {
        window.scrollBy({ top: -Math.min(24, EDGE_SCROLL_ZONE - last.clientY), behavior: 'instant' })
      } else if (window.innerHeight - last.clientY < EDGE_SCROLL_ZONE) {
        window.scrollBy({
          top: Math.min(24, EDGE_SCROLL_ZONE - (window.innerHeight - last.clientY)),
          behavior: 'instant',
        })
      }
      cleanupFrame = requestAnimationFrame(tick)
    }

    const lastPointRef = { current: null as { clientX: number; clientY: number } | null }

    const onPointerMove = (event: PointerEvent) => {
      const session = sessionRef.current
      if (!session || event.pointerId !== session.pointerId) return
      lastPointRef.current = { clientX: event.clientX, clientY: event.clientY }

      if (!session.started) {
        const moved =
          Math.abs(event.clientX - session.startX) + Math.abs(event.clientY - session.startY)
        if (moved < DRAG_THRESHOLD_PX) return
        session.started = true
        document.body.classList.add('vb-dragging')
        session.sourceElement.classList.add('vb-drag-source')
        document.body.appendChild(session.ghost)
        cancelAnimationFrame(cleanupFrame)
        cleanupFrame = requestAnimationFrame(tick)
      }

      const scale = 0.55
      session.ghost.style.left = `${event.clientX - session.offsetX}px`
      session.ghost.style.top = `${event.clientY - session.offsetY}px`
      session.ghost.style.width = `${session.sourceElement.getBoundingClientRect().width * (1 / scale)}px`
      session.ghost.style.transform = `scale(${scale})`

      paintIndicator(computeIntent(event.clientX, event.clientY))
    }

    const onPointerUp = (event: PointerEvent) => {
      const session = sessionRef.current
      if (!session || event.pointerId !== session.pointerId) return

      if (!session.started) {
        sessionRef.current = null
        handlersRef.current.onSelect(session.sourceId)
        return
      }

      const intent = computeIntent(event.clientX, event.clientY)
      detach()
      cancelAnimationFrame(cleanupFrame)
      lastPointRef.current = null
      if (intent) handlersRef.current.onIntent(intent)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && sessionRef.current) {
        detach()
        cancelAnimationFrame(cleanupFrame)
      }
    }

    container.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('keydown', onKeyDown)

    return () => {
      container.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('keydown', onKeyDown)
      detach()
      cancelAnimationFrame(cleanupFrame)
    }
  }, [active, containerRef, detach])
}
