export type LayoutViewportRect = {
  top: number
  height: number
}

export function shouldAnchorLayoutTransition(
  scrollY: number,
  viewportHeight: number,
) {
  const nearTopThreshold = Math.min(160, Math.max(0, viewportHeight) * 0.25)
  return Math.max(0, scrollY) > nearTopThreshold
}

export function selectViewportAnchor<T>(
  items: readonly T[],
  getRect: (item: T) => LayoutViewportRect | null,
  viewportHeight: number,
): T | null {
  const visible = items.filter((item) => {
    const rect = getRect(item)
    return rect ? rect.top + rect.height > 0 && rect.top < viewportHeight : false
  })
  const candidates = visible.length > 0 ? visible : items
  const viewportCenter = viewportHeight / 2

  return candidates.reduce<T | null>((closest, item) => {
    const rect = getRect(item)
    if (!rect) return closest
    if (!closest) return item
    const closestRect = getRect(closest)
    if (!closestRect) return item
    const distance = Math.abs(rect.top + rect.height / 2 - viewportCenter)
    const closestDistance = Math.abs(
      closestRect.top + closestRect.height / 2 - viewportCenter,
    )
    return distance < closestDistance ? item : closest
  }, null)
}

export function calculateAnchoredScroll({
  anchorViewportTop,
  scrollHeight,
  targetDocumentTop,
  viewportHeight,
}: {
  anchorViewportTop: number
  scrollHeight: number
  targetDocumentTop: number
  viewportHeight: number
}) {
  const maxScroll = Math.max(0, scrollHeight - viewportHeight)
  return Math.min(maxScroll, Math.max(0, targetDocumentTop - anchorViewportTop))
}

export function isNearViewport(
  rect: LayoutViewportRect,
  viewportHeight: number,
  buffer = viewportHeight,
) {
  return rect.top + rect.height >= -buffer && rect.top <= viewportHeight + buffer
}
