import { describe, expect, it } from 'vitest'

import {
  calculateAnchoredScroll,
  isNearViewport,
  selectViewportAnchor,
  shouldAnchorLayoutTransition,
} from '@/lib/layout-transition'

describe('layout transition viewport anchoring', () => {
  it('anchors the visible item closest to the viewport center', () => {
    const items = [
      { id: 'above', top: -500, height: 200 },
      { id: 'top', top: 40, height: 200 },
      { id: 'center', top: 380, height: 200 },
      { id: 'bottom', top: 820, height: 200 },
    ]

    expect(selectViewportAnchor(items, (item) => item, 1000)?.id).toBe('center')
  })

  it('clamps the invisible scroll rebase to the new document', () => {
    expect(calculateAnchoredScroll({
      anchorViewportTop: 400,
      scrollHeight: 5000,
      targetDocumentTop: 3200,
      viewportHeight: 1000,
    })).toBe(2800)
    expect(calculateAnchoredScroll({
      anchorViewportTop: 400,
      scrollHeight: 3000,
      targetDocumentTop: 3200,
      viewportHeight: 1000,
    })).toBe(2000)
  })

  it('keeps near-top layout switches at the top and anchors deeper switches', () => {
    expect(shouldAnchorLayoutTransition(0, 844)).toBe(false)
    expect(shouldAnchorLayoutTransition(96, 390)).toBe(false)
    expect(shouldAnchorLayoutTransition(98, 390)).toBe(true)
    expect(shouldAnchorLayoutTransition(161, 844)).toBe(true)
  })

  it('limits animation work to items near either side of the viewport', () => {
    expect(isNearViewport({ top: 1500, height: 200 }, 1000)).toBe(true)
    expect(isNearViewport({ top: 2200, height: 200 }, 1000)).toBe(false)
  })
})
