export const COLLECTION_VERSION = 1 as const

export const MOODBOARD_BOARD_WIDTH = 1600
export const MOODBOARD_BOARD_HEIGHT = 900

export const COLLECTION_BACKGROUNDS = {
  white: '#ffffff',
  charcoal: '#252525',
  warmGray: '#d8d4cc',
  sand: '#d9c5a7',
} as const

export type CollectionBackground = keyof typeof COLLECTION_BACKGROUNDS

export type CollectionAsset = {
  mediaId: string
  url: string
  alt: string
  filename: string
  projectTitle: string
  projectSlug: string
  width: number
  height: number
}

export type MoodboardPlacement = {
  id: string
  assetId: string
  x: number
  y: number
  width: number
  height: number
  /**
   * Retained for IndexedDB compatibility with the first moodboard version.
   * Moodboards are intentionally always rendered without rotation now.
   */
  rotation: number
  z: number
}

export type CollectionDocument = {
  version: typeof COLLECTION_VERSION
  assets: CollectionAsset[]
  placements: MoodboardPlacement[]
  background: CollectionBackground
}

export const EMPTY_COLLECTION: CollectionDocument = {
  version: COLLECTION_VERSION,
  assets: [],
  placements: [],
  background: 'white',
}

const LAYOUT_CONTENT_LEFT = 100
const LAYOUT_CONTENT_RIGHT = MOODBOARD_BOARD_WIDTH - 100
const LAYOUT_CONTENT_TOP = 90
const LAYOUT_CONTENT_BOTTOM = 755
const LAYOUT_COLUMN_GUTTER = 48
const LAYOUT_ROW_GUTTER = 42
const PLACEMENT_COLLISION_GUTTER = 14

type LayoutSlot = {
  x: number
  y: number
  maxWidth: number
  maxHeight: number
}

type PlacementRect = Pick<MoodboardPlacement, 'x' | 'y' | 'width' | 'height'>

function layoutDimensions(count: number) {
  const safeCount = Math.max(1, count)
  const columns = safeCount === 1 ? 1 : safeCount === 2 ? 2 : safeCount <= 6 ? 3 : 4
  const rows = Math.ceil(safeCount / columns)
  const contentWidth = LAYOUT_CONTENT_RIGHT - LAYOUT_CONTENT_LEFT
  const contentHeight = LAYOUT_CONTENT_BOTTOM - LAYOUT_CONTENT_TOP
  const cellWidth = (contentWidth - (columns - 1) * LAYOUT_COLUMN_GUTTER) / columns
  const cellHeight = (contentHeight - (rows - 1) * LAYOUT_ROW_GUTTER) / rows
  const maxWidth = safeCount === 1
    ? 620
    : safeCount === 2
      ? 520
      : safeCount === 3
        ? 420
        : safeCount <= 6
          ? 360
          : 310
  const maxHeight = safeCount === 1
    ? 500
    : safeCount === 2
      ? 430
      : safeCount === 3
        ? 340
        : 300

  return {
    columns,
    rows,
    maxWidth: Math.min(maxWidth, cellWidth),
    maxHeight: Math.min(maxHeight, cellHeight),
  }
}

function getLayoutSlots(count: number): LayoutSlot[] {
  const safeCount = Math.max(1, count)
  const { columns, rows, maxWidth, maxHeight } = layoutDimensions(safeCount)
  const contentHeight = LAYOUT_CONTENT_BOTTOM - LAYOUT_CONTENT_TOP
  const totalHeight = rows * maxHeight + (rows - 1) * LAYOUT_ROW_GUTTER
  const firstTop = LAYOUT_CONTENT_TOP + Math.max(0, (contentHeight - totalHeight) / 2)
  const slots: LayoutSlot[] = []

  for (let row = 0; row < rows; row += 1) {
    const rowCount = Math.min(columns, safeCount - row * columns)
    const rowWidth = rowCount * maxWidth + (rowCount - 1) * LAYOUT_COLUMN_GUTTER
    const firstLeft = (MOODBOARD_BOARD_WIDTH - rowWidth) / 2
    for (let column = 0; column < rowCount; column += 1) {
      slots.push({
        x: firstLeft + column * (maxWidth + LAYOUT_COLUMN_GUTTER) + maxWidth / 2,
        y: firstTop + row * (maxHeight + LAYOUT_ROW_GUTTER) + maxHeight / 2,
        maxWidth,
        maxHeight,
      })
    }
  }

  return slots
}

