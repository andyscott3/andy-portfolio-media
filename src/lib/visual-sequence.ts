/**
 * Shared visual-sequence model.
 *
 * Layout lives on the existing ordered arrays (project gallery now, page
 * layouts later) as flat placements carrying optional pairing hints and a
 * relative scale. Rows are derived, never stored, which keeps Payload array
 * semantics, validators, and visitor-side flattening intact.
 *
 * Grouping rule (deterministic): a placement marked `right` immediately
 * following a placement marked `left` forms a two-up row. Anything else is a
 * single-item row. Stray marks are ignored by the renderer and cleaned up by
 * `normalizeSequence`.
 */

export type PairSlot = 'left' | 'right'

export type SequencePlacement = {
  /** Stable Payload array-row id. Doubles as the admin↔preview placement id. */
  id: string | number
  pairSlot?: PairSlot | null
  /** Fraction of its zone the item fills. 1 = fill the zone. */
  scale?: number | null
}

type DefaultDriftPlacement = SequencePlacement & {
  verticalOffset?: number | null
}

export type SequenceRow<T extends SequencePlacement> =
  | { type: 'single'; item: T }
  | { type: 'pair'; left: T; right: T }

export const SCALE_LIMITS = { min: 0.3, max: 1, step: 0.01 } as const

const DEFAULT_SCALE = 1

export function clampScale(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return DEFAULT_SCALE
  return Math.min(SCALE_LIMITS.max, Math.max(SCALE_LIMITS.min, numeric))
}

export function formatScale(value: unknown): string {
  return `${Math.round(clampScale(value) * 100)}%`
}

/** Derive display rows from the flat placement sequence. */
export function deriveRows<T extends SequencePlacement>(items: readonly T[]): SequenceRow<T>[] {
  const rows: SequenceRow<T>[] = []
  let index = 0

  while (index < items.length) {
    const item = items[index]
    const next = items[index + 1]

    if (item?.pairSlot === 'left' && next?.pairSlot === 'right') {
      rows.push({ type: 'pair', left: item, right: next })
      index += 2
      continue
    }

    rows.push({ type: 'single', item })
    index += 1
  }

  return rows
}

/**
 * Give an uncurated gallery a stable editorial Drift composition. This is
 * deliberately deterministic rather than truly random so hydration, layout
 * transitions, and return visits never reshuffle the photographs.
 *
 * The rhythm repeats one restrained single followed by three staggered pairs.
 * A gallery with hand-authored placement data never calls this fallback.
 */
export function deriveDefaultDriftSequence<T extends DefaultDriftPlacement>(
  items: readonly T[],
): T[] {
  const singleScales = [0.66, 0.58, 0.72, 0.62]
  const leftScales = [0.84, 0.98, 0.74, 0.9]
  const rightScales = [0.98, 0.76, 0.9, 0.82]
  const leftOffsets = [0, 34, -18, 22]
  const rightOffsets = [28, -12, 34, -20]
  const sequence: T[] = []
  let itemIndex = 0
  let rowIndex = 0

  while (itemIndex < items.length) {
    const patternIndex = rowIndex % singleScales.length
    const remaining = items.length - itemIndex
    // Do not strand the last two photographs as back-to-back singles.
    const singleRow = remaining === 1 || (rowIndex % 4 === 0 && remaining !== 2)

    if (singleRow) {
      sequence.push({
        ...items[itemIndex],
        pairSlot: null,
        scale: singleScales[patternIndex],
        verticalOffset: 0,
      })
      itemIndex += 1
      rowIndex += 1
      continue
    }

    sequence.push({
      ...items[itemIndex],
      pairSlot: 'left',
      scale: leftScales[patternIndex],
      verticalOffset: leftOffsets[patternIndex],
    })
    sequence.push({
      ...items[itemIndex + 1],
      pairSlot: 'right',
      scale: rightScales[patternIndex],
      verticalOffset: rightOffsets[patternIndex],
    })
    itemIndex += 2
    rowIndex += 1
  }

  return sequence
}

/** Flatten rows back into the plain sequence used by Columns/Row modes. */
export function flattenRows<T extends SequencePlacement>(rows: readonly SequenceRow<T>[]): T[] {
  return rows.flatMap((row) => (row.type === 'pair' ? [row.left, row.right] : [row.item]))
}

function clone<T extends SequencePlacement>(item: T): T {
  return { ...item }
}

function indexOfId(items: readonly SequencePlacement[], id: string | number): number {
  return items.findIndex((item) => String(item.id) === String(id))
}

/**
 * Rewrite `pairSlot` marks so they exactly describe the derived rows.
 * Scales and order are untouched.
 */
export function normalizeSequence<T extends SequencePlacement>(items: readonly T[]): T[] {
  const rows = deriveRows(items)
  const marks = new Map<string, PairSlot>()

  for (const row of rows) {
    if (row.type === 'pair') {
      marks.set(String(row.left.id), 'left')
      marks.set(String(row.right.id), 'right')
    }
  }

  return items.map((item) => {
    const pairSlot = marks.get(String(item.id)) ?? null
    return pairSlot === item.pairSlot || (pairSlot === null && item.pairSlot == null)
      ? item
      : { ...item, pairSlot }
  })
}

