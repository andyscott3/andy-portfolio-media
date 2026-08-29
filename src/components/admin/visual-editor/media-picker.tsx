'use client'

import Image from 'next/image'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { fetchMedia, type EditorMedia } from './api'

/**
 * Compact media chooser used for adding, replacing, and cover selection.
 * Deliberately thumbnail-first; search filters by alt text and filename.
 */
export function MediaPicker({
  allowMultiple,
  onClose,
  onSelect,
  title,
}: {
  allowMultiple: boolean
  onClose: () => void
  onSelect: (media: EditorMedia[]) => void
  title: string
}) {
  const [media, setMedia] = useState<EditorMedia[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    setLoading(true)
    try {
      const list = await fetchMedia()
      if (!isCurrent()) return
      setMedia(list)
      setError(null)
    } catch (cause) {
      if (!isCurrent()) return
      setError(cause instanceof Error ? cause.message : 'Could not load media')
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    // The first request starts with `loading` already true. Keep the state
    // updates after the fetch resolves so the effect does not synchronously
    // schedule a second render on mount.
    async function loadInitialMedia() {
      try {
        const list = await fetchMedia()
        if (!active) return
        setMedia(list)
        setError(null)
      } catch (cause) {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'Could not load media')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadInitialMedia()
    return () => {
      active = false
    }
  }, [])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return media
    return media.filter((item) =>
      [item.alt, item.filename].some((value) => value?.toLowerCase().includes(needle)),
    )
  }, [media, query])

  function toggle(id: string) {
    if (!allowMultiple) {
      const found = media.find((item) => item.id === id)
      if (found) onSelect([found])
      return
    }
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function confirm() {
    const chosen = media.filter((item) => selectedIds.has(item.id))
    if (chosen.length > 0) onSelect(chosen)
  }

  return (
    <div className="ved-overlay" onClick={onClose} role="presentation">
      <div className="ved-picker" onClick={(event) => event.stopPropagation()} role="dialog" aria-label={title}>
        <header className="ved-picker__header">
          <div>
            <h2>{title}</h2>
            <p className="ved-picker__scope">Choose an image for this project. Media library defaults are edited after selecting an image.</p>
          </div>
          <div className="ved-picker__tools">
            <input
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search alt text or filename"
              type="search"
              value={query}
            />
            <button onClick={() => void load()} type="button">Refresh</button>
            <a href="/admin/collections/media/create" rel="noreferrer" target="_blank">
              Upload ↗
            </a>
            <button aria-label="Close" className="ved-picker__close" onClick={onClose} type="button">×</button>
          </div>
        </header>

        {error ? <p className="ved-error" role="alert">{error}</p> : null}

        <div className="ved-picker__grid">
          {loading ? (
            <p className="ved-muted">Loading media…</p>
          ) : filtered.length === 0 ? (
            <p className="ved-muted">No images match.</p>
          ) : (
            filtered.map((item) => (
              <button
                className={`ved-picker__cell${selectedIds.has(item.id) ? ' is-selected' : ''}`}
                key={item.id}
                onClick={() => toggle(item.id)}
                title={item.alt ?? item.filename ?? undefined}
                type="button"
              >
                {item.url ? (
                  <Image fill sizes="180px" src={item.url} unoptimized alt="" />
                ) : null}
                <span>{item.alt || item.filename}</span>
              </button>
            ))
          )}
        </div>

        {allowMultiple ? (
          <footer className="ved-picker__footer">
            <span className="ved-muted">{selectedIds.size} selected</span>
            <button disabled={selectedIds.size === 0} onClick={confirm} type="button">
              Add {selectedIds.size > 0 ? selectedIds.size : ''} to sequence
            </button>
          </footer>
        ) : null}
      </div>
    </div>
  )
}