function getFallbackSlots(maxWidth: number, maxHeight: number): LayoutSlot[] {
  const columns = 4
  const rows = 3
  const fallbackColumnGutter = 36
  const fallbackRowGutter = 36
  const width = Math.min(
    maxWidth,
    (LAYOUT_CONTENT_RIGHT - LAYOUT_CONTENT_LEFT - (columns - 1) * fallbackColumnGutter) / columns,
  )
  const height = Math.min(
    maxHeight,
    (LAYOUT_CONTENT_BOTTOM - LAYOUT_CONTENT_TOP - (rows - 1) * fallbackRowGutter) / rows,
  )
  const totalHeight = rows * height + (rows - 1) * fallbackRowGutter
  const firstTop = LAYOUT_CONTENT_TOP + Math.max(0, (LAYOUT_CONTENT_BOTTOM - LAYOUT_CONTENT_TOP - totalHeight) / 2)
  const slots: LayoutSlot[] = []

  for (let row = 0; row < rows; row += 1) {
    const rowWidth = columns * width + (columns - 1) * fallbackColumnGutter
    const firstLeft = (MOODBOARD_BOARD_WIDTH - rowWidth) / 2
    for (let column = 0; column < columns; column += 1) {
      slots.push({
        x: firstLeft + column * (width + fallbackColumnGutter) + width / 2,
        y: firstTop + row * (height + fallbackRowGutter) + height / 2,
        maxWidth: width,
        maxHeight: height,
      })
    }
  }

  return slots
}

function assetAspect(asset: CollectionAsset): number {
  return Math.max(1, asset.width) / Math.max(1, asset.height)
}

function fitAsset(asset: CollectionAsset, maxWidth: number, maxHeight: number, scale = 1) {
  const aspect = assetAspect(asset)
  const width = Math.min(maxWidth * scale, maxHeight * scale * aspect)
  return {
    width,
    height: width / aspect,
  }
}

function placementFromSlot(
  asset: CollectionAsset,
  index: number,
  slot: LayoutSlot,
  id = `${asset.mediaId}-${Date.now()}-${index}`,
  scale = 1,
): MoodboardPlacement {
  const { width, height } = fitAsset(asset, slot.maxWidth, slot.maxHeight, scale)
  return {
    id,
    assetId: asset.mediaId,
    x: slot.x,
    y: slot.y,
    width,
    height,
    rotation: 0,
    z: index,
  }
}

export function createDefaultPlacement(
  asset: CollectionAsset,
  index: number,
  collectionSize = index + 1,
): MoodboardPlacement {
  const slots = getLayoutSlots(Math.max(collectionSize, index + 1))
  const slot = slots[Math.min(Math.max(index, 0), slots.length - 1)]
  return placementFromSlot(asset, index, slot)
}

export function createDefaultPlacements(
  assets: CollectionAsset[],
  existing: MoodboardPlacement[] = [],
): MoodboardPlacement[] {
  const existingByAsset = new Map(existing.map((placement) => [placement.assetId, placement]))
  return assets.map((asset, index) => {
    const placement = createDefaultPlacement(asset, index, assets.length)
    const previous = existingByAsset.get(asset.mediaId)
    return previous ? { ...placement, id: previous.id } : placement
  })
}

function fitsLayoutBounds(placement: PlacementRect): boolean {
  return (
    placement.x - placement.width / 2 >= LAYOUT_CONTENT_LEFT &&
    placement.x + placement.width / 2 <= LAYOUT_CONTENT_RIGHT &&
    placement.y - placement.height / 2 >= LAYOUT_CONTENT_TOP &&
    placement.y + placement.height / 2 <= LAYOUT_CONTENT_BOTTOM
  )
}

function overlaps(a: PlacementRect, b: PlacementRect): boolean {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width + PLACEMENT_COLLISION_GUTTER * 2 &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height + PLACEMENT_COLLISION_GUTTER * 2
  )
}

export function createPlacementAtFreeSlot(
  asset: CollectionAsset,
  index: number,
  existing: MoodboardPlacement[],
  collectionSize = existing.length + 1,
): MoodboardPlacement {
  const safeCount = Math.max(collectionSize, existing.length + 1, index + 1)
  const dimensions = layoutDimensions(safeCount)
  const slots = [...getLayoutSlots(safeCount), ...getFallbackSlots(dimensions.maxWidth, dimensions.maxHeight)]
  const preferred = Math.min(Math.max(index, 0), slots.length - 1)
  const order = [preferred, ...slots.map((_, slotIndex) => slotIndex).filter((slotIndex) => slotIndex !== preferred)]
  const scales = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44]

  for (const scale of scales) {
    for (const slotIndex of order) {
      const candidate = placementFromSlot(asset, existing.length, slots[slotIndex], undefined, scale)
      if (fitsLayoutBounds(candidate) && existing.every((placement) => !overlaps(candidate, placement))) {
        return candidate
      }
    }
  }

  return placementFromSlot(asset, existing.length, slots[preferred], undefined, 0.4)
}

