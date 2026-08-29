'use client'

import { useState } from 'react'

import { deriveRows } from '@/lib/visual-sequence'
import type { EditorMedia, EditorProject } from './api'

export type TrayDropIntent =
  | { kind: 'swap'; sourceId: string; targetId: string }
  | { kind: 'insertBefore'; sourceId: string; targetId: string }
  | { kind: 'insertAfter'; sourceId: string; targetId: string }

const UNPLACED_PREFIX = 'unplaced:'

/**
 * Left sequence panel. Every gallery image as a recognizable thumbnail with
 * its number, pairing state and cover indicator — never filenames or generic
 * icons. Drag behaves like the page: onto = swap, edges = insert. The
 * Unplaced area holds media that is not part of the sequence yet.
 */
export function Tray({
  coverImageId,
  mediaById,
  onAddImages,
  onAppendMedia,
  onMove,
  onSelect,
  project,
  selectedId,
}: {
  coverImageId: string | null
  mediaById: Record<string, EditorMedia>
  onAddImages: () => void
  /** Add an existing media item to the end of the sequence. */
  onAppendMedia: (mediaId: string) => void
  onMove: (intent: TrayDropIntent) => void
  onSelect: (id: string) => void
  project: EditorProject
  selectedId: string | null
}) {
  const [dropTarget, setDropTarget] = useState<{ id: string; zone: 'before' | 'over' | 'after' } | null>(
    null,
  )

  const rows = deriveRows(project.gallery)
  const slotByPlacement = new Map<string, 'left' | 'right'>()
  for (const row of rows) {
    if (row.type === 'pair') {
      slotByPlacement.set(String(row.left.id), 'left')
      slotByPlacement.set(String(row.right.id), 'right')
    }
  }

  const usedImageIds = new Set(project.gallery.map((placement) => placement.imageId))
  const unplaced = Object.values(mediaById).filter((media) => !usedImageIds.has(media.id))
  const indexById = new Map(project.gallery.map((placement, index) => [String(placement.id), index]))

  function handleDrop(event: React.DragEvent<HTMLLIElement>, placementId: string) {
    event.preventDefault()
    const raw = event.dataTransfer.getData('text/plain')
    setDropTarget(null)
    if (!raw) return

    if (raw.startsWith(UNPLACED_PREFIX)) {
      // New media from the Unplaced tray always inserts into the sequence.
      const mediaId = raw.slice(UNPLACED_PREFIX.length)
      onMove({
        kind: dropTarget?.zone === 'before' ? 'insertBefore' : 'insertAfter',
        sourceId: `media:${mediaId}`,
        targetId: placementId,
      })
      return
    }

    if (raw === placementId) return
    if (dropTarget?.zone === 'before') {
      onMove({ kind: 'insertBefore', sourceId: raw, targetId: placementId })
    } else if (dropTarget?.zone === 'after') {
      onMove({ kind: 'insertAfter', sourceId: raw, targetId: placementId })
    } else {
      onMove({ kind: 'swap', sourceId: raw, targetId: placementId })
    }
  }

  return (
    <aside className="ved-tray">
      <header className="ved-tray__header">
        <h2>Sequence</h2>
        <button onClick={onAddImages} type="button">+ Add images</button>
      </header>

      <ol className="ved-tray__list">
        {project.gallery.map((placement) => {
          const flatIndex = indexById.get(String(placement.id)) ?? 0
          const media = mediaById[placement.imageId]
          const isCover = coverImageId === placement.imageId
          const slot = slotByPlacement.get(String(placement.id))
          const zone = dropTarget?.id === String(placement.id) ? dropTarget.zone : null

          return (
            <li
              aria-selected={selectedId === placement.id}
              className={`ved-item${selectedId === placement.id ? ' is-selected' : ''}${
                zone === 'over' ? ' is-swap-target' : ''
              }`}
              data-placement-id={placement.id}
              draggable
              key={placement.id}
              onDragEnd={() => setDropTarget(null)}
              onDragOver={(event) => {
                event.preventDefault()
                const rect = event.currentTarget.getBoundingClientRect()
                const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1)
                const nextZone = ratio < 0.32 ? 'before' : ratio > 0.68 ? 'after' : 'over'
                setDropTarget({ id: String(placement.id), zone: nextZone })
              }}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', String(placement.id))
                event.dataTransfer.effectAllowed = 'move'
              }}
              onDrop={(event) => handleDrop(event, String(placement.id))}
              onClick={() => onSelect(String(placement.id))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(String(placement.id))
                }
              }}
              role="option"
              tabIndex={0}
            >
              <span aria-hidden="true" className="ved-item__grip">⠿</span>
              <span className="ved-item__lead">
                <span className="ved-item__number">{flatIndex + 1}</span>
                <span className="ved-item__state">{slot ? 'Pair' : 'Single'}</span>
              </span>
              <span className="ved-item__thumb">
                {media?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" draggable={false} src={media.url} />
                ) : (
                  <span className="ved-item__missing" />
                )}
                {isCover ? (
                  <span className="ved-item__cover" title="Cover image">★</span>
                ) : null}
              </span>
              {zone && zone !== 'over' ? (
                <span className={`ved-item__line ved-item__line--${zone}`} />
              ) : null}
            </li>
          )
        })}
      </ol>

      <details className="ved-unplaced">
        <summary>
          Unplaced ({unplaced.length})
          <span className="ved-unplaced__hint">Drag to add to the end · click to append</span>
        </summary>
        {unplaced.length === 0 ? (
          <p>Everything in your library is placed.</p>
        ) : (
          <div className="ved-unplaced__grid">
            {unplaced.map((media) => (
              <button
                draggable
                key={media.id}
                onDragEnd={() => undefined}
                onDragStart={(event) => {
                  event.dataTransfer.setData('text/plain', `${UNPLACED_PREFIX}${media.id}`)
                  event.dataTransfer.effectAllowed = 'copy'
                }}
                title={`${media.alt || media.filename} — drag into the sequence or click to add to the end`}
                type="button"
                onClick={() => onAppendMedia(media.id)}
              >
                {media.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" draggable={false} src={media.url} />
                ) : null}
              </button>
            ))}
          </div>
        )}
      </details>
    </aside>
  )
}

export { UNPLACED_PREFIX }
