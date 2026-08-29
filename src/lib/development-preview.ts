/**
 * Development-only data amplification for visual stress testing.
 *
 * This deliberately repeats references to existing records rather than
 * creating new media or Payload documents. The `NODE_ENV` guard is evaluated
 * by Next at build time, so production renders always receive the original
 * collection of records.
 */
// Off by default: the demo should show real images. Set
// ENABLE_DEV_AMPLIFY=true to re-enable layout stress-testing (duplicated
// records + fixture covers) in development.
export const DEVELOPMENT_PREVIEW_ENABLED =
  process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_AMPLIFY === 'true'

type DevelopmentPreviewCoverRecord = {
  coverUrl?: string | null
  coverAlt: string
  width: number
  height: number
}

const HORIZONTAL_PREVIEW_COVERS = [
  {
    coverUrl: '/api/media/file/02-fender.jpg',
    coverAlt: 'Fender campaign landscape preview',
    width: 750,
    height: 500,
  },
  {
    coverUrl: '/api/media/file/03-bmw-next-100.jpg',
    coverAlt: 'BMW The Next 100 campaign landscape preview',
    width: 750,
    height: 563,
  },
] as const

export function amplifyForDevelopment<T>(
  records: readonly T[],
  targetCount: number,
  clone: (record: T, renderIndex: number) => T,
): T[] {
  if (!DEVELOPMENT_PREVIEW_ENABLED || records.length === 0 || records.length >= targetCount) {
    return [...records]
  }

  return Array.from({ length: targetCount }, (_, renderIndex) => {
    const record = records[renderIndex % records.length]
    return renderIndex < records.length ? record : clone(record, renderIndex)
  })
}

/**
 * Build a dense home/index preview in visual lanes rather than source-sized
 * runs. Each lane advances through the complete source set with a different
 * phase, so adjacent Columns lanes do not form identical horizontal bands.
 * The first occurrence of every source record remains the original record;
 * only later occurrences receive deterministic preview render IDs.
 */
export function amplifyForDevelopmentLanes<T>(
  records: readonly T[],
  targetCount: number,
  clone: (record: T, renderIndex: number) => T,
  columnCount = 4,
): T[] {
  if (!DEVELOPMENT_PREVIEW_ENABLED || records.length === 0 || records.length >= targetCount) {
    return [...records]
  }

  const count = Math.max(1, Math.min(Math.round(columnCount), targetCount))
  const baseSize = Math.floor(targetCount / count)
  const remainder = targetCount % count
  const laneSizes = Array.from({ length: count }, (_, laneIndex) =>
    baseSize + (laneIndex < remainder ? 1 : 0),
  )
  const occurrences = Array.from({ length: records.length }, () => 0)
  const output: T[] = []
  let renderIndex = 0

  laneSizes.forEach((laneSize, laneIndex) => {
    for (let rowIndex = 0; rowIndex < laneSize; rowIndex += 1) {
      const sourceIndex = (laneIndex + rowIndex) % records.length
      const occurrence = occurrences[sourceIndex]
      occurrences[sourceIndex] += 1
      const source = records[sourceIndex]
      output.push(occurrence === 0 ? source : clone(source, renderIndex))
      renderIndex += 1
    }
  })

  return output
}

export function developmentRenderId(prefix: string, sourceId: string | number, renderIndex: number) {
  return `${prefix}-${String(sourceId)}-preview-${renderIndex}`
}

/**
 * Interleave known landscape fixtures into the amplified development cards so
 * dense layout previews exercise mixed aspect ratios. The production records
 * and their real media references are never changed.
 */
export function applyDevelopmentPreviewCovers<T extends DevelopmentPreviewCoverRecord>(
  records: readonly T[],
): T[] {
  if (!DEVELOPMENT_PREVIEW_ENABLED) return [...records]

  return records.map((record, index) => {
    if (index % 3 !== 1) return record
    const cover = HORIZONTAL_PREVIEW_COVERS[Math.floor(index / 3) % HORIZONTAL_PREVIEW_COVERS.length]
    return { ...record, ...cover }
  })
}
