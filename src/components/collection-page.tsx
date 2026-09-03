'use client'

import Image from 'next/image'
import Link from 'next/link'
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent } from 'react'
import { type CSSProperties, useEffect, useReducer, useRef, useState } from 'react'

import { useCollection } from './collection-provider'
import type { CollectionAsset, CollectionBackground, MoodboardPlacement } from '@/lib/collection-types'
import {
  COLLECTION_BACKGROUNDS,
  createPlacementAtFreeSlot,
  normalizePlacementStack,
  reindexPlacementStack,
} from '@/lib/collection-types'
import {
  createStoredZip,
  downloadBlob,
  getMoodboardBrandColor,
  MOODBOARD_BRAND_TEXT,
  renderMoodboard,
  resizedJpeg,
  sanitizedFilename,
} from '@/lib/image-export'
import {
  createMoodboardHistoryState,
  moodboardHistoryReducer,
} from '@/lib/moodboard-history'

const BOARD_WIDTH = 1600
const BOARD_HEIGHT = 900

type Gesture = {
  kind: 'drag' | 'resize'
  id: string
  clientX: number
  clientY: number
  before: MoodboardPlacement[]
  placement: MoodboardPlacement
}

type IconName =
  | 'check'
  | 'download'
  | 'plus'
  | 'resize'
  | 'redo'
  | 'trash'
  | 'undo'
  | 'up'
  | 'down'

function Icon({ name }: { name: IconName }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.8,
  }

  return (
    <svg aria-hidden="true" className="moodboard-icon" focusable="false" viewBox="0 0 24 24">
      {name === 'plus' ? <path d="M12 5v14M5 12h14" {...common} /> : null}
      {name === 'resize' ? <path d="M7 7l10 10M7 7v4m0-4h4M17 17v-4m0 4h-4" {...common} /> : null}
      {name === 'check' ? <path d="m5 12.5 4.1 4.1L19 7" {...common} /> : null}
      {name === 'download' ? <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14" {...common} /> : null}
      {name === 'trash' ? <path d="M5 7h14m-9 4v5m4-5v5M9 7V4h6v3m-8 0 1 13h8l1-13" {...common} /> : null}
      {name === 'undo' ? <path d="M9 8H4l4-4M4 8c5.5-3.5 12.5-2 14.5 3.5 1.1 3-.2 6-2.5 8" {...common} /> : null}
      {name === 'redo' ? <path d="M15 8h5l-4-4m4 4c-5.5-3.5-12.5-2-14.5 3.5-1.1 3 .2 6 2.5 8" {...common} /> : null}
      {name === 'up' ? <path d="m6 15 6-6 6 6" {...common} /> : null}
      {name === 'down' ? <path d="m6 9 6 6 6-6" {...common} /> : null}
    </svg>
  )
}

function zeroRotation(placement: MoodboardPlacement): MoodboardPlacement {
  return { ...placement, rotation: 0 }
}

