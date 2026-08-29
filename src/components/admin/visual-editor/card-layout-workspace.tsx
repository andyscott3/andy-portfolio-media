'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  breakPair,
  createPair,
  deriveRows,
  insertPlacement,
  swapPlacements,
  type SequencePlacement,
} from '@/lib/visual-sequence'
import type { GestureIntent } from '@/components/visual-editor-gestures'
import { fetchMedia, toId } from './api'
import type { EditorMedia } from './api'
import { MediaPicker } from './media-picker'
import { CardInspector } from './card-inspector'
import { Tray, type TrayDropIntent } from './tray'

export type CardProject = {
  id: string
  title: string
  slug: string
  coverImageId: string | null
  coverAlt: string
  coverUrl: string | null
  coverWidth: number
  coverHeight: number
  status: 'draft' | 'published'
}

export type CardPlacement = {
  id: string
  projectId: string
  pairSlot?: 'left' | 'right' | null
  scale?: number | null
}

/** Page-level controls shown beside the visual sequence they affect. */
export type PageSettings = {
  defaultLayoutMode: 'drift' | 'columns' | 'order'
  columns: number
  orderItemHeight: number
  maxWidth: number
}

type Snapshot = { placements: CardPlacement[] }

interface HistoryState {
  future: Snapshot[]
  past: Snapshot[]
  present: Snapshot
}

export type CardLayoutAdapter = {
  kind: 'homepage' | 'projectsIndex' | 'category'
  title: string
  /** Full-screen editor route (without leading /admin). */
  editorHref: string
  /** Return/details destination for the editor (or null when not applicable). */
  settingsHref: string | null
  /** Optional page-level controls that belong beside this sequence editor. */
  pageSettings?: {
    fetch: () => Promise<PageSettings>
    save: (settings: PageSettings) => Promise<{ ok: boolean; error?: string }>
  }
  /** Public preview path (relative, includes ?visualPreview=1). */
  previewPath: string
  /** Fetch the saved layout placements (payload row shape). */
  fetchPlacements: () => Promise<CardPlacement[]>
  /** Save the layout placements (payload row shape). */
  savePlacements: (placements: CardPlacement[]) => Promise<{ ok: boolean; error?: string }>
  /** Projects eligible for this page (all candidates; unplaced = not in layout). */
  fetchCandidates: () => Promise<CardProject[]>
}

function normalize(placements: CardPlacement[]): CardPlacement[] {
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
    pairSlot: (marks.get(String(placement.id)) as CardPlacement['pairSlot']) ?? null,
    scale: Math.min(1, Math.max(0.3, placement.scale ?? 1)),
  }))
}

