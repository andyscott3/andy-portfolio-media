'use client'

import { useState } from 'react'

import { clampScale, formatScale, SCALE_LIMITS } from '@/lib/visual-sequence'
import type { EditorMedia } from './api'
import type { CardPlacement, CardProject, PageSettings } from './card-layout-workspace'

export function CardInspector({
  mediaById,
  onBreakPair,
  onEditAllSettingsHref,
  onOpenProject,
  onOpenPublic,
  onRemovePlacement,
  onResetScale,
  onSetCover,
  onSwapSides,
  onUpdateScale,
  placement,
  project,
  projectById,
  pageSettings,
  pageSettingsDirty,
  pageSettingsState,
  onSavePageSettings,
  onUpdatePageSettings,
}: {
  mediaById: Record<string, EditorMedia>
  onBreakPair: () => void
  onEditAllSettingsHref: string | null
  onOpenProject: (projectId: string) => void
  onOpenPublic: (slug: string) => void
  onRemovePlacement: () => void
  onResetScale: () => void
  onSetCover: (projectId: string) => void
  onSwapSides: () => void
  onUpdateScale: (scale: number) => void
  placement: CardPlacement | null
  project: CardProject | null
  projectById: Record<string, CardProject>
  pageSettings: PageSettings | null
  pageSettingsDirty: boolean
  pageSettingsState: 'saved' | 'dirty' | 'saving' | 'error'
  onSavePageSettings: () => void
  onUpdatePageSettings: (patch: Partial<PageSettings>) => void
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)

  const settingsSummary = (
    <section className="ved-insp__settings">
      <button
        aria-expanded={settingsOpen}
        className="ved-insp__settings-toggle"
        onClick={() => setSettingsOpen((open) => !open)}
        type="button"
      >
        Layout settings
        <span aria-hidden="true">{settingsOpen ? '⌃' : '⌄'}</span>
      </button>
      {settingsOpen ? (
        <div className="ved-insp__settings-body">
          <div className="ved-kv"><span>Placed</span><b>{Object.keys(projectById).filter((id) => Object.values(projectById).find((p) => p.id === id)).length}</b></div>
          <div className="ved-kv"><span>Eligible</span><b>{Object.keys(projectById).length}</b></div>
          {onEditAllSettingsHref ? (
            <a className="ved-insp__edit-all" href={onEditAllSettingsHref}>
              Open page settings →
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  )

  const pageSettingsPanel = pageSettings ? (
    <section className="ved-insp__settings ved-insp__page-settings">
      <div className="ved-insp__settings-heading">
        <div>
          <h3 className="ved-sectiontitle">Homepage display</h3>
          <p className="ved-muted">These controls affect the homepage gallery.</p>
        </div>
        {pageSettingsDirty ? <span className="ved-savestate" data-state="dirty">Unsaved</span> : null}
      </div>
      <label className="ved-field-row">
        <span>Default gallery mode</span>
        <select
          value={pageSettings.defaultLayoutMode}
          onChange={(event) => onUpdatePageSettings({ defaultLayoutMode: event.target.value as PageSettings['defaultLayoutMode'] })}
        >
          <option value="drift">Drift</option>
          <option value="columns">Columns</option>
          <option value="order">Row</option>
        </select>
      </label>
      <label className="ved-field-row">
        <span>Columns</span>
        <input
          max={8}
          min={1}
          onChange={(event) => onUpdatePageSettings({ columns: Number(event.target.value) || 1 })}
          type="number"
          value={pageSettings.columns}
        />
      </label>
      <label className="ved-field-row">
        <span>Row image height</span>
        <input
          max={600}
          min={80}
          onChange={(event) => onUpdatePageSettings({ orderItemHeight: Number(event.target.value) || 80 })}
          type="number"
          value={pageSettings.orderItemHeight}
        />
      </label>
      <label className="ved-field-row">
        <span>Gallery width (%)</span>
        <input
          max={100}
          min={40}
          onChange={(event) => onUpdatePageSettings({ maxWidth: Number(event.target.value) || 40 })}
          type="number"
          value={pageSettings.maxWidth}
        />
      </label>
      <button className="ved-btn ved-btn--primary" disabled={!pageSettingsDirty || pageSettingsState === 'saving'} onClick={onSavePageSettings} type="button">
        {pageSettingsState === 'saving' ? 'Saving…' : 'Save homepage settings'}
      </button>
    </section>
  ) : null

  if (!placement || !project) {
    return (
      <aside className="ved-insp">
        <div className="ved-insp__empty">
          <p>Select a project card to edit it.</p>
          <p className="ved-muted">
            Drag onto a card to swap. Drag between cards to insert. Drag beside a single card to
            create a two-up row.
          </p>
        </div>
        {settingsSummary}
        {pageSettingsPanel}
      </aside>
    )
  }

  const cover = project.coverUrl ? mediaById[project.coverImageId ?? ''] ?? null : null

  return (
    <aside className="ved-insp">
      <header className="ved-insp__counter">
        <span>PROJECT CARD</span>
      </header>

      <div className="ved-insp__hero">
        {cover?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt={project.coverAlt} src={cover.url} />
        ) : null}
      </div>
      <p className="ved-insp__file">{project.title}</p>

      <section className="ved-insp__block">
        <div className="ved-slider">
          <span className="ved-slider__label">Scale</span>
          <span className="ved-slider__value">{formatScale(placement.scale)}</span>
          <input
            aria-label="Scale"
            max={SCALE_LIMITS.max}
            min={SCALE_LIMITS.min}
            onChange={(event) => onUpdateScale(Number(event.target.value))}
            step={SCALE_LIMITS.step}
            type="range"
            value={clampScale(placement.scale)}
          />
          <div className="ved-slider__under">
            <span />
            <button className="ved-linkbtn" onClick={onResetScale} type="button">Reset scale</button>
          </div>
        </div>
      </section>

      <section className="ved-insp__block">
        <h3 className="ved-sectiontitle">Placement</h3>
        <div className="ved-kv">
          <span>Row</span>
          <b>{placement.pairSlot ? 'Two-up' : 'Single'}</b>
        </div>
        {placement.pairSlot ? (
          <>
            <div className="ved-kv"><span>Side</span><b className="ved-capitalize">{placement.pairSlot}</b></div>
            <div className="ved-insp__actions">
              <button className="ved-btn" onClick={onSwapSides} type="button">Swap sides</button>
              <button className="ved-btn" onClick={onBreakPair} type="button">Break apart</button>
            </div>
          </>
        ) : null}
        <div className="ved-insp__actions">
          <button className="ved-btn ved-btn--danger" onClick={onRemovePlacement} type="button">
            Remove from this page
          </button>
        </div>
      </section>

      <section className="ved-insp__block">
        <h3 className="ved-sectiontitle">Cover source</h3>
        <div className="ved-kv"><span>Desktop cover</span><b>{project.coverUrl ? 'Set' : 'Not set'}</b></div>
        <div className="ved-insp__actions">
          <button className="ved-btn" onClick={() => onSetCover(project.id)} type="button">
            Change cover…
          </button>
          <button className="ved-btn" onClick={() => onOpenProject(project.id)} type="button">
            Open project
          </button>
        </div>
      </section>

      <section className="ved-insp__advanced">
        <button className="ved-linkbtn" onClick={() => onOpenPublic(project.slug)} type="button">
          View public project page ↗
        </button>
      </section>

      {settingsSummary}
      {pageSettingsPanel}
    </aside>
  )
}