export default function CollectionPage() {
  const {
    clear,
    document,
    hydrated,
    moveAsset,
    removeAsset,
    setBackground,
    setPlacements,
  } = useCollection()
  const [boardState, dispatch] = useReducer(
    moodboardHistoryReducer,
    undefined,
    createMoodboardHistoryState,
  )
  const placements = boardState.placements
  const placementsRef = useRef<MoodboardPlacement[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const gestureRef = useRef<Gesture | null>(null)
  const boardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    placementsRef.current = placements
  }, [placements])

  useEffect(() => {
    if (!hydrated) return
    const normalized = normalizePlacementStack(document.placements).map(zeroRotation)
    const current = placementsRef.current
    const matchesCurrent =
      current.length === normalized.length &&
      current.every((placement, index) =>
        Object.keys(placement).every(
          (key) =>
            placement[key as keyof MoodboardPlacement] ===
            normalized[index][key as keyof MoodboardPlacement],
        ),
      )
    if (!matchesCurrent) {
      placementsRef.current = normalized
      dispatch({ type: 'hydrate', placements: normalized })
    }
  }, [document.placements, hydrated])

  function commit(next: MoodboardPlacement[]) {
    const normalized = reindexPlacementStack(next.map(zeroRotation))
    dispatch({ type: 'commit', placements: normalized })
    placementsRef.current = normalized
    setPlacements(normalized)
  }

  function undo() {
    const previous = boardState.past[boardState.past.length - 1]
    if (!previous) return
    const normalized = reindexPlacementStack(previous.map(zeroRotation))
    dispatch({ type: 'undo' })
    placementsRef.current = normalized
    setPlacements(normalized)
  }

  function redo() {
    const next = boardState.future[boardState.future.length - 1]
    if (!next) return
    const normalized = reindexPlacementStack(next.map(zeroRotation))
    dispatch({ type: 'redo' })
    placementsRef.current = normalized
    setPlacements(normalized)
  }

  function beginGesture(
    event: ReactPointerEvent<HTMLElement>,
    placement: MoodboardPlacement,
    kind: Gesture['kind'],
  ) {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setSelectedId(placement.id)
    gestureRef.current = {
      kind,
      id: placement.id,
      clientX: event.clientX,
      clientY: event.clientY,
      before: placementsRef.current,
      placement: zeroRotation(placement),
    }
  }

  function moveGesture(event: ReactPointerEvent<HTMLElement>) {
    const gesture = gestureRef.current
    const board = boardRef.current
    if (!gesture || !board) return
    const scale = BOARD_WIDTH / Math.max(board.getBoundingClientRect().width, 1)
    const dx = (event.clientX - gesture.clientX) * scale
    const dy = (event.clientY - gesture.clientY) * scale
    const next = placementsRef.current.map((placement) => {
      if (placement.id !== gesture.id) return placement
      if (gesture.kind === 'drag') {
        return zeroRotation({
          ...placement,
          x: Math.max(0, Math.min(BOARD_WIDTH, gesture.placement.x + dx)),
          y: Math.max(0, Math.min(BOARD_HEIGHT, gesture.placement.y + dy)),
        })
      }
      const ratio = gesture.placement.height / Math.max(gesture.placement.width, 1)
      const width = Math.max(100, Math.min(1200, gesture.placement.width + dx))
      return zeroRotation({ ...placement, width, height: width * ratio })
    })
    placementsRef.current = next
    dispatch({ type: 'transient', placements: next })
  }

  function endGesture() {
    const gesture = gestureRef.current
    if (!gesture) return
    gestureRef.current = null
    const normalized = reindexPlacementStack(placementsRef.current.map(zeroRotation))
    dispatch({ type: 'commit', placements: normalized, before: gesture.before })
    placementsRef.current = normalized
    setPlacements(normalized)
  }

  function toggleBoard(asset: CollectionAsset) {
    const current = placementsRef.current
    const hasPlacement = current.some((placement) => placement.assetId === asset.mediaId)
    if (hasPlacement) {
      if (selectedId && current.some((placement) => placement.assetId === asset.mediaId && placement.id === selectedId)) {
        setSelectedId(null)
      }
      commit(current.filter((placement) => placement.assetId !== asset.mediaId))
      return
    }
    commit([
      ...current,
      createPlacementAtFreeSlot(
        asset,
        document.assets.findIndex((item) => item.mediaId === asset.mediaId),
        current,
        document.assets.length,
      ),
    ])
  }

  function moveSelectedToEdge(edge: 'front' | 'back') {
    if (!selectedId) return
    const current = placementsRef.current
    const selected = current.find((placement) => placement.id === selectedId)
    if (!selected) return
    const remaining = current.filter((placement) => placement.id !== selectedId)
    commit(edge === 'front' ? [...remaining, selected] : [selected, ...remaining])
  }

  async function downloadOne(asset: CollectionAsset, index: number) {
    setError('')
    setBusy(true)
    try {
      const blob = await resizedJpeg(asset)
      downloadBlob(blob, sanitizedFilename(asset, index))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The image could not be prepared.')
    } finally {
      setBusy(false)
    }
  }

  async function downloadAll() {
    setError('')
    setBusy(true)
    const files: Array<{ name: string; bytes: Uint8Array }> = []
    try {
      for (let index = 0; index < document.assets.length; index += 1) {
        setProgress(`Preparing ${index + 1} of ${document.assets.length}`)
        const blob = await resizedJpeg(document.assets[index])
        files.push({
          name: sanitizedFilename(document.assets[index], index),
          bytes: new Uint8Array(await blob.arrayBuffer()),
        })
      }
      setProgress('Creating ZIP')
      downloadBlob(createStoredZip(files), 'andy-j-scott-moodboard-images.zip')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The images could not be downloaded.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  async function exportBoard() {
    setError('')
    setBusy(true)
    try {
      const blob = await renderMoodboard(document.assets, placementsRef.current, document.background)
      downloadBlob(blob, 'andy-j-scott-moodboard.jpg')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The moodboard could not be exported.')
    } finally {
      setBusy(false)
    }
  }

  function finishTrayDrag(event: ReactDragEvent<HTMLElement>, asset: CollectionAsset, index: number) {
    const target = window.document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-moodboard-asset-id]')
    if (!target) return
    const targetIndex = document.assets.findIndex((item) => item.mediaId === target.dataset.moodboardAssetId)
    if (targetIndex >= 0) moveAsset(asset.mediaId, targetIndex - index)
  }

  if (!hydrated) {
    return <section aria-label="Moodboard" className="moodboard-page moodboard-page--loading"><p>Loading…</p></section>
  }

  const assetMap = new Map(document.assets.map((asset) => [asset.mediaId, asset]))

  return (
    <section aria-label="Moodboard" className="moodboard-page">
      <div className="moodboard-workspace">
        <div
          aria-label="Moodboard canvas"
          className="moodboard-board"
          onPointerDown={(event) => {
            if (event.currentTarget === event.target) setSelectedId(null)
          }}
          ref={boardRef}
          style={{ background: COLLECTION_BACKGROUNDS[document.background] }}
        >
          {normalizePlacementStack(placements).map((placement, index) => {
            const asset = assetMap.get(placement.assetId)
            if (!asset) return null
            const boardImageWidth = Math.max(1, placement.width / BOARD_WIDTH * 100)
            const boardImageMaxWidth = Math.max(1, placement.width / BOARD_WIDTH * 1500)
            return (
              <div
                aria-label={`Move ${asset.alt} on moodboard`}
                className={`moodboard-item${selectedId === placement.id ? ' is-selected' : ''}`}
                key={placement.id}
                onKeyDown={(event) => {
                  if (event.key === 'Delete' || event.key === 'Backspace') {
                    event.preventDefault()
                    commit(placementsRef.current.filter((item) => item.id !== placement.id))
                    setSelectedId(null)
                  }
                }}
                onPointerDown={(event) => beginGesture(event, placement, 'drag')}
                onPointerMove={moveGesture}
                onPointerUp={endGesture}
                role="button"
                style={{
                  height: `${(placement.height / BOARD_HEIGHT) * 100}%`,
                  left: `${(placement.x / BOARD_WIDTH) * 100}%`,
                  top: `${(placement.y / BOARD_HEIGHT) * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  width: `${(placement.width / BOARD_WIDTH) * 100}%`,
                  zIndex: placement.z,
                }}
                tabIndex={0}
              >
                <Image
                  alt={asset.alt}
                  draggable={false}
                  fetchPriority={index === 0 ? 'high' : 'auto'}
                  fill
                  loading={index === 0 ? 'eager' : 'lazy'}
                  sizes={`min(${boardImageWidth.toFixed(2)}vw, ${Math.ceil(boardImageMaxWidth)}px)`}
                  src={asset.url}
                />
                {selectedId === placement.id ? (
                  <>
                    <button
                      aria-label={`Remove ${asset.alt} from moodboard`}
                      aria-pressed="true"
                      className="moodboard-icon-button moodboard-item__remove"
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        commit(placementsRef.current.filter((item) => item.id !== placement.id))
                        setSelectedId(null)
                      }}
                      onPointerDown={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                      }}
                      title="Remove from moodboard"
                      type="button"
                    >
                      <Icon name="check" />
                    </button>
                    <div
                      aria-label={`Layer controls for ${asset.alt}`}
                      className="moodboard-item__layer-controls"
                      role="group"
                    >
                      <button
                        aria-label="Bring selected image forward"
                        className="moodboard-icon-button moodboard-item__layer-button"
                        onClick={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          moveSelectedToEdge('front')
                        }}
                        onPointerDown={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                        }}
                        title="Bring forward"
                        type="button"
                      >
                        <Icon name="up" />
                      </button>
                      <button
                        aria-label="Send selected image to back"
                        className="moodboard-icon-button moodboard-item__layer-button"
                        onClick={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          moveSelectedToEdge('back')
                        }}
                        onPointerDown={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                        }}
                        title="Send to back"
                        type="button"
                      >
                        <Icon name="down" />
                      </button>
                    </div>
                    <button
                      aria-label={`Resize ${asset.alt}`}
                      className="moodboard-item__resize"
                      onPointerDown={(event) => beginGesture(event, placement, 'resize')}
                      onPointerMove={moveGesture}
                      onPointerUp={endGesture}
                      title="Resize image"
                      type="button"
                    >
                      <Icon name="resize" />
                    </button>
                  </>
                ) : null}
              </div>
            )
          })}
          <span
            aria-hidden="true"
            className="moodboard-board__brand"
            style={{ color: getMoodboardBrandColor(document.background) }}
          >
            {MOODBOARD_BRAND_TEXT}
          </span>
        </div>
      </div>

      <div aria-label="Moodboard editing controls" className="moodboard-toolbar" role="toolbar">
        <div aria-label="Moodboard utility controls" className="moodboard-toolbar__utilities" role="group">
          <div aria-label="Background color" className="moodboard-swatches" role="group">
            {Object.entries(COLLECTION_BACKGROUNDS).map(([name, color]) => (
              <button
                aria-label={`${name} background`}
                aria-pressed={document.background === name}
                className="moodboard-swatch"
                key={name}
                onClick={() => setBackground(name as CollectionBackground)}
                style={{ background: color }}
                title={`${name} background`}
                type="button"
              />
            ))}
          </div>
          <button aria-label="Undo" className="moodboard-icon-button" disabled={boardState.past.length === 0} onClick={undo} title="Undo" type="button"><Icon name="undo" /></button>
          <button aria-label="Redo" className="moodboard-icon-button" disabled={boardState.future.length === 0} onClick={redo} title="Redo" type="button"><Icon name="redo" /></button>
          <button
            aria-label="Clear collection"
            className="moodboard-icon-button"
            onClick={() => {
              if (window.confirm('Clear every image from this moodboard?')) {
                clear()
                setSelectedId(null)
                placementsRef.current = []
                dispatch({ type: 'clear' })
              }
            }}
            title="Clear collection"
            type="button"
          >
            <Icon name="trash" />
          </button>
        </div>
        <button
          aria-busy={busy && Boolean(progress)}
          aria-label="Download all images"
          className="moodboard-toolbar-action moodboard-toolbar-action--download"
          disabled={busy || document.assets.length === 0}
          onClick={() => void downloadAll()}
          title="Download all images"
          type="button"
        >
          <Icon name="download" />
          <span>Download all images</span>
          {progress ? <small>{progress}</small> : null}
        </button>
        <button
          aria-busy={busy && !progress}
          aria-label="Export moodboard"
          className="moodboard-toolbar-action"
          disabled={busy || placements.length === 0}
          onClick={() => void exportBoard()}
          title="Export moodboard"
          type="button"
        >
          <Icon name="download" />
          <span>Export moodboard</span>
        </button>
      </div>

      <section aria-label="Saved images" className="moodboard-tray">
        {document.assets.length > 0 ? (
          <div className="moodboard-tray__scroll">
            <div className="moodboard-tray__track">
              {document.assets.map((asset, index) => {
                const onBoard = placements.some((placement) => placement.assetId === asset.mediaId)
                const aspect = Math.max(asset.width, 1) / Math.max(asset.height, 1)
                const trayImageWidth = Math.max(132, Math.ceil(210 * aspect))
                return (
                  <article
                    className={`moodboard-tray__item${onBoard ? ' is-on-board' : ''}`}
                    data-moodboard-asset-id={asset.mediaId}
                    draggable={!busy}
                    key={asset.mediaId}
                    onDragEnd={(event) => finishTrayDrag(event, asset, index)}
                    style={{ '--moodboard-tray-aspect': String(aspect) } as CSSProperties}
                  >
                    <div className="moodboard-tray__image">
                      <Image alt={asset.alt} fill loading="lazy" sizes={`${trayImageWidth}px`} src={asset.url} />
                      <div className="moodboard-tray__controls">
                        <button
                          aria-label={onBoard ? `Remove ${asset.alt} from moodboard` : `Add ${asset.alt} to moodboard`}
                          aria-pressed={onBoard}
                          className="moodboard-icon-button"
                          onClick={() => toggleBoard(asset)}
                          title={onBoard ? 'Remove from moodboard' : 'Add to moodboard'}
                          type="button"
                        >
                          <Icon name={onBoard ? 'check' : 'plus'} />
                        </button>
                        <button
                          aria-label={`Download ${asset.alt}`}
                          className="moodboard-icon-button"
                          disabled={busy}
                          onClick={() => void downloadOne(asset, index)}
                          title="Download image"
                          type="button"
                        >
                          <Icon name="download" />
                        </button>
                        <button
                          aria-label={`Remove ${asset.alt} from collection`}
                          className="moodboard-icon-button"
                          onClick={() => {
                            if (selectedId && placements.some((placement) => placement.assetId === asset.mediaId && placement.id === selectedId)) setSelectedId(null)
                            removeAsset(asset.mediaId)
                          }}
                          title="Remove from collection"
                          type="button"
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="moodboard-tray__empty">
            <Link href="/projects">Browse projects to add images</Link>
          </div>
        )}
      </section>

      {error ? <p aria-live="polite" className="collection-error">{error}</p> : null}
    </section>
  )
}
