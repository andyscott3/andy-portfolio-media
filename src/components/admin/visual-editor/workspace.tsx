'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import {
  breakPair,
  createPair,
  deriveRows,
  insertPlacement,
  swapPlacements,
  type SequencePlacement,
} from '@/lib/visual-sequence'
import type { GestureIntent } from '@/components/visual-editor-gestures'
import { fetchMedia, fetchProject, patchMediaDoc, saveSequence } from './api'
import type { EditorMedia, EditorPlacement, EditorProject } from './api'
import { Inspector } from './inspector'
import { MediaPicker } from './media-picker'
import { Tray, type TrayDropIntent } from './tray'
import { ProjectSettingsScreen, type ProjectEditorMode } from '../settings-screen'

export type MediaEdits = Partial<{
  alt: string
  caption: string
  credit: string
  doNotCrop: boolean
  focalPoint: { x: number; y: number }
}>

type Snapshot = {
  gallery: EditorPlacement[]
  mediaEdits: Record<string, MediaEdits>
}

interface HistoryState {
  future: Snapshot[]
  past: Snapshot[]
  present: Snapshot
}

type SaveState = 'saved' | 'dirty' | 'saving' | 'error'
type PickerMode =
  | { kind: 'add' | 'insertAt'; insertIndex?: number }
  | { kind: 'replace'; placementId: string }
  | { kind: 'mobile'; placementId: string }

let tmpCounter = 0
const nextTmpId = () => `tmp-${Date.now()}-${tmpCounter++}`

function readEditorMode(fallback: ProjectEditorMode): ProjectEditorMode {
  if (typeof window === 'undefined') return fallback
  const requestedMode = new URLSearchParams(window.location.search).get('mode')
  return requestedMode === 'details' || requestedMode === 'gallery' ? requestedMode : fallback
}

function subscribeToEditorMode(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange)
  return () => window.removeEventListener('popstate', onChange)
}

function normalize(placements: EditorPlacement[]): EditorPlacement[] {
  const rows = deriveRows(placements as SequencePlacement[])
  const marks = new Map<string, string>()
  for (const row of rows) {
    if (row.type === 'pair') {
      marks.set(String(row.left.id), 'left')
      marks.set(String(row.right.id), 'right')
    }
  }
  return placements.map((placement) => ({
    ...placement,
    pairSlot: (marks.get(String(placement.id)) as EditorPlacement['pairSlot']) ?? null,
    scale: Math.min(1, Math.max(0.3, placement.scale ?? 1)),
  }))
}

