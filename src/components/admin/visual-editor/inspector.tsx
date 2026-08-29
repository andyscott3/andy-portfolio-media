'use client'

import { useState } from 'react'

import { clampScale, formatScale, SCALE_LIMITS } from '@/lib/visual-sequence'
import type { EditorMedia, EditorPlacement, EditorProject } from './api'
import type { MediaEdits } from './workspace'
import { CropPreview, FocalPointPicker } from './focal-point'

function formatKB(bytes?: number | null): string {
  if (!bytes) return ''
  return `${Math.max(1, Math.round(bytes / 1024))}KB`
}

export function Inspector({
  activeIndex,
  coverImageId,
  mediaById,
  mobileMedia,
  onBreakPair,
  onChangeAltOverride,
  onChangeCaptionOverride,
  onChooseMobileImage,
  onEditAllSettingsHref,
  onNext,
  onOpenMedia,
  onPrev,
  onRemoveMobileImage,
  onRemovePlacement,
  onReplaceImage,
  onResetScale,
  onSetAsCover,
  onSwapSides,
  onUpdateMediaField,
  onUpdateFocal,
  onUpdateScale,
  project,
  selectedPlacement,
}: {
  activeIndex: number
  coverImageId: string | null
  mediaById: Record<string, EditorMedia>
  mobileMedia: EditorMedia | null
  onBreakPair: () => void
  onChangeAltOverride: (value: string) => void
  onChangeCaptionOverride: (value: string) => void
  onChooseMobileImage: () => void
  onEditAllSettingsHref: string
  onNext: () => void
  onOpenMedia: (mediaId: string) => void
  onPrev: () => void
  onRemoveMobileImage: () => void
  onRemovePlacement: () => void
  onReplaceImage: () => void
  onResetScale: () => void
  onSetAsCover: () => void
  onSwapSides: () => void
  onUpdateMediaField: (mediaId: string, patch: Partial<MediaEdits>) => void
  onUpdateFocal: (mediaId: string, x: number, y: number) => void
  onUpdateScale: (scale: number) => void
  project: EditorProject
  selectedPlacement: EditorPlacement | null
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)

  const total = project.gallery.length

  const settingsSummary = (
    <section className="ved-insp__settings">
      <button
        aria-expanded={settingsOpen}
        className="ved-insp__settings-toggle"
        onClick={() => setSettingsOpen((open) => !open)}
        type="button"
      >
        Project settings
        <span aria-hidden="true">{settingsOpen ? '⌃' : '⌄'}</span>
      </button>
      {settingsOpen ? (
        <div className="ved-insp__settings-body">
          <div className="ved-kv"><span>Title</span><b>{project.title}</b></div>
          {project.client ? <div className="ved-kv"><span>Client</span><b>{project.client}</b></div> : null}
          {project.year ? <div className="ved-kv"><span>Year</span><b>{project.year}</b></div> : null}
          <div className="ved-kv">
            <span>Status</span>
            <b>
              <span className={`ved-chip ved-chip--${project.status}`}>
                {project.status === 'published' ? 'Published' : 'Draft'}
              </span>
            </b>
          </div>
          <div className="ved-kv"><span>Slug</span><b>{project.slug}</b></div>
          <a className="ved-insp__edit-all" href={onEditAllSettingsHref}>
            Edit all settings →
          </a>
        </div>
      ) : null}
    </section>
  )

  if (!selectedPlacement) {
    return (
      <aside className="ved-insp">
        <div className="ved-insp__empty">
          <p>Select a photograph to edit it.</p>
          <p className="ved-muted">
            Drag onto an image to swap. Drag between images to insert. Drag beside an image to
            create a two-up row.
          </p>
        </div>
        {settingsSummary}
      </aside>
    )
  }

  const media = mediaById[selectedPlacement.imageId] ?? null
  const focalX = media?.focalPoint?.x ?? 0.5
  const focalY = media?.focalPoint?.y ?? 0.5
  const doNotCrop = media?.doNotCrop ?? false
  const isCover = coverImageId === selectedPlacement.imageId

  return (
    <aside className="ved-insp">
      {/* Image -------------------------------------------------------------- */}
      <header className="ved-insp__counter">
        <span>
          IMAGE {activeIndex + 1} OF {total}
        </span>
        <span className="ved-insp__pager">
          <button aria-label="Previous image" disabled={activeIndex <= 0} onClick={onPrev} type="button">‹</button>
          <button aria-label="Next image" disabled={activeIndex >= total - 1} onClick={onNext} type="button">›</button>
        </span>
      </header>

      <section className="ved-insp__group ved-insp__group--appearance">
        <div className="ved-insp__group-heading">
          <h2>This appearance</h2>
          <p>Changes here apply only to this image in this project.</p>
        </div>

        <section className="ved-insp__block">
          <h3 className="ved-sectiontitle">Image in this project</h3>
          <div className="ved-slider">
            <span className="ved-slider__label">Scale</span>
            <span className="ved-slider__value">{formatScale(selectedPlacement.scale)}</span>
            <input
              aria-label="Scale"
              max={SCALE_LIMITS.max}
              min={SCALE_LIMITS.min}
              onChange={(event) => onUpdateScale(Number(event.target.value))}
              step={SCALE_LIMITS.step}
              type="range"
              value={clampScale(selectedPlacement.scale)}
            />
            <div className="ved-slider__under">
              <span />
              <button className="ved-linkbtn" onClick={onResetScale} type="button">Reset scale</button>
            </div>
          </div>

          <div className="ved-insp__actions">
            <button className="ved-btn ved-btn--dark" disabled={isCover} onClick={onSetAsCover} type="button">
              {isCover ? '★ Cover' : 'Set as cover'}
            </button>
            <button className="ved-btn" onClick={onReplaceImage} type="button">Replace image</button>
          </div>
        </section>

        <section className="ved-insp__block">
          <h3 className="ved-sectiontitle">Text overrides</h3>
          <label className="ved-input ved-input--override">
            <span>Alt text for this project</span>
            <input
              placeholder="Leave blank to use the Media library default"
              onChange={(event) => onChangeAltOverride(event.target.value)}
              value={selectedPlacement.altOverride ?? ''}
            />
          </label>
          <label className="ved-input ved-input--override">
            <span>Caption for this project</span>
            <textarea
              placeholder="Leave blank to use the Media library default"
              rows={2}
              value={selectedPlacement.captionOverride ?? ''}
              onChange={(event) => onChangeCaptionOverride(event.target.value)}
            />
          </label>
        </section>

        <section className="ved-insp__block">
          <h3 className="ved-sectiontitle">Phone image</h3>
          {mobileMedia ? (
            <div className="ved-mobile-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={mobileMedia.url ?? ''} />
              <span className="ved-mobile-card__name">
                {mobileMedia.filename}
                <small>
                  {formatKB(mobileMedia.fileSize)}
                  {mobileMedia.width ? ` • ${mobileMedia.width}×${mobileMedia.height}` : ''}
                </small>
              </span>
              <button aria-label="Remove phone image" className="ved-mobile-card__remove" onClick={onRemoveMobileImage} type="button">×</button>
            </div>
          ) : (
            <button className="ved-pick" onClick={onChooseMobileImage} type="button">
              Choose a phone-specific image…
            </button>
          )}
          <p className="ved-hintline">Optional replacement used for this project on phones.</p>
        </section>

        <section className="ved-insp__block">
          <h3 className="ved-sectiontitle">Placement</h3>
          <div className="ved-kv">
            <span>Row</span>
            <b>{selectedPlacement.pairSlot ? 'Two-up' : 'Single'}</b>
          </div>
          {selectedPlacement.pairSlot ? (
            <>
              <div className="ved-kv"><span>Side</span><b className="ved-capitalize">{selectedPlacement.pairSlot}</b></div>
              <div className="ved-insp__actions">
                <button className="ved-btn" onClick={onSwapSides} type="button">Swap sides</button>
                <button className="ved-btn" onClick={onBreakPair} type="button">Break apart</button>
              </div>
            </>
          ) : null}
          <div className="ved-insp__actions">
            <button className="ved-btn ved-btn--danger" onClick={onRemovePlacement} type="button">
              Remove from project
            </button>
          </div>
        </section>
      </section>

      <section className="ved-insp__group ved-insp__group--media-defaults">
        <div className="ved-insp__group-heading">
          <h2>Media library defaults</h2>
          <p>Changes here affect every use of this image.</p>
        </div>

        <section className="ved-insp__block">
          <h3 className="ved-sectiontitle">Crop and focus</h3>
          {media?.url ? (
            <FocalPointPicker
              onChange={(nextX, nextY) => onUpdateFocal(media.id, nextX, nextY)}
              url={media.url}
              x={focalX}
              y={focalY}
            />
          ) : null}
          <p className="ved-hintline">Drag the target to set the default crop focus for this image.</p>

          <div className="ved-crop-row">
            <CropPreview
              doNotCrop={doNotCrop}
              focalX={focalX}
              focalY={focalY}
              label="Vertical crop"
              ratio={4 / 5}
              url={media?.url}
            />
            <CropPreview
              doNotCrop={doNotCrop}
              focalX={focalX}
              focalY={focalY}
              label="Horizontal crop"
              ratio={16 / 9}
              url={media?.url}
            />
          </div>

          <label className="ved-check">
            <input
              checked={doNotCrop}
              onChange={(event) =>
                media && onUpdateMediaField(media.id, { doNotCrop: event.target.checked })
              }
              type="checkbox"
            />
            <span>Show full image by default (skip cropping)</span>
          </label>
        </section>

        <section className="ved-insp__block">
          <h3 className="ved-sectiontitle">Default text</h3>
          <label className="ved-input">
            <span>Alt text</span>
            <input
              onChange={(event) =>
                media && onUpdateMediaField(media.id, { alt: event.target.value })
              }
              value={media?.alt ?? ''}
            />
            <small>Used everywhere unless a project-specific override is set above.</small>
          </label>
          <label className="ved-input">
            <span>Caption</span>
            <textarea
              rows={2}
              value={media?.caption ?? ''}
              onChange={(event) =>
                media && onUpdateMediaField(media.id, { caption: event.target.value })
              }
            />
            <small>Used everywhere unless a project-specific override is set above.</small>
          </label>
          <label className="ved-input">
            <span>Credit / copyright</span>
            <input
              onChange={(event) =>
                media && onUpdateMediaField(media.id, { credit: event.target.value })
              }
              value={media?.credit ?? ''}
            />
          </label>
        </section>

        {/* Advanced / escape hatch ------------------------------------------------------ */}
        <section className="ved-insp__advanced">
          <button className="ved-linkbtn" onClick={() => setShowAdvanced((open) => !open)} type="button">
            {showAdvanced ? 'Hide' : 'Show'} advanced media details
          </button>
          {showAdvanced ? (
            <div className="ved-advanced">
              <div className="ved-kv"><span>Focal X</span><b>{focalX.toFixed(3)}</b></div>
              <div className="ved-kv"><span>Focal Y</span><b>{focalY.toFixed(3)}</b></div>
              {media ? (
                <button className="ved-linkbtn" onClick={() => onOpenMedia(media.id)} type="button">
                  Open full Media record →
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      </section>

      {settingsSummary}
    </aside>
  )
}
