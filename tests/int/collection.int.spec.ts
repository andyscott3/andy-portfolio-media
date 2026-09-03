import { describe, expect, it } from 'vitest'

import {
  createDefaultPlacement,
  createDefaultPlacements,
  createPlacementAtFreeSlot,
  EMPTY_COLLECTION,
  isCollectionDocument,
  isPristinePlacementSet,
  normalizePlacementStack,
  normalizeCollectionDocument,
  reindexPlacementStack,
} from '@/lib/collection-types'
import type { CollectionAsset } from '@/lib/collection-types'
import {
  createStoredZip,
  drawMoodboardBrand,
  getMoodboardBrandColor,
  MOODBOARD_BRAND_TEXT,
  sanitizedFilename,
} from '@/lib/image-export'
import { splitIntoBalancedColumns } from '@/lib/layout-columns'

const asset: CollectionAsset = {
  mediaId: '42',
  url: '/api/media/file/photo.jpg',
  alt: 'An athlete in motion',
  filename: 'Final Select (02).TIFF',
  projectTitle: 'Major League Soccer / 2026',
  projectSlug: 'major-league-soccer-2026',
  width: 6000,
  height: 4000,
}

describe('collection document', () => {
  it('splits dense gallery previews into balanced contiguous columns', () => {
    expect(splitIntoBalancedColumns(Array.from({ length: 8 }, (_, index) => index + 1), 4))
      .toEqual([[1, 2], [3, 4], [5, 6], [7, 8]])
    expect(splitIntoBalancedColumns(Array.from({ length: 18 }, (_, index) => index + 1), 4)
      .map((column) => column.length))
      .toEqual([5, 5, 4, 4])
  })

  it('packs weighted gallery items into the currently shortest column', () => {
    const items = [
      { id: 'portrait', height: 3 },
      { id: 'landscape-1', height: 1 },
      { id: 'landscape-2', height: 1 },
      { id: 'landscape-3', height: 1 },
    ]

    expect(splitIntoBalancedColumns(items, 2, (item) => item.height)
      .map((column) => column.map((item) => item.id)))
      .toEqual([['portrait'], ['landscape-1', 'landscape-2', 'landscape-3']])
  })

  it('accepts the current version and rejects unknown versions', () => {
    expect(isCollectionDocument(EMPTY_COLLECTION)).toBe(true)
    expect(isCollectionDocument({ ...EMPTY_COLLECTION, version: 2 })).toBe(false)
  })

  it('creates aspect-correct deterministic placements', () => {
    const placement = createDefaultPlacement(asset, 2)
    expect(placement.assetId).toBe('42')
    expect(placement.height / placement.width).toBeCloseTo(2 / 3)
    expect(placement.x).toBeGreaterThan(0)
    expect(placement.y).toBeGreaterThan(0)
    expect(placement.rotation).toBe(0)
  })

  it.each([1, 2, 3, 5, 8])('lays out %i assets in bounds without overlap', (count) => {
    const assets = Array.from({ length: count }, (_, index) => ({
      ...asset,
      mediaId: String(index),
      width: index % 2 === 0 ? 2400 : 4000,
      height: index % 2 === 0 ? 3600 : 2600,
    }))
    const placements = createDefaultPlacements(assets)
    expect(placements).toHaveLength(count)
    expect(createDefaultPlacements(assets).map((placement) => [placement.x, placement.y, placement.width, placement.height]))
      .toEqual(placements.map((placement) => [placement.x, placement.y, placement.width, placement.height]))
    placements.forEach((placement) => {
      expect(placement.x - placement.width / 2).toBeGreaterThanOrEqual(100)
      expect(placement.x + placement.width / 2).toBeLessThanOrEqual(1500)
      expect(placement.y - placement.height / 2).toBeGreaterThanOrEqual(90)
      expect(placement.y + placement.height / 2).toBeLessThanOrEqual(755)
      expect(placement.height / placement.width).toBeCloseTo(
        assets.find((item) => item.mediaId === placement.assetId)!.height /
          assets.find((item) => item.mediaId === placement.assetId)!.width,
      )
    })
    for (let index = 0; index < placements.length; index += 1) {
      for (let other = index + 1; other < placements.length; other += 1) {
        const first = placements[index]
        const second = placements[other]
        expect(
          Math.abs(first.x - second.x) * 2 >= first.width + second.width + 28 ||
            Math.abs(first.y - second.y) * 2 >= first.height + second.height + 28,
        ).toBe(true)
      }
    }
  })

  it('reflows only a pristine board and finds a free slot after manual edits', () => {
    const assets = [asset, { ...asset, mediaId: '43', width: 2400, height: 3600 }]
    const pristine = createDefaultPlacements(assets)
    expect(isPristinePlacementSet(assets, pristine)).toBe(true)
    expect(isPristinePlacementSet(assets, pristine.map((placement) => ({ ...placement, x: placement.x + 7 }))))
      .toBe(false)
    const added = createPlacementAtFreeSlot(
      { ...asset, mediaId: '44', width: 2400, height: 3600 },
      2,
      pristine.map((placement) => ({ ...placement, x: placement.x + 7 })),
      3,
    )
    expect(added.x - added.width / 2).toBeGreaterThanOrEqual(100)
    expect(added.y + added.height / 2).toBeLessThanOrEqual(755)
  })

  it('neutralizes legacy rotation values without dropping saved assets', () => {
    const legacyPlacement = { ...createDefaultPlacement(asset, 0), rotation: -7 }
    const normalized = normalizeCollectionDocument({
      ...EMPTY_COLLECTION,
      assets: [asset],
      placements: [legacyPlacement],
    })
    expect(normalized.assets).toEqual([asset])
    expect(normalized.placements[0].rotation).toBe(0)
  })

  it('compacts legacy and intentional stack order to non-negative layers', () => {
    const back = { ...createDefaultPlacement(asset, 0), id: 'back', z: -12 }
    const front = { ...createDefaultPlacement(asset, 1), id: 'front', z: 8 }
    const normalized = normalizePlacementStack([front, back])
    expect(normalized.map((placement) => [placement.id, placement.z])).toEqual([
      ['back', 0],
      ['front', 1],
    ])
    const normalizedDocument = normalizeCollectionDocument({
      ...EMPTY_COLLECTION,
      assets: [asset],
      placements: [front, back],
    })
    expect(normalizedDocument.placements.map((placement) => placement.z)).toEqual([0, 1])

    const sentToBack = reindexPlacementStack([front, back])
    expect(sentToBack.map((placement) => placement.z)).toEqual([0, 1])
  })
})