/**
 * Swap two placements. Positions (row ids) move; the incoming item inherits
 * the destination slot's pairing role and scale, the displaced item inherits
 * the source's. This auditions a photograph in a slot while preserving the
 * composition — and keeps the pair structure intact, e.g.
 *   [1 L][2 R][3 L][4 R], drag 3 onto 2 → [1 L][3 R][2 L][4 R]
 */
export function swapPlacements<T extends SequencePlacement>(
  items: readonly T[],
  sourceId: string | number,
  targetId: string | number,
): T[] {
  const next = items.map(clone)
  const sourceIndex = indexOfId(next, sourceId)
  const targetIndex = indexOfId(next, targetId)
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return next

  const source = next[sourceIndex]
  const target = next[targetIndex]
  const sourceSlot = { pairSlot: source.pairSlot ?? null, scale: source.scale }
  const targetSlot = { pairSlot: target.pairSlot ?? null, scale: target.scale }

  // Displaced target row moves to the source position, inheriting its slot.
  next[sourceIndex] = { ...target, ...sourceSlot }
  // Incoming source row moves to the target position, inheriting its slot.
  next[targetIndex] = { ...source, ...targetSlot }

  return normalizeSequence(next)
}

/** Move an item next to another item, shifting the sequence. */
export function insertPlacement<T extends SequencePlacement>(
  items: readonly T[],
  sourceId: string | number,
  targetId: string | number,
  position: 'before' | 'after',
): T[] {
  if (String(sourceId) === String(targetId)) return [...items]

  const withoutSource = items.filter((item) => String(item.id) !== String(sourceId))
  let targetIndex = indexOfId(withoutSource, targetId)
  if (targetIndex < 0) return [...items]

  const moved = clone(items[indexOfId(items, sourceId)])
  // An inserted item arrives as a single; keep its scale.
  delete moved.pairSlot

  if (position === 'after') targetIndex += 1
  const next = [...withoutSource.slice(0, targetIndex), moved, ...withoutSource.slice(targetIndex)]

  return normalizeSequence(next)
}

/** Place an item beside another item, forming (or reforming) a two-up row. */
export function createPair<T extends SequencePlacement>(
  items: readonly T[],
  sourceId: string | number,
  targetId: string | number,
  side: 'left' | 'right',
): T[] {
  if (String(sourceId) === String(targetId)) return [...items]

  const withoutSource = items.filter((item) => String(item.id) !== String(sourceId))
  const anchorIndex = indexOfId(withoutSource, targetId)
  if (anchorIndex < 0) return [...items]

  // If the target is currently paired, dissolve only that pair.
  const rows = deriveRows(withoutSource)
  const targetRow = rows.find(
    (candidate) =>
      candidate.type === 'pair' &&
      (String(candidate.left.id) === String(targetId) || String(candidate.right.id) === String(targetId)),
  )
  const dissolvedIds = new Set(
    targetRow?.type === 'pair' ? [String(targetRow.left.id), String(targetRow.right.id)] : [],
  )

  const cleared = withoutSource.map((item) =>
    dissolvedIds.has(String(item.id)) ? { ...item, pairSlot: null } : item,
  )

  const moved = clone(items[indexOfId(items, sourceId)])
  moved.pairSlot = side

  const insertedAt = side === 'left' ? anchorIndex : anchorIndex + 1
  const next = [...cleared.slice(0, insertedAt), moved, ...cleared.slice(insertedAt)]

  // Re-mark the anchor with the opposite slot (its old mark may have been
  // dissolved above, or it was a single).
  const anchor = next[side === 'left' ? insertedAt + 1 : insertedAt - 1]
  if (anchor) anchor.pairSlot = side === 'left' ? 'right' : 'left'

  return normalizeSequence(next)
}

/** Dissolve the two-up row containing the given item. */
export function breakPair<T extends SequencePlacement>(
  items: readonly T[],
  id: string | number,
): T[] {
  const rows = deriveRows(items)
  const row = rows.find(
    (candidate) =>
      candidate.type === 'pair' &&
      (String(candidate.left.id) === String(id) || String(candidate.right.id) === String(id)),
  )
  if (!row || row.type !== 'pair') return [...items]

  return normalizeSequence(
    items.map((item) =>
      String(item.id) === String(row.left.id) || String(item.id) === String(row.right.id)
        ? { ...item, pairSlot: null }
        : item,
    ),
  )
}

/** Move an item to a specific sequence index (tray arrows, add-to-end). */
export function moveToIndex<T extends SequencePlacement>(
  items: readonly T[],
  id: string | number,
  index: number,
): T[] {
  const from = indexOfId(items, id)
  if (from < 0) return [...items]

  const next = items.map(clone)
  const [moved] = next.splice(from, 1)
  const bounded = Math.max(0, Math.min(next.length, index))
  next.splice(bounded, 0, moved)

  return normalizeSequence(next)
}

export function setPlacementScale<T extends SequencePlacement>(
  items: readonly T[],
  id: string | number,
  scale: number,
): T[] {
  return items.map((item) =>
    String(item.id) === String(id) ? { ...item, scale: clampScale(scale) } : item,
  )
}