export function CardLayoutWorkspace({ adapter }: { adapter: CardLayoutAdapter }) {
  const [candidates, setCandidates] = useState<CardProject[]>([])
  const [mediaById, setMediaById] = useState<Record<string, EditorMedia>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryState | null>(null)
  const [savedSnapshot, setSavedSnapshot] = useState('')
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [pageSettings, setPageSettings] = useState<PageSettings | null>(null)
  const [pageSettingsDirty, setPageSettingsDirty] = useState(false)
  const [pageSettingsState, setPageSettingsState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [picker, setPicker] = useState<null | { kind: 'cover'; projectId: string }>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [previewReady, setPreviewReady] = useState(false)
  const [hintDismissed, setHintDismissed] = useState(true)

  const placements = useMemo(() => history?.present.placements ?? [], [history])

  // ---- loading ---------------------------------------------------------------

  useEffect(() => {
    let cancelled = false
    async function load(): Promise<void> {
      try {
        const pageSettingsPromise: Promise<PageSettings | null> = adapter.pageSettings
          ? adapter.pageSettings.fetch().catch((): null => null)
          : Promise.resolve(null)
        const [loadedPlacements, loadedCandidates, mediaList, loadedPageSettings] = await Promise.all([
          adapter.fetchPlacements(),
          adapter.fetchCandidates(),
          fetchMedia(),
          pageSettingsPromise,
        ])
        if (cancelled) return
        setCandidates(loadedCandidates)
        const normalizedPlacements = normalize(loadedPlacements)
        setSavedSnapshot(JSON.stringify(normalizedPlacements))
        setHistory({
          future: [],
          past: [],
          present: { placements: normalizedPlacements },
        })
        const table: Record<string, EditorMedia> = {}
        for (const item of mediaList) table[item.id] = item
        setMediaById(table)
        if (loadedPageSettings) {
          setPageSettings(loadedPageSettings)
          setPageSettingsDirty(false)
          setPageSettingsState('saved')
        }
        try {
          setHintDismissed(window.localStorage.getItem('ved-hint-dismissed') === '1')
        } catch {
          setHintDismissed(false)
        }
      } catch (cause) {
        if (!cancelled) {
          setLoadError(cause instanceof Error ? cause.message : 'Could not load this layout')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [adapter])

  const placedIds = useMemo(() => new Set(placements.map((p) => p.projectId)), [placements])

  // ---- editor ↔ preview messaging ---------------------------------------------

  const postToPreview = useCallback((message: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(message, window.location.origin)
  }, [])

  useEffect(() => {
    if (!previewReady) return
    postToPreview({
      type: 'payload-live-preview',
      collectionSlug: adapter.kind === 'category' ? 'categories' : 'layout',
      data: {
        layout: placements.map((p) => ({
          id: p.id,
          project: p.projectId,
          pairSlot: p.pairSlot ?? null,
          scale: p.scale ?? 1,
        })),
        candidates: candidates.map((project) => ({
          id: project.id,
          title: project.title,
          slug: project.slug,
          coverImageId: project.coverImageId,
          coverUrl: project.coverUrl,
          coverAlt: project.coverAlt,
          coverWidth: project.coverWidth,
          coverHeight: project.coverHeight,
        })),
        pageSettings,
      },
    })
    postToPreview({ type: 'visual-editor:context', mediaById })
    postToPreview({ type: 'visual-editor:selected', id: selectedId })
  }, [placements, candidates, mediaById, pageSettings, postToPreview, previewReady, selectedId, adapter.kind])

  // ---- history -----------------------------------------------------------------

  const commit = useCallback((next: CardPlacement[]) => {
    setHistory((current) => {
      if (!current) return current
      return {
        future: [],
        past: [...current.past, current.present].slice(-100),
        present: { placements: normalize(next) },
      }
    })
    setSaveState('dirty')
  }, [])

  const patchPlacement = useCallback((placementId: string, patch: Partial<CardPlacement>) => {
    setHistory((current) => {
      if (!current) return current
      return {
        future: [],
        past: [...current.past, current.present].slice(-100),
        present: {
          placements: current.present.placements.map((placement) =>
            placement.id === placementId ? { ...placement, ...patch } : placement,
          ),
        },
      }
    })
    setSaveState('dirty')
  }, [])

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

  // ---- layout operations ----------------------------------------------------------

  const applyGestureIntent = useCallback(
    (intent: GestureIntent) => {
      switch (intent.kind) {
        case 'swap':
          commit(swapPlacements(placements, intent.sourceId, intent.targetId))
          break
        case 'insertBefore':
          commit(insertPlacement(placements, intent.sourceId, intent.targetRowId, 'before'))
          break
        case 'insertAfter':
          commit(insertPlacement(placements, intent.sourceId, intent.targetRowId, 'after'))
          break
        case 'pairLeft':
          commit(createPair(placements, intent.sourceId, intent.targetId, 'left'))
          break
        case 'pairRight':
          commit(createPair(placements, intent.sourceId, intent.targetId, 'right'))
          break
        case 'break':
          commit(breakPair(placements, intent.sourceId))
          break
      }
    },
    [commit, placements],
  )

  const applyTrayMove = useCallback(
    (intent: TrayDropIntent) => {
      if (intent.sourceId.startsWith('media:')) {
        const projectId = intent.sourceId.slice('media:'.length)
        const targetIndex = placements.findIndex((p) => p.id === intent.targetId)
        if (targetIndex < 0) return
        const fresh: CardPlacement = {
          id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          projectId,
          pairSlot: null,
          scale: 1,
        }
        const at = intent.kind === 'insertBefore' ? targetIndex : targetIndex + 1
        commit([...placements.slice(0, at), fresh, ...placements.slice(at)])
        setSelectedId(fresh.id)
        return
      }
      switch (intent.kind) {
        case 'swap':
          commit(swapPlacements(placements, intent.sourceId, intent.targetId))
          break
        case 'insertBefore':
          commit(insertPlacement(placements, intent.sourceId, intent.targetId, 'before'))
          break
        case 'insertAfter':
          commit(insertPlacement(placements, intent.sourceId, intent.targetId, 'after'))
          break
      }
    },
    [commit, placements],
  )

  const appendProjects = useCallback(
    (projectIds: string[]) => {
      const fresh: CardPlacement[] = projectIds.map((projectId, index) => ({
        id: `tmp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        projectId,
        pairSlot: index % 2 === 0 ? ('left' as const) : ('right' as const),
        scale: 1,
      }))
      commit(normalize([...placements, ...fresh]))
      if (fresh[0]) setSelectedId(fresh[0].id)
    },
    [commit, placements],
  )

  const swapPairSides = useCallback(
    (placementId: string) => {
      const rows = deriveRows(placements as SequencePlacement[])
      const row = rows.find(
        (candidate) =>
          candidate.type === 'pair' &&
          (String(candidate.left.id) === placementId || String(candidate.right.id) === placementId),
      )
      if (row?.type !== 'pair') return
      commit(swapPlacements(placements, String(row.left.id), String(row.right.id)))
    },
    [commit, placements],
  )

  const removePlacement = useCallback((placementId: string) => {
    commit(placements.filter((p) => p.id !== placementId))
    setSelectedId(null)
  }, [commit, placements])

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
        case 'payload-live-preview':
          if (data.ready === true) setPreviewReady(true)
          break
        case 'visual-editor:action': {
          const id = String(data.id)
          if (data.op === 'delete') removePlacement(id)
          break
        }
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [applyGestureIntent, removePlacement])

  // ---- keyboard -----------------------------------------------------------------------

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable === true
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

  // ---- unsaved guard -------------------------------------------------------------------

  const dirty =
    saveState === 'dirty' || saveState === 'error' || JSON.stringify(placements) !== savedSnapshot || pageSettingsDirty || pageSettingsState === 'error'

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // ---- saving ----------------------------------------------------------------------------

  const save = useCallback(async () => {
    if (saveState === 'saving') return
    setSaveState('saving')
    setSaveError(null)
    const result = await adapter.savePlacements(normalize(placements))
    if (result.ok) {
      setSavedSnapshot(JSON.stringify(normalize(placements)))
      setSaveState('saved')
    } else {
      setSaveState('error')
      setSaveError(result.error ?? 'Save failed')
    }
  }, [adapter, placements, saveState])

  const savePageSettings = useCallback(async () => {
    if (!adapter.pageSettings || !pageSettings || pageSettingsState === 'saving') return true
    setPageSettingsState('saving')
    setSaveError(null)
    const result = await adapter.pageSettings.save(pageSettings)
    if (result.ok) {
      setPageSettingsDirty(false)
      setPageSettingsState('saved')
      return true
    }
    setPageSettingsState('error')
    setSaveError(result.error ?? 'Could not save page settings')
    return false
  }, [adapter, pageSettings, pageSettingsState])

  const saveAll = useCallback(async () => {
    const layoutWasDirty = saveState !== 'saved' || JSON.stringify(placements) !== savedSnapshot
    if (layoutWasDirty) await save()
    if (pageSettingsDirty || pageSettingsState === 'error') await savePageSettings()
  }, [pageSettingsDirty, pageSettingsState, placements, save, savePageSettings, saveState, savedSnapshot])

  // ---- derived ------------------------------------------------------------------------------

  const projectById = useMemo(() => {
    const table: Record<string, CardProject> = {}
    for (const project of candidates) table[project.id] = project
    return table
  }, [candidates])

  const selectedPlacement =
    selectedId != null ? placements.find((p) => p.id === selectedId) ?? null : null
  const selectedProject = selectedPlacement ? projectById[selectedPlacement.projectId] ?? null : null
  const unplaced = candidates.filter((project) => !placedIds.has(project.id))

  if (loadError) {
    return (
      <div className="ved-shell">
        <div className="ved-loading">
          <p role="alert">{loadError}</p>
          <Link href="/admin">Back to admin</Link>
        </div>
      </div>
    )
  }

  return (
    <div className={`ved-shell${device === 'mobile' ? ' ved-shell--mobile' : ''}`}>
      <header className="ved-toolbar">
        <div className="ved-toolbar__group">
          <Link
            className="ved-btn"
            href={adapter.settingsHref ?? '/admin'}
            onClick={(event) => {
              if (dirty && !window.confirm('Discard unsaved changes?')) event.preventDefault()
            }}
          >
            ← Exit
          </Link>
          <span className="ved-toolbar__title">{adapter.title}</span>
          <span className="ved-savestate" data-state={saveState}>
            {saveState === 'saved' && !dirty && '✓ Saved'}
            {(saveState === 'dirty' || pageSettingsDirty) && 'Unsaved changes'}
            {saveState === 'saving' && 'Saving…'}
            {(saveState === 'error' || pageSettingsState === 'error') && 'Save failed'}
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
          <button className="ved-btn" disabled={unplaced.length === 0} onClick={() => appendProjects(unplaced.map((p) => p.id))} title="Add all unplaced projects to the end" type="button">
            + Add all unplaced ({unplaced.length})
          </button>
          <button className="ved-btn ved-btn--primary" disabled={!dirty || saveState === 'saving' || pageSettingsState === 'saving'} onClick={() => void saveAll()} type="button">
            {saveState === 'saving' || pageSettingsState === 'saving' ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </header>

      {saveError ? <p className="ved-error" role="alert">{saveError}</p> : null}

      <div className="ved-body">
        <Tray
          coverImageId={null}
          mediaById={mediaById}
          onAddImages={() => {
            const nextUnplaced = candidates.filter((p) => !placedIds.has(p.id))
            if (nextUnplaced[0]) appendProjects([nextUnplaced[0].id])
          }}
          onAppendMedia={(mediaId) => {
            // Unplaced tray uses media ids; map back to a project by cover.
            const project = candidates.find((p) => p.coverImageId === mediaId)
            if (project) appendProjects([project.id])
          }}
          onMove={applyTrayMove}
          onSelect={setSelectedId}
          project={{
            id: adapter.kind,
            title: adapter.title,
            slug: adapter.kind,
            status: 'published',
            gallery: placements.map((p) => ({
              id: p.id,
              imageId: projectById[p.projectId]?.coverImageId ?? p.projectId,
              pairSlot: p.pairSlot ?? null,
              scale: p.scale ?? 1,
              altOverride: '',
              captionOverride: '',
            })),
          }}
          selectedId={selectedId}
        />

        <main className="ved-preview">
          <iframe
            key={`${adapter.previewPath}-${device}`}
            className="ved-preview__frame"
            onLoad={() => setPreviewReady(false)}
            ref={iframeRef}
            src={adapter.previewPath}
            title="Page editor"
          />
          {!hintDismissed ? (
            <div className="ved-hint" role="note">
              Drag onto a card to swap. Drag between cards to insert. Drag beside a single card to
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

        <CardInspector
          mediaById={mediaById}
          onBreakPair={() => selectedPlacement && commit(breakPair(placements, selectedPlacement.id))}
          onEditAllSettingsHref={adapter.kind === 'category' ? adapter.settingsHref : null}
          onOpenProject={(projectId) => window.open(`/admin/visual/projects/${projectId}`, '_blank')}
          onOpenPublic={(slug) => window.open(`/projects/${slug}`, '_blank')}
          onRemovePlacement={() => selectedPlacement && removePlacement(selectedPlacement.id)}
          onResetScale={() => selectedPlacement && patchPlacement(selectedPlacement.id, { scale: 1 })}
          onSetCover={(projectId) => setPicker({ kind: 'cover', projectId })}
          onSwapSides={() => selectedPlacement && swapPairSides(selectedPlacement.id)}
          onUpdateScale={(scale) => selectedPlacement && patchPlacement(selectedPlacement.id, { scale })}
          pageSettings={pageSettings}
          pageSettingsDirty={pageSettingsDirty}
          pageSettingsState={pageSettingsState}
          onSavePageSettings={() => void savePageSettings()}
          onUpdatePageSettings={(patch) => {
            setPageSettings((current) => (current ? { ...current, ...patch } : current))
            setPageSettingsDirty(true)
            setPageSettingsState('dirty')
            setSaveError(null)
          }}
          placement={selectedPlacement}
          project={selectedProject}
          projectById={projectById}
        />
      </div>

      {picker ? (
        <MediaPicker
          allowMultiple={false}
          onClose={() => setPicker(null)}
          onSelect={async (chosen) => {
            const media = chosen[0]
            if (media) {
              // Changing a project cover updates the Project itself, so every
              // index placement that references it stays consistent.
              const response = await fetch(`/api/projects/${picker.projectId}`, {
                method: 'PATCH',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ coverImage: toId(media.id) }),
              })
              if (response.ok) {
                setCandidates((current) =>
                  current.map((project) =>
                    project.id === picker.projectId
                      ? { ...project, coverImageId: media.id, coverUrl: media.url ?? null }
                      : project,
                  ),
                )
              }
            }
            setPicker(null)
          }}
          title="Choose a new cover image"
        />
      ) : null}
    </div>
  )
}
