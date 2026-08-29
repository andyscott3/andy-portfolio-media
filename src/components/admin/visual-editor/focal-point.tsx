'use client'

/**
 * Visual focal-point picker. Drag the target over the image; the stored
 * coordinates stay normalized (0–1) exactly like the Media schema's
 * focalPoint.x / focalPoint.y. These coordinates are Media-library defaults,
 * so the parent persists a change to the Media document and every use of the
 * image can inherit it.
 */
import React, { useCallback, useRef, useState } from 'react'

export function FocalPointPicker({
  onChange,
  url,
  x,
  y,
}: {
  onChange: (x: number, y: number) => void
  url: string
  x: number
  y: number
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)

  const clamp01 = useCallback((value: number) => Math.min(1, Math.max(0, value)), [])

  const applyFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const frame = frameRef.current
      if (!frame) return
      const rect = frame.getBoundingClientRect()
      const nextX = clamp01((clientX - rect.left) / Math.max(rect.width, 1))
      const nextY = clamp01((clientY - rect.top) / Math.max(rect.height, 1))
      onChange(Math.round(nextX * 1000) / 1000, Math.round(nextY * 1000) / 1000)
    },
    [clamp01, onChange],
  )

  const beginDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      event.stopPropagation()
      draggingRef.current = true
      applyFromEvent(event.clientX, event.clientY)

      const onMove = (moveEvent: PointerEvent) => {
        if (!draggingRef.current) return
        applyFromEvent(moveEvent.clientX, moveEvent.clientY)
      }
      const onUp = () => {
        draggingRef.current = false
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [applyFromEvent],
  )

  return (
    <div
      className="ved-focal"
      onPointerDown={beginDrag}
      ref={frameRef}
      role="slider"
      aria-label="Media library default crop focus"
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={Math.round(x * 100)}
      tabIndex={0}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" draggable={false} src={url} />
      ) : null}
      <span
        className="ved-focal__target"
        style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      />
    </div>
  )
}

/**
 * THE crop computation — used by BOTH the sidebar preview and the real
 * scrub thumbnails. Cover-fit, never zoomed; the focal point lands at the
 * frame's center on the overflow axis, clamped to the photo bounds.
 */
export function computeCropStyle(
  naturalW: number,
  naturalH: number,
  focalX: number,
  focalY: number,
  doNotCrop: boolean,
  ratio: number,
): React.CSSProperties {
  if (doNotCrop || naturalW <= 0 || naturalH <= 0) {
    return {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      objectFit: 'contain',
    }
  }

  const frameHeight = 1 / ratio
  const scale = Math.max(1 / naturalW, frameHeight / naturalH)
  const displayW = naturalW * scale
  const displayH = naturalH * scale
  const overflowX = displayW - 1
  const overflowY = displayH / frameHeight - 1

  const offsetX = Math.min(Math.max(focalX * displayW - 0.5, 0), overflowX)
  const offsetY = Math.min(
    Math.max(focalY * (displayH / frameHeight) - 0.5, 0),
    overflowY,
  )

  return {
    position: 'absolute',
    left: `${-offsetX * 100}%`,
    top: `${-offsetY * 100}%`,
    width: `${displayW * 100}%`,
    height: `${(displayH / frameHeight) * 100}%`,
    maxWidth: 'none',
    maxHeight: 'none',
  }
}

/**
 * Sidebar demo preview — renders with the SAME computeCropStyle math the
 * real scrub thumbnails use.
 */
export function CropPreview({
  doNotCrop,
  focalX,
  focalY,
  label,
  ratio,
  url,
}: {
  doNotCrop?: boolean
  focalX: number
  focalY: number
  label: string
  ratio: number
  url?: string | null
}) {
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)

  return (
    <figure className="ved-crop">
      <span className="ved-crop__frame">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt=""
            onLoad={(event) => {
              const img = event.currentTarget
              if (img.naturalWidth && img.naturalHeight) {
                setNatural({ w: img.naturalWidth, h: img.naturalHeight })
              }
            }}
            src={url}
            style={
              computeCropStyle(
                natural?.w ?? 0,
                natural?.h ?? 0,
                focalX,
                focalY,
                doNotCrop,
                ratio,
              )
            }
          />
        ) : null}
      </span>
      <figcaption>{label}</figcaption>
    </figure>
  )
}