export function VisualEditorWorkspace({
  projectId,
  initialMode = 'gallery',
}: {
  projectId: string
  initialMode?: ProjectEditorMode
}) {
  const [project, setProject] = useState<EditorProject | null>(null)
  const [mediaList, setMediaList] = useState<EditorMedia[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryState | null>(null)
  const [savedSnapshot, setSavedSnapshot] = useState('')
  const [pendingCover, setPendingCover] = useState<string | null | undefined>(undefined)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [picker, setPicker] = useState<PickerMode | null>(null)
  const [hintDismissed, setHintDismissed] = useState(true)
  const [previewReady, setPreviewReady] = useState(false)
  // useSyncExternalStore keeps the server snapshot on the first hydration
  // pass, then reads ?mode=details on the client without a setState-in-effect.
  const mode = useSyncExternalStore(
    subscribeToEditorMode,
    () => readEditorMode(initialMode),
    () => initialMode,
  )

  useEffect(() => {
    ;(window as unknown as { __vedReady?: string }).__vedReady = String(previewReady)
  }, [previewReady])
  const iframeRef = useRef<HTMLIFrameElement>(null)

  const gallery = useMemo(() => history?.present.gallery ?? [], [history])
  const mediaEdits = useMemo(() => history?.present.mediaEdits ?? {}, [history])

  // Effective media values merge stored docs with in-editor edits.
  const mediaById = useMemo(() => {
    const table: Record<string, EditorMedia> = {}
    for (const item of mediaList) {
      const edits = mediaEdits[item.id]
      table[item.id] = edits
        ? {
            ...item,
            alt: edits.alt ?? item.alt,
            caption: edits.caption ?? item.caption,
            credit: edits.credit ?? item.credit,
            doNotCrop: edits.doNotCrop ?? item.doNotCrop ?? false,
            focalPoint: edits.focalPoint ?? item.focalPoint ?? { x: 0.5, y: 0.5 },
          }
        : item
    }
    return table
  }, [mediaList, mediaEdits])

  // ---- loading ----------------------------------------------------------------

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [loadedProject, loadedMedia] = await Promise.all([
          fetchProject(projectId),
          fetchMedia(),
        ])
        if (cancelled) return
        setProject(loadedProject)
        setMediaList(loadedMedia)
        setSavedSnapshot(JSON.stringify(loadedProject.gallery))
        setHistory({
          future: [],
          past: [],
          present: { gallery: loadedProject.gallery, mediaEdits: {} },
        })
        try {
          setHintDismissed(window.localStorage.getItem('ved-hint-dismissed') === '1')
        } catch {
          setHintDismissed(false)
        }
      } catch (cause) {
        if (!cancelled) {
          setLoadError(cause instanceof Error ? cause.message : 'Could not load this project')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [projectId])

  // ---- editor ↔ preview messaging -------------------------------------------------

  const postToPreview = useCallback((message: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(message, window.location.origin)
  }, [])

  // Stream a merged document snapshot so the shared renderer always reflects
  // unsaved editor state (same channel Payload's Live Preview uses). Sent
  // after the iframe's ready handshake and on every subsequent change.
  useEffect(() => {
    if (!project || !previewReady) return
    postToPreview({
      type: 'payload-live-preview',
      collectionSlug: 'projects',
      data: {
        ...project,
        id: project.id,
        // Payload row shape — the shared renderer reads schema field names.
        gallery: gallery.map((placement) => ({
          id: placement.id,
          image: placement.imageId,
          pairSlot: placement.pairSlot ?? null,
          scale: placement.scale ?? 1,
          altOverride: placement.altOverride ?? '',
          captionOverride: placement.captionOverride ?? '',
          ...(placement.mobileImageId
            ? { presentation: { mobile: { mode: 'replacement', image: placement.mobileImageId } } }
            : {}),
        })),
      },
    })
    postToPreview({ type: 'visual-editor:context', mediaById })
    postToPreview({ type: 'visual-editor:selected', id: selectedId })
  }, [gallery, mediaById, postToPreview, previewReady, project, selectedId])

  useEffect(() => {
    if (!previewReady) return
    postToPreview({ type: 'visual-editor:selected', id: selectedId })
  }, [postToPreview, previewReady, selectedId])

  // ---- history ----------------------------------------------------------------------

  const commit = useCallback(
    (nextGallery?: EditorPlacement[], nextMediaEdits?: Record<string, MediaEdits>) => {
      setHistory((current) => {
        if (!current) return current
        const result: {
          future: Snapshot[]
          past: Snapshot[]
          present: Snapshot
        } = {
          future: [],
          past: [...current.past, current.present].slice(-100),
          present: {
            gallery: nextGallery ? normalize(nextGallery) : current.present.gallery,
            mediaEdits: nextMediaEdits ?? current.present.mediaEdits,
          },
        }
        return result
      })
      setSaveState('dirty')
    },
    [],
  )

  const patchPlacement = useCallback(
    (placementId: string, patch: Partial<EditorPlacement>) => {
      setHistory((current) => {
        if (!current) return current
        return {
          ...current,
          present: {
            ...current.present,
            gallery: current.present.gallery.map((placement) =>
              placement.id === placementId ? { ...placement, ...patch } : placement,
            ),
          },
        }
      })
      setSaveState('dirty')
    },
    [],
  )

  const undo = useCallback(() => {
    setHistory((current) => {
      if (!current || current.past.length === 0) return current
      const previous = current.past[current.past.length - 1]
      return {
        future: [current.present, ...current.future].slice(0, 100),
        past: current.past.slice(0, -1),
        present: previous,
      }
    })
    setSaveState('dirty')
  }, [])

  const redo = useCallback(() => {
    setHistory((current) => {
      if (!current || current.future.length === 0) return current
      const [next, ...rest] = current.future
      return { future: rest, past: [...current.past, current.present], present: next }
    })
    setSaveState('dirty')
  }, [])

  // ---- layout operations --------------------------------------------------------------

  const applyGestureIntent = useCallback(
    (intent: GestureIntent) => {
      switch (intent.kind) {
        case 'swap':
          commit(swapPlacements(gallery, intent.sourceId, intent.targetId))
          break
        case 'insertBefore':
          commit(insertPlacement(gallery, intent.sourceId, intent.targetRowId, 'before'))
          break
        case 'insertAfter':
          commit(insertPlacement(gallery, intent.sourceId, intent.targetRowId, 'after'))
          break
        case 'pairLeft':
          commit(createPair(gallery, intent.sourceId, intent.targetId, 'left'))
          break
        case 'pairRight':
          commit(createPair(gallery, intent.sourceId, intent.targetId, 'right'))
          break
        case 'break':
          commit(breakPair(gallery, intent.sourceId))
          break
      }
    },
    [commit, gallery],
  )

  const applyTrayMove = useCallback(
    (intent: TrayDropIntent) => {
      if (intent.sourceId.startsWith('media:')) {
        const mediaId = intent.sourceId.slice('media:'.length)
        const targetIndex = gallery.findIndex((placement) => placement.id === intent.targetId)
        if (targetIndex < 0) return
        const fresh: EditorPlacement = {
          id: nextTmpId(),
          imageId: mediaId,
          pairSlot: null,
          scale: 1,
          altOverride: '',
          captionOverride: '',
        }
        const at = intent.kind === 'insertBefore' ? targetIndex : targetIndex + 1
        commit([...gallery.slice(0, at), fresh, ...gallery.slice(at)])
        setSelectedId(fresh.id)
        return
      }

      switch (intent.kind) {
        case 'swap':
          commit(swapPlacements(gallery, intent.sourceId, intent.targetId))
          break
        case 'insertBefore':
          commit(insertPlacement(gallery, intent.sourceId, intent.targetId, 'before'))
          break
        case 'insertAfter':
          commit(insertPlacement(gallery, intent.sourceId, intent.targetId, 'after'))
          break
      }
    },
    [commit, gallery],
  )

  const appendMedia = useCallback(
    (mediaIds: string[], insertIndex?: number) => {
      let working = [...gallery]
      const created: EditorPlacement[] = []
      for (const imageId of mediaIds) {
        const rows = deriveRows(working as SequencePlacement[])
        const lastRow = rows[rows.length - 1]
        const placement: EditorPlacement = {
          id: nextTmpId(),
          imageId,
          pairSlot: 'left',
          scale: 1,
          altOverride: '',
          captionOverride: '',
        }
        if (lastRow && lastRow.type === 'single') {
          placement.pairSlot = 'right'
          working = working.map((entry) =>
            String(entry.id) === String(lastRow.item.id) ? { ...entry, pairSlot: 'left' } : entry,
          )
        }
        created.push(placement)
        working = normalize([...working, placement])
      }

      if (insertIndex !== undefined && insertIndex < working.length - created.length) {
        const block = working.slice(working.length - created.length)
        const head = working.slice(0, working.length - created.length)
        working = [...head.slice(0, insertIndex), ...block, ...head.slice(insertIndex)]
      }

      commit(working)
      if (created[0]) setSelectedId(created[0].id)
    },
    [commit, gallery],
  )

  const togglePair = useCallback(
    (placementId: string) => {
      const rows = deriveRows(gallery as SequencePlacement[])
      const paired = rows.find(
        (candidate) =>
          candidate.type === 'pair' &&
          (String(candidate.left.id) === placementId || String(candidate.right.id) === placementId),
      )
      if (paired?.type === 'pair') {
        commit(breakPair(gallery, placementId))
        return
      }
      const index = gallery.findIndex((placement) => String(placement.id) === placementId)
      const neighbor = gallery[index + 1]
      if (neighbor) commit(createPair(gallery, placementId, neighbor.id, 'left'))
    },
    [commit, gallery],
  )

  const swapPairSides = useCallback(
    (placementId: string) => {
      const rows = deriveRows(gallery as SequencePlacement[])
      const row = rows.find(
        (candidate) =>
          candidate.type === 'pair' &&
          (String(candidate.left.id) === placementId || String(candidate.right.id) === placementId),
      )
      if (row?.type !== 'pair') return
      commit(swapPlacements(gallery, String(row.left.id), String(row.right.id)))
    },
    [commit, gallery],
  )

  const duplicatePlacement = useCallback(
    (placementId: string) => {
      const index = gallery.findIndex((placement) => String(placement.id) === placementId)
      if (index < 0) return
      const copy: EditorPlacement = { ...gallery[index], id: nextTmpId(), pairSlot: null }
      commit([...gallery.slice(0, index + 1), copy, ...gallery.slice(index + 1)])
      setSelectedId(copy.id)
    },
    [commit, gallery],
  )

  const removePlacement = useCallback(
    (placementId: string) => {
      const placement = gallery.find((entry) => entry.id === placementId)
      if (!placement) return
      const isCover = (pendingCover ?? project?.coverImageId) === placement.imageId
      if (isCover && !window.confirm('This image is the project cover. Remove it anyway?')) {
        return
      }
      commit(gallery.filter((entry) => entry.id !== placementId))
      if (isCover) setPendingCover(null)
      setSelectedId(null)
    },
    [commit, gallery, pendingCover, project?.coverImageId],
  )

  // ---- media-level edits ------------------------------------------------------------

  const updateMediaField = useCallback(
    (mediaId: string, patch: Partial<MediaEdits>, recordHistory = false) => {
      setHistory((current) => {
        if (!current) return current
        const previous = current.present.mediaEdits[mediaId] ?? {}
        const merged = { ...previous, ...patch }
        return {
          ...(recordHistory
            ? { future: [], past: [...current.past, current.present].slice(-100) }
            : current),
          present: {
            gallery: current.present.gallery,
            mediaEdits: { ...current.present.mediaEdits, [mediaId]: merged },
          },
        }
      })
      setSaveState('dirty')
    },
    [],
  )

  const updateFocal = useCallback(
    (mediaId: string, x: number, y: number) => {
      updateMediaField(mediaId, { focalPoint: { x, y } })
    },
    [updateMediaField],
  )

  // ---- incoming messages -----------------------------------------------------------

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return
      const data = event.data as Record<string, unknown> | null
      if (!data || typeof data !== 'object') return
      switch (data.type) {
        case 'visual-editor:intent':
          applyGestureIntent(data.intent as GestureIntent)
          break
        case 'visual-editor:select':
          if (data.id != null) setSelectedId(String(data.id))
          break
        case 'visual-editor:scale': {
          const id = String(data.id)
          const scale = Number(data.scale)
          setHistory((current) => {
            if (!current) return current
            return {
              future: [],
              past: [...current.past, current.present].slice(-100),
              present: {
                ...current.present,
                gallery: current.present.gallery.map((placement) =>
                  placement.id === id ? { ...placement, scale } : placement,
                ),
              },
            }
          })
          setSaveState('dirty')
          break
        }
        case 'visual-editor:action': {
          const id = String(data.id)
          if (data.op === 'togglePair') togglePair(id)
          if (data.op === 'duplicate') duplicatePlacement(id)
          if (data.op === 'delete') removePlacement(id)
          break
        }
        case 'visual-editor:pickerAt':
          setPicker({
            kind: 'add',
            insertIndex: typeof data.index === 'number' ? data.index : undefined,
          })
          break
        case 'payload-live-preview':
          // The preview page announces readiness (Payload's standard handshake).
          if (data.ready === true) setPreviewReady(true)
          break
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [applyGestureIntent, duplicatePlacement, removePlacement, togglePair])

  // ---- keyboard shortcuts -------------------------------------------------------------

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable === true
      if (!(event.metaKey || event.ctrlKey)) return
      if (event.key.toLowerCase() === 'z' && !typing) {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [redo, undo])

  // ---- unsaved guard --------------------------------------------------------------------

  const dirty =
    project != null &&
    (saveState === 'dirty' || JSON.stringify(gallery) !== savedSnapshot || pendingCover !== undefined)

  const refreshAfterDetailsSave = useCallback(async () => {
    try {
      const refreshed = await fetchProject(projectId)
      setProject(refreshed)
      setHistory((current) =>
        current
          ? { ...current, present: { ...current.present, gallery: refreshed.gallery } }
          : current,
      )
      setSavedSnapshot(JSON.stringify(normalize(refreshed.gallery)))
      setPendingCover(undefined)
      setSaveState('saved')
    } catch {
      // The details screen already reports its own save result. If a refresh
      // fails, leave the gallery state alone until the next explicit reload.
    }
  }, [projectId])

  const changeMode = useCallback(
    (nextMode: ProjectEditorMode) => {
      if (nextMode === mode) return
      if (mode === 'gallery' && dirty) {
        if (!window.confirm('Discard unsaved gallery changes?')) return
        setHistory((current) =>
          current && project
            ? {
                past: [],
                future: [],
                present: { gallery: project.gallery, mediaEdits: {} },
              }
            : current,
        )
        setPendingCover(undefined)
        setSavedSnapshot(JSON.stringify(normalize(project?.gallery ?? [])))
        setSaveState('saved')
      }
      const url = new URL(window.location.href)
      if (nextMode === 'gallery') url.searchParams.delete('mode')
      else url.searchParams.set('mode', nextMode)
      window.history.replaceState({}, '', url)
      window.dispatchEvent(new Event('popstate'))
    },
    [dirty, mode, project],
  )

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // ---- saving ------------------------------------------------------------------------------

  const save = useCallback(
    async (options?: { status?: 'draft' | 'published' }) => {
      if (!project || saveState === 'saving') return
      setSaveState('saving')
      setSaveError(null)

      try {
        // Media-document changes first (focal point, defaults).
        for (const [mediaId, edits] of Object.entries(mediaEdits)) {
          const result = await patchMediaDoc(mediaId, edits)
          if (!result.ok) throw new Error(result.error ?? 'Could not save image changes')
        }

        // Then the project sequence / cover / status.
        const result = await saveSequence(project.id, gallery, pendingCover, options)
        if (!result.ok) throw new Error(result.error ?? 'Could not save')

        setProject((current) =>
          current
            ? {
                ...current,
                coverImageId: pendingCover ?? current.coverImageId,
                status: options?.status ?? current.status,
              }
            : current,
        )
        setPendingCover(undefined)
        setSavedSnapshot(JSON.stringify(normalize(gallery)))
        setHistory((current) =>
          current ? { ...current, present: { ...current.present, mediaEdits: {} } } : current,
        )
        setSaveState('saved')
        void fetchMedia().then(setMediaList).catch(() => {})
      } catch (cause) {
        setSaveState('error')
        setSaveError(cause instanceof Error ? cause.message : 'Save failed')
      }
    },
    [gallery, mediaEdits, pendingCover, project, saveState],
  )

  // ---- derived ---------------------------------------------------------------------------------

  const selectedPlacement =
    selectedId != null ? gallery.find((placement) => placement.id === selectedId) ?? null : null
  const selectedIndex = selectedPlacement
    ? gallery.findIndex((placement) => placement.id === selectedPlacement.id)
    : -1
  const mobileMedia =
    selectedPlacement?.mobileImageId != null
      ? mediaById[selectedPlacement.mobileImageId] ?? null
      : null

  if (loadError) {
    return (
      <div className="ved-shell">
        <div className="ved-loading">
          <p role="alert">{loadError}</p>
          <Link href="/admin/collections/projects">Back to projects</Link>
        </div>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="ved-shell">
        <div className="ved-loading">Loading visual editor…</div>
      </div>
    )
  }

  if (mode === 'details') {
    return (
      <ProjectSettingsScreen
        embedded
        onModeChange={changeMode}
        onSaved={() => void refreshAfterDetailsSave()}
        projectId={project.id}
      />
    )
  }

  const previewSrc = `/projects/${encodeURIComponent(project.slug)}?visualPreview=1`
  const effectiveCover = pendingCover !== undefined ? pendingCover : project.coverImageId

  return (
    <div className={`ved-shell${device === 'mobile' ? ' ved-shell--mobile' : ''}`}>
      <header className="ved-toolbar">
        <div className="ved-toolbar__group">
          <Link
            className="ved-btn"
            href="/admin/collections/projects"
            onClick={(event) => {
              if (dirty && !window.confirm('Discard unsaved changes?')) event.preventDefault()
            }}
          >
            ← Projects
          </Link>
          <div aria-label="Project editor mode" className="ved-seg" role="group">
            <button aria-pressed type="button">Gallery</button>
            <button aria-pressed={false} onClick={() => changeMode('details')} type="button">Details</button>
          </div>
          <span className="ved-toolbar__title">{project.title}</span>
          <span className={`ved-chip ved-chip--${project.status}`}>
            {project.status === 'published' ? 'Published' : 'Draft'}
          </span>
          <span className="ved-savestate" data-state={saveState}>
            {saveState === 'saved' && !dirty && '✓ Saved'}
            {saveState === 'dirty' && 'Unsaved changes'}
            {saveState === 'saving' && 'Saving…'}
            {saveState === 'error' && 'Save failed'}
          </span>
        </div>

        <div className="ved-toolbar__group ved-toolbar__center">
          <button aria-label="Undo" className="ved-iconbtn" disabled={!history || history.past.length === 0} onClick={undo} title="Undo (Ctrl/Cmd+Z)" type="button">↺</button>
          <button aria-label="Redo" className="ved-iconbtn" disabled={!history || history.future.length === 0} onClick={redo} title="Redo (Shift+Ctrl/Cmd+Z)" type="button">↻</button>
        </div>

        <div className="ved-toolbar__group">
          <div aria-label="Preview device" className="ved-seg" role="group">
            <button aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')} type="button">Desktop</button>
            <button aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')} type="button">Mobile</button>
          </div>
          <button className="ved-btn" onClick={() => setPicker({ kind: 'add' })} type="button">+ Add images</button>
          <button className="ved-btn" disabled={!dirty || saveState === 'saving'} onClick={() => void save()} type="button">
            Save Draft
          </button>
          <button
            className="ved-btn ved-btn--primary"
            disabled={saveState === 'saving'}
            onClick={() => void save({ status: 'published' })}
            type="button"
          >
            {project.status === 'published' ? 'Update' : 'Publish'}
          </button>
        </div>
      </header>

      {saveError ? <p className="ved-error" role="alert">{saveError}</p> : null}

      <div className="ved-body">
        <Tray
          coverImageId={effectiveCover}
          mediaById={mediaById}
          onAddImages={() => setPicker({ kind: 'add' })}
          onAppendMedia={(mediaId) => appendMedia([mediaId])}
          onMove={applyTrayMove}
          onSelect={(id) => setSelectedId(id)}
          project={project}
          selectedId={selectedId}
        />

        <main className="ved-preview">
          {project.slug ? (
            <iframe
              key={`${previewSrc}-${device}`}
              className="ved-preview__frame"
              onLoad={() => setPreviewReady(false)}
              ref={iframeRef}
              src={previewSrc}
              title="Page editor"
            />
          ) : (
            <p className="ved-muted">This project needs a URL slug before it can be previewed.</p>
          )}
          {!hintDismissed ? (
            <div className="ved-hint" role="note">
              Drag onto an image to swap. Drag between images to insert. Drag beside an image to
              create a two-up row.
              <button
                aria-label="Dismiss help"
                onClick={() => {
                  setHintDismissed(true)
                  try {
                    window.localStorage.setItem('ved-hint-dismissed', '1')
                  } catch {}
                }}
                type="button"
              >
                ✕
              </button>
            </div>
          ) : null}
        </main>

        <Inspector
          activeIndex={Math.max(0, selectedIndex)}
          coverImageId={effectiveCover}
          mediaById={mediaById}
          mobileMedia={mobileMedia}
          onBreakPair={() => selectedPlacement && commit(breakPair(gallery, selectedPlacement.id))}
          onChangeAltOverride={(value) =>
            selectedPlacement && patchPlacement(selectedPlacement.id, { altOverride: value })
          }
          onChangeCaptionOverride={(value) =>
            selectedPlacement && patchPlacement(selectedPlacement.id, { captionOverride: value })
          }
          onChooseMobileImage={() =>
            selectedPlacement && setPicker({ kind: 'mobile', placementId: selectedPlacement.id })
          }
          onEditAllSettingsHref={`/admin/visual/projects/${project.id}?mode=details`}
          onNext={() => {
            if (selectedIndex >= 0 && selectedIndex < gallery.length - 1) {
              setSelectedId(gallery[selectedIndex + 1].id)
            }
          }}
          onOpenMedia={(mediaId) => window.open(`/admin/collections/media/${mediaId}`, '_blank')}
          onPrev={() => {
            if (selectedIndex > 0) setSelectedId(gallery[selectedIndex - 1].id)
          }}
          onRemoveMobileImage={() =>
            selectedPlacement && patchPlacement(selectedPlacement.id, { mobileImageId: null })
          }
          onRemovePlacement={() => selectedPlacement && removePlacement(selectedPlacement.id)}
          onReplaceImage={() => setPicker({ kind: 'replace', placementId: selectedPlacement?.id ?? '' })}
          onResetScale={() => selectedPlacement && patchPlacement(selectedPlacement.id, { scale: 1 })}
          onSetAsCover={() => {
            if (!selectedPlacement) return
            setPendingCover(selectedPlacement.imageId)
            setSaveState('dirty')
          }}
          onSwapSides={() => selectedPlacement && swapPairSides(selectedPlacement.id)}
          onUpdateMediaField={(mediaId, patch) => updateMediaField(mediaId, patch)}
          onUpdateFocal={updateFocal}
          onUpdateScale={(scale) => selectedPlacement && patchPlacement(selectedPlacement.id, { scale })}
          project={project}
          selectedPlacement={selectedPlacement}
        />
      </div>

      {picker ? (
        <MediaPicker
          allowMultiple={picker.kind === 'add'}
          onClose={() => setPicker(null)}
          onSelect={(chosen) => {
            if (picker.kind === 'replace') {
              if (chosen[0]) {
                patchPlacement(picker.placementId, { imageId: chosen[0].id })
                setSelectedId(picker.placementId)
              }
            } else if (picker.kind === 'mobile') {
              if (chosen[0]) {
                patchPlacement(picker.placementId, { mobileImageId: chosen[0].id })
                setSelectedId(picker.placementId)
              }
            } else {
              appendMedia(
                chosen.map((item) => item.id),
                picker.kind === 'insertAt' ? picker.insertIndex : undefined,
              )
            }
            setPicker(null)
          }}
          title={
            picker.kind === 'replace'
              ? 'Replace this image'
              : picker.kind === 'mobile'
                ? 'Choose a phone-specific image'
                : 'Add images'
          }
        />
      ) : null}
    </div>
  )
}