describe('collection exports', () => {
  it('uses the site logo text and a contrasting charcoal-board color', () => {
    expect(MOODBOARD_BRAND_TEXT).toBe('Andy J. Scott')
    expect(getMoodboardBrandColor('charcoal')).toBe('#ffffff')
    expect(getMoodboardBrandColor('white')).toBe('#111111')
  })

  it('draws the logo at the bottom center of the exported board', () => {
    const labels: Array<[string, number, number]> = []
    const context = {
      fillText: (text: string, x: number, y: number) => labels.push([text, x, y]),
      restore: (): void => undefined,
      save: (): void => undefined,
    } as unknown as CanvasRenderingContext2D
    drawMoodboardBrand(context, 'white', 3200, 1800)
    expect(labels).toEqual([['Andy J. Scott', 1600, 1740]])
  })

  it('creates safe, ordered JPEG filenames', () => {
    expect(sanitizedFilename(asset, 1)).toBe(
      '02-major-league-soccer-2026-final-select-02.jpg',
    )
  })

  it('creates a valid store-only ZIP envelope', async () => {
    const zip = createStoredZip([
      { name: 'image.jpg', bytes: new Uint8Array([1, 2, 3, 4]) },
    ])
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(zip)
    })
    const bytes = new Uint8Array(buffer)
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04])
    expect(Array.from(bytes.slice(-22, -18))).toEqual([0x50, 0x4b, 0x05, 0x06])
  })
})
