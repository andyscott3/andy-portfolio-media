'use client'

import type { ReactNode, Ref } from 'react'
import React from 'react'

import { clampScale, deriveRows, type SequencePlacement } from '@/lib/visual-sequence'

function itemKey(item: SequencePlacement): string {
  const record = item as SequencePlacement & {
    placementId?: string | number | null
    renderId?: string | number | null
  }
  return String(record.placementId ?? record.renderId ?? item.id)
}

/**
 * Shared one-up / two-up layout used by the project gallery today and by
 * homepage / index surfaces. Owns nothing about margins, gutters, or
 * responsive rules — those stay global. Items render through `renderItem`
 * inside a zone; each zone child receives `--seq-scale` so relative size is
 * a placement concern while geometry stays systemic.
 *
 * `renderSeparator` (editor mode) renders an affordance between rows, e.g.
 * the round “+” insert point from the design mockup.
 */
export default function SequenceGrid<T extends SequencePlacement>({
  className,
  containerRef,
  items,
  renderSeparator,
  renderItem,
}: {
  className?: string
  /** Optional host ref for editor gesture delegation. */
  containerRef?: Ref<HTMLDivElement>
  items: readonly T[]
  renderSeparator?: (afterRowIndex: number) => ReactNode
  renderItem: (item: T, flatIndex: number) => ReactNode
}) {
  const rows = deriveRows(items)

  // Flat positions derived functionally to keep rendering pure.
  const offsets: number[] = []
  rows.reduce((acc, row) => {
    offsets.push(acc)
    return acc + (row.type === 'pair' ? 2 : 1)
  }, 0)

  return (
    <div className={className ? `sequence-rows ${className}` : 'sequence-rows'} ref={containerRef}>
      {rows.map((row, rowIndex) => {
        const leftIndex = offsets[rowIndex] ?? 0
        const pairRow =
          row.type === 'pair' ? (
            <div
              className="sequence-row sequence-row--pair"
              data-row-index={rowIndex}
              key={`row-${itemKey(row.left)}-${itemKey(row.right)}`}
            >
              <div
                className="sequence-row__zone"
                style={{ '--seq-scale': clampScale(row.left.scale) } as React.CSSProperties}
              >
                {renderItem(row.left, leftIndex)}
              </div>
              <div
                className="sequence-row__zone"
                style={{ '--seq-scale': clampScale(row.right.scale) } as React.CSSProperties}
              >
                {renderItem(row.right, leftIndex + 1)}
              </div>
            </div>
          ) : (
            <div
              className="sequence-row sequence-row--single"
              data-row-index={rowIndex}
              key={`row-${itemKey(row.item)}`}
            >
              <div
                className="sequence-row__zone"
                style={{ '--seq-scale': clampScale(row.item.scale) } as React.CSSProperties}
              >
                {renderItem(row.item, leftIndex)}
              </div>
            </div>
          )

        const isLast = rowIndex === rows.length - 1
        return (
          <React.Fragment key={`frag-${rowIndex}`}>
            {pairRow}
            {!isLast && renderSeparator ? renderSeparator(rowIndex + 1) : null}
          </React.Fragment>
        )
      })}
    </div>
  )
}