function sameGeometry(a: PlacementRect, b: PlacementRect): boolean {
  return [a.x, a.y, a.width, a.height].every((value, index) =>
    Math.abs(value - [b.x, b.y, b.width, b.height][index]) < 0.01,
  )
}

export function isPristinePlacementSet(
  assets: CollectionAsset[],
  placements: MoodboardPlacement[],
): boolean {
  if (assets.length !== placements.length) return assets.length === 0 && placements.length === 0
  const ordered = normalizePlacementStack(placements)
  return assets.every((asset, index) => {
    const placement = ordered[index]
    const expected = createDefaultPlacement(asset, index, assets.length)
    return Boolean(
      placement &&
      placement.assetId === asset.mediaId &&
      placement.z === index &&
      sameGeometry(placement, expected),
    )
  })
}

function createLegacyStaggeredPlacement(asset: CollectionAsset, index: number): MoodboardPlacement {
  const width = Math.min(520, Math.max(260, asset.width * (380 / Math.max(asset.height, asset.width))))
  const height = width * (asset.height / Math.max(asset.width, 1))
  return {
    id: 'legacy',
    assetId: asset.mediaId,
    x: 360 + (index % 4) * 290,
    y: 260 + (index % 3) * 190,
    width,
    height,
    rotation: 0,
    z: index,
  }
}

export function isLegacyStaggeredPlacementSet(
  assets: CollectionAsset[],
  placements: MoodboardPlacement[],
): boolean {
  if (assets.length === 0 || assets.length !== placements.length) return false
  const ordered = normalizePlacementStack(placements)
  return assets.every((asset, index) => {
    const placement = ordered[index]
    return Boolean(
      placement &&
      placement.assetId === asset.mediaId &&
      placement.z === index &&
      sameGeometry(placement, createLegacyStaggeredPlacement(asset, index)),
    )
  })
}

/**
 * Reindex a placement array in the order supplied by the caller. The editor
 * keeps its array in visual back-to-front order, so this is used after an
 * intentional stack operation (for example, sending an image to the back).
 * Keeping every layer at zero or above prevents an image from falling behind
 * the board's background paint.
 */
export function reindexPlacementStack(placements: MoodboardPlacement[]): MoodboardPlacement[] {
  return placements.map((placement, index) => ({
    ...placement,
    z: index,
  }))
}

/**
 * Sanitize persisted placement order while preserving the visible ordering
 * encoded by z. Stable sorting keeps the original array order for ties and
 * the resulting stack is always a compact, non-negative sequence.
 */
export function normalizePlacementStack(placements: MoodboardPlacement[]): MoodboardPlacement[] {
  return reindexPlacementStack(
    [...placements].sort((a, b) => {
      const aZ = Number.isFinite(a.z) ? a.z : 0
      const bZ = Number.isFinite(b.z) ? b.z : 0
      return aZ - bZ
    }),
  )
}

/**
 * Bring documents written by the original moodboard editor forward without
 * throwing away a visitor's collection. The old editor persisted playful
 * rotation values and could leave sparse/negative z layers; both are
 * deliberately neutralized on load and on every subsequent write while the
 * fields remain in the shape for backwards compatibility with IndexedDB
 * documents already in the wild.
 */
export function normalizeCollectionDocument(document: CollectionDocument): CollectionDocument {
  const normalizedPlacements = normalizePlacementStack(document.placements).map((placement) => ({
    ...placement,
    rotation: 0,
  }))
  const placements = isLegacyStaggeredPlacementSet(document.assets, normalizedPlacements)
    ? createDefaultPlacements(document.assets, normalizedPlacements)
    : normalizedPlacements
  return {
    ...document,
    placements,
  }
}

export function isCollectionDocument(value: unknown): value is CollectionDocument {
  if (!value || typeof value !== 'object') return false
  const document = value as Partial<CollectionDocument>
  return (
    document.version === COLLECTION_VERSION &&
    Array.isArray(document.assets) &&
    Array.isArray(document.placements) &&
    typeof document.background === 'string' &&
    document.background in COLLECTION_BACKGROUNDS
  )
}
