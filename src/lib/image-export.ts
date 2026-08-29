import type { CollectionAsset, CollectionBackground, MoodboardPlacement } from './collection-types'
import { COLLECTION_BACKGROUNDS, normalizePlacementStack } from './collection-types'

type ZipFile = { name: string; bytes: Uint8Array }

export const MOODBOARD_BRAND_TEXT = 'Andy J. Scott'

export function getMoodboardBrandColor(background: CollectionBackground) {
  return background === 'charcoal' ? '#ffffff' : '#111111'
}

export function drawMoodboardBrand(
  context: CanvasRenderingContext2D,
  background: CollectionBackground,
  width: number,
  height: number,
) {
  const scale = width / 1600
  context.save()
  context.fillStyle = getMoodboardBrandColor(background)
  context.font = `400 ${48 * scale}px "Cormorant", Georgia, serif`
  context.textAlign = 'center'
  context.textBaseline = 'bottom'
  context.fillText(MOODBOARD_BRAND_TEXT, width / 2, height - 30 * scale)
  context.restore()
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not create the image.'))),
      'image/jpeg',
      quality,
    )
  })
}

async function loadBitmap(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load image (${response.status}).`)
  return createImageBitmap(await response.blob())
}

export function sanitizedFilename(asset: CollectionAsset, index: number) {
  const source = `${asset.projectTitle}-${asset.filename.replace(/\.[^.]+$/, '')}`
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 90)
  return `${String(index + 1).padStart(2, '0')}-${source || `image-${index + 1}`}.jpg`
}

export async function resizedJpeg(asset: CollectionAsset, maxEdge = 2000, quality = 0.85) {
  const bitmap = await loadBitmap(asset.url)
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas rendering is unavailable.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await canvasBlob(canvas, quality)
  } finally {
    bitmap.close()
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

let crcTable: Uint32Array | undefined
function crc32(bytes: Uint8Array) {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    return value >>> 0
  })
  let value = 0xffffffff
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function littleEndian(...values: Array<[number, number]>) {
  const size = values.reduce((total, [, bytes]) => total + bytes, 0)
  const result = new Uint8Array(size)
  const view = new DataView(result.buffer)
  let offset = 0
  for (const [value, bytes] of values) {
    if (bytes === 2) view.setUint16(offset, value, true)
    else view.setUint32(offset, value, true)
    offset += bytes
  }
  return result
}

export function createStoredZip(files: ZipFile[]) {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const file of files) {
    const name = encoder.encode(file.name)
    const crc = crc32(file.bytes)
    const local = littleEndian(
      [0x04034b50, 4], [20, 2], [0x0800, 2], [0, 2], [0, 2], [0, 2],
      [crc, 4], [file.bytes.length, 4], [file.bytes.length, 4], [name.length, 2], [0, 2],
    )
    localParts.push(local, name, file.bytes)
    const central = littleEndian(
      [0x02014b50, 4], [20, 2], [20, 2], [0x0800, 2], [0, 2], [0, 2], [0, 2],
      [crc, 4], [file.bytes.length, 4], [file.bytes.length, 4], [name.length, 2], [0, 2],
      [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4],
    )
    centralParts.push(central, name)
    offset += local.length + name.length + file.bytes.length
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0)
  const end = littleEndian(
    [0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2],
    [centralSize, 4], [offset, 4], [0, 2],
  )
  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' })
}

function contain(bitmap: ImageBitmap, x: number, y: number, width: number, height: number) {
  const scale = Math.min(width / bitmap.width, height / bitmap.height)
  const drawWidth = bitmap.width * scale
  const drawHeight = bitmap.height * scale
  return { x: x + (width - drawWidth) / 2, y: y + (height - drawHeight) / 2, width: drawWidth, height: drawHeight }
}

export async function renderContactSheet(assets: CollectionAsset[], background: CollectionBackground) {
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas rendering is unavailable.')
  context.fillStyle = COLLECTION_BACKGROUNDS[background]
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (assets.length === 0) return canvasBlob(canvas, 0.9)

  const padding = 64
  const gap = 28
  const columns = Math.ceil(Math.sqrt(assets.length * (16 / 9)))
  const rows = Math.ceil(assets.length / columns)
  const cellWidth = (canvas.width - padding * 2 - gap * (columns - 1)) / columns
  const cellHeight = (canvas.height - padding * 2 - gap * (rows - 1)) / rows

  for (let index = 0; index < assets.length; index += 1) {
    const bitmap = await loadBitmap(assets[index].url)
    try {
      const column = index % columns
      const row = Math.floor(index / columns)
      const box = contain(bitmap, padding + column * (cellWidth + gap), padding + row * (cellHeight + gap), cellWidth, cellHeight)
      context.drawImage(bitmap, box.x, box.y, box.width, box.height)
    } finally {
      bitmap.close()
    }
  }
  return canvasBlob(canvas, 0.9)
}

export async function renderMoodboard(
  assets: CollectionAsset[],
  placements: MoodboardPlacement[],
  background: CollectionBackground,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 3200
  canvas.height = 1800
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas rendering is unavailable.')
  context.fillStyle = COLLECTION_BACKGROUNDS[background]
  context.fillRect(0, 0, canvas.width, canvas.height)
  const assetMap = new Map(assets.map((asset) => [asset.mediaId, asset]))

  for (const placement of normalizePlacementStack(placements)) {
    const asset = assetMap.get(placement.assetId)
    if (!asset) continue
    const bitmap = await loadBitmap(asset.url)
    try {
      const scale = 2
      context.save()
      context.translate(placement.x * scale, placement.y * scale)
      context.drawImage(bitmap, (-placement.width * scale) / 2, (-placement.height * scale) / 2, placement.width * scale, placement.height * scale)
      context.restore()
    } finally {
      bitmap.close()
    }
  }
  drawMoodboardBrand(context, background, canvas.width, canvas.height)
  return canvasBlob(canvas, 0.9)
}
