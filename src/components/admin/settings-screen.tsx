'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { fetchMedia, toId } from './visual-editor/api'
import type { EditorMedia } from './visual-editor/api'
import { MediaPicker } from './visual-editor/media-picker'

type Option = { id: string; name?: string | null; title?: string | null }

type SettingsDoc = {
  id: string
  title: string
  slug: string
  status: 'draft' | 'published'
  client: string | null
  year: number | null
  shortDescription: string | null
  categories: number[] | string[]
  relatedProjects: number[] | string[]
  coverImage: number | string | null
  mobileCoverImage: number | string | null
  showOnHomepage: boolean
  galleryPresentation: {
    defaultMode?: 'drift' | 'columns' | 'order' | null
    columns?: number | null
    gap?: number | null
    maxWidth?: number | null
  } | null
  gallery: Array<{ id?: unknown; image?: number | string | null }> | null
  scrubImages: Array<{ id?: unknown; image?: number | string | null }> | null
  homepageImages: Array<{ id?: unknown; image?: number | string | null }> | null
  credits: Array<{ id?: unknown; role?: string | null; name?: string | null }> | null
  seo: {
    title?: string | null
    description?: string | null
    socialImage?: number | string | null
  } | null
}

type PickerTarget = 'coverImage' | 'mobileCoverImage' | 'seoSocialImage' | null

export type ProjectEditorMode = 'gallery' | 'details'

const asId = (value: unknown): string =>
  typeof value === 'number'
    ? String(value)
    : typeof value === 'string'
      ? value
      : ''

/**
 * Project Details mode. Gallery sequencing remains in the sibling Gallery
 * mode, but both modes share one project editor route and publish controls.
 */
export function ProjectSettingsScreen({
  projectId,
  embedded = false,
  onModeChange,
  onSaved,
}: {
  projectId: string
  embedded?: boolean
  onModeChange?: (mode: ProjectEditorMode) => void
  onSaved?: () => void
}) {
  const [doc, setDoc] = useState<SettingsDoc | null>(null)
  const [mediaById, setMediaById] = useState<Record<string, EditorMedia>>({})
  const [categories, setCategories] = useState<Option[]>([])
  const [projects, setProjects] = useState<Option[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<'idle' | 'ok' | 'fail'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState<PickerTarget>(null)
  const [scrubOrder, setScrubOrder] = useState<string[]>([])
  const [homepageOrder, setHomepageOrder] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [docRes, catRes, projRes, mediaList] = (await Promise.all([
          fetch(`/api/projects/${projectId}?depth=0`, { credentials: 'same-origin' }).then((r) => r.json()),
          fetch('/api/categories?limit=100', { credentials: 'same-origin' }).then((r) => r.json()),
          fetch(`/api/projects?limit=200&depth=0`, { credentials: 'same-origin' }).then((r) => r.json()),
          fetchMedia(),
        ])) as [
          Record<string, unknown>,
          { docs?: Option[] },
          { docs?: Option[] },
          EditorMedia[],
        ] as unknown as [
          SettingsDoc,
          { docs?: Option[] },
          { docs?: Option[] },
          EditorMedia[],
        ]
        if (cancelled) return
        setDoc({
          ...docRes,
          categories: docRes.categories ?? [],
          relatedProjects: docRes.relatedProjects ?? [],
          gallery: docRes.gallery ?? [],
          scrubImages: docRes.scrubImages ?? [],
          homepageImages: docRes.homepageImages ?? [],
          credits: docRes.credits ?? [],
          showOnHomepage: docRes.showOnHomepage === true,
          galleryPresentation: docRes.galleryPresentation ?? {
            defaultMode: 'drift',
            columns: 4,
            gap: 48,
            maxWidth: 100,
          },
          seo: docRes.seo ?? {},
        })
        setScrubOrder(
          ((docRes as SettingsDoc).scrubImages ?? [])
            .map((row) => asId(row.image))
            .filter(Boolean),
        )
        setHomepageOrder(
          ((docRes as SettingsDoc).homepageImages ?? [])
            .map((row) => asId(row.image))
            .filter(Boolean),
        )
        setCategories(
          (catRes.docs ?? []).map((d) => ({ id: String(d.id), name: d.name ?? '' })),
        )
        setProjects(
          (projRes.docs ?? [])
            .filter((d: Option) => String(d.id) !== String(projectId))
            .map((d: Option) => ({ id: String(d.id), title: d.title })),
        )
        const table: Record<string, EditorMedia> = {}
        for (const item of mediaList) table[item.id] = item
        setMediaById(table)
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load project')
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [projectId])

  // Details is rendered inside the visual-editor workspace, so the workspace's
  // gallery guard cannot see edits made here. Keep a single browser-level guard
  // for this mode and remove it as soon as a save succeeds.
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const update = useCallback((patch: Partial<SettingsDoc>) => {
    setDoc((current) => (current ? { ...current, ...patch } : current))
    setDirty(true)
    setSavedAt('idle')
  }, [])

  const toggleRelation = useCallback(
    (field: 'categories' | 'relatedProjects', id: string) => {
      setDoc((current) => {
        if (!current) return current
        const list = current[field].map(String)
        const next = list.includes(id) ? list.filter((v) => v !== id) : [...list, id]
        return { ...current, [field]: next }
      })
      setDirty(true)
      setSavedAt('idle')
    },
    [],
  )

  const save = useCallback(async (requestedStatus?: 'draft' | 'published') => {
    if (!doc || saving) return
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: doc.title,
          slug: doc.slug,
          status: requestedStatus ?? doc.status,
          client: doc.client ?? '',
          year: doc.year,
          shortDescription: doc.shortDescription ?? '',
          showOnHomepage: doc.showOnHomepage,
          galleryPresentation: doc.galleryPresentation ?? {},
          categories: doc.categories.map((id) => toId(String(id))),
          relatedProjects: doc.relatedProjects.map((id) => toId(String(id))),
          coverImage: toId(asId(doc.coverImage)),
          mobileCoverImage: toId(asId(doc.mobileCoverImage)),
          scrubImages: scrubOrder.map((imageId) => {
            const existing = (doc.scrubImages ?? []).find((row) => asId(row.image) === imageId)
            return {
              ...(existing?.id != null ? { id: existing.id } : {}),
              image: toId(imageId),
            }
          }),
          homepageImages: homepageOrder.map((imageId) => {
            const existing = (doc.homepageImages ?? []).find((row) => asId(row.image) === imageId)
            return {
              ...(existing?.id != null ? { id: existing.id } : {}),
              image: toId(imageId),
            }
          }),
          credits: (doc.credits ?? []).map((credit) => ({
            ...(credit.id != null ? { id: credit.id } : {}),
            role: credit.role ?? '',
            name: credit.name ?? '',
          })),
          seo: {
            title: doc.seo?.title ?? '',
            description: doc.seo?.description ?? '',
            socialImage: toId(asId(doc.seo?.socialImage)),
          },
        }),
      })
      if (!response.ok) {
        const body = (await response.json().catch((): null => null)) as {
          errors?: Array<{ message?: string }>
        } | null
        throw new Error(
          body?.errors?.map((e) => e.message).join(', ') ??
            `Save failed (${response.status})`,
        )
      }
      setDoc((current) =>
        current ? { ...current, status: requestedStatus ?? current.status } : current,
      )
      setDirty(false)
      setSavedAt('ok')
      onSaved?.()
    } catch (cause) {
      setSavedAt('fail')
      setError(cause instanceof Error ? cause.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }, [doc, homepageOrder, onSaved, projectId, saving, scrubOrder])

  const changeMode = useCallback(
    (mode: ProjectEditorMode) => {
      if (dirty && !window.confirm('Discard unsaved changes?')) return
      onModeChange?.(mode)
    },
    [dirty, onModeChange],
  )

  const mediaLabel = useMemo(
    () => (id: unknown) => {
      const key = asId(id)
      const media = mediaById[key]
      return media?.alt || media?.filename || '—'
    },
    [mediaById],
  )

  if (error && !doc) {
    return (
      <div className="ved-settings">
        <p className="ved-error" role="alert">{error}</p>
      </div>
    )
  }

  if (!doc) {
    return <div className="ved-settings"><p className="ved-muted">Loading settings…</p></div>
  }

  return (
    <div className="ved-settings">
      <header className="ved-settings__top">
        <div className="ved-settings__heading">
          {embedded ? (
            <div aria-label="Project editor mode" className="ved-seg" role="group">
              <button aria-pressed={false} onClick={() => changeMode('gallery')} type="button">
                Gallery
              </button>
              <button aria-pressed type="button">
                Details
              </button>
            </div>
          ) : (
            <Link
              className="ved-open-link"
              href={`/admin/visual/projects/${projectId}`}
              onClick={(event) => {
                if (dirty && !window.confirm('Discard unsaved changes?')) event.preventDefault()
              }}
            >
              ← Gallery
            </Link>
          )}
          <h1>{doc.title}</h1>
          <span className={`ved-chip ved-chip--${doc.status}`}>
            {doc.status === 'published' ? 'Published' : 'Draft'}
          </span>
          {dirty ? (
            <span className="ved-savestate" data-state="dirty">Unsaved changes</span>
          ) : savedAt === 'ok' ? (
            <span className="ved-savestate" data-state="saved">✓ Saved</span>
          ) : savedAt === 'fail' ? (
            <span className="ved-savestate" data-state="error">Save failed</span>
          ) : null}
        </div>
        <div className="ved-toolbar__group">
          <button
            className="ved-btn"
            disabled={saving || (!dirty && doc.status === 'draft')}
            onClick={() => void save('draft')}
            type="button"
          >
            {saving ? 'Saving…' : 'Save draft'}
          </button>
          <button
            className="ved-btn ved-btn--primary"
            disabled={saving || (!dirty && doc.status === 'published')}
            onClick={() => void save('published')}
            type="button"
          >
            {saving ? 'Saving…' : doc.status === 'published' ? 'Update' : 'Publish'}
          </button>
        </div>
      </header>

      {error ? <p className="ved-error" role="alert">{error}</p> : null}

      <div className="ved-settings__body">
        <section className="ved-card">
          <h2>Project</h2>
          <label className="ved-field-row">
            <span>Title</span>
            <input value={doc.title} onChange={(e) => update({ title: e.target.value })} />
          </label>
          <label className="ved-field-row">
            <span>Short description</span>
            <textarea rows={2} value={doc.shortDescription ?? ''} onChange={(e) => update({ shortDescription: e.target.value })} />
          </label>
          <div className="ved-field-grid">
            <label className="ved-field-row">
              <span>Client</span>
              <input value={doc.client ?? ''} onChange={(e) => update({ client: e.target.value })} />
            </label>
            <label className="ved-field-row">
              <span>Year</span>
              <input inputMode="numeric" value={doc.year ?? ''} onChange={(e) => update({ year: Number(e.target.value) || null })} />
            </label>
          </div>
          <label className="ved-check">
            <input
              checked={doc.showOnHomepage}
              onChange={(event) => update({ showOnHomepage: event.target.checked })}
              type="checkbox"
            />
            <span>Include this project on the homepage</span>
          </label>
          <div className="ved-field-row">
            <span>Categories</span>
            <div className="ved-chips">
              {categories.map((category) => {
                const active = doc.categories.map(String).includes(category.id)
                return (
                  <button
                    aria-pressed={active}
                    className={`ved-tag${active ? ' is-active' : ''}`}
                    key={category.id}
                    onClick={() => toggleRelation('categories', category.id)}
                    type="button"
                  >
                    {category.name}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <section className="ved-card">
          <h2>Gallery defaults</h2>
          <p className="ved-muted">These defaults apply to the public project page. You can still adjust individual placements in Gallery mode.</p>
          <div className="ved-field-grid">
            <label className="ved-field-row">
              <span>Default layout</span>
              <select
                value={doc.galleryPresentation?.defaultMode ?? 'drift'}
                onChange={(event) =>
                  update({
                    galleryPresentation: {
                      ...doc.galleryPresentation,
                      defaultMode: event.target.value as 'drift' | 'columns' | 'order',
                    },
                  })
                }
              >
                <option value="drift">Drift</option>
                <option value="columns">Columns</option>
                <option value="order">Row</option>
              </select>
            </label>
            <label className="ved-field-row">
              <span>Columns</span>
              <input
                inputMode="numeric"
                type="number"
                value={doc.galleryPresentation?.columns ?? 4}
                onChange={(event) =>
                  update({
                    galleryPresentation: {
                      ...doc.galleryPresentation,
                      columns: Number(event.target.value) || 1,
                    },
                  })
                }
              />
            </label>
            <label className="ved-field-row">
              <span>Gap (px)</span>
              <input
                inputMode="numeric"
                type="number"
                value={doc.galleryPresentation?.gap ?? 48}
                onChange={(event) =>
                  update({
                    galleryPresentation: {
                      ...doc.galleryPresentation,
                      gap: Number(event.target.value) || 0,
                    },
                  })
                }
              />
            </label>
            <label className="ved-field-row">
              <span>Max width (%)</span>
              <input
                inputMode="numeric"
                type="number"
                value={doc.galleryPresentation?.maxWidth ?? 100}
                onChange={(event) =>
                  update({
                    galleryPresentation: {
                      ...doc.galleryPresentation,
                      maxWidth: Number(event.target.value) || 40,
                    },
                  })
                }
              />
            </label>
          </div>
        </section>

        <section className="ved-card">
          <h2>Publishing</h2>
          <div className="ved-field-grid">
            <label className="ved-field-row">
              <span>URL slug</span>
              <input value={doc.slug} onChange={(e) => update({ slug: e.target.value })} />
            </label>
          </div>
          <div className="ved-field-row">
            <span>Related projects</span>
            <div className="ved-chips">
              {projects.map((project) => {
                const active = doc.relatedProjects.map(String).includes(project.id)
                return (
                  <button
                    aria-pressed={active}
                    className={`ved-tag${active ? ' is-active' : ''}`}
                    key={project.id}
                    onClick={() => toggleRelation('relatedProjects', project.id)}
                    type="button"
                  >
                    {project.title}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <section className="ved-card">
          <h2>Cover</h2>
          <div className="ved-field-grid">
            <div className="ved-field-row">
              <span>Desktop cover</span>
              <button className="ved-pick" onClick={() => setPicker('coverImage')} type="button">
                {asId(doc.coverImage) ? mediaLabel(doc.coverImage) : 'Choose image…'}
              </button>
            </div>
            <div className="ved-field-row">
              <span>Mobile cover</span>
              <button className="ved-pick" onClick={() => setPicker('mobileCoverImage')} type="button">
                {asId(doc.mobileCoverImage) ? mediaLabel(doc.mobileCoverImage) : 'Choose image…'}
              </button>
            </div>
          </div>
        </section>

        <section className="ved-card">
          <h2>Scrub frames</h2>
          <p className="ved-muted">
            Images shown while hovering this project&apos;s thumbnail on index pages. Tap
            thumbnails to include them; the order follows the gallery sequence. Leave
            empty to scrub through the gallery automatically.
          </p>
          <div className="ved-scrub-grid">
            {(doc.gallery ?? []).map((row) => {
              const imageId = asId(row.image)
              const media = mediaById[imageId]
              const index = scrubOrder.indexOf(imageId)
              return (
                <button
                  aria-pressed={index !== -1}
                  className={`ved-scrub${index !== -1 ? ' is-selected' : ''}`}
                  key={imageId || String(row.id)}
                  onClick={() => {
                    setScrubOrder((current) => {
                      const next = current.filter((id) => id !== imageId)
                      if (index === -1) next.push(imageId)
                      return next
                    })
                    setDirty(true)
                    setSavedAt('idle')
                  }}
                  title={media?.alt ?? media?.filename ?? 'Gallery image'}
                  type="button"
                >
                  {media?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt="" src={media.url} />
                  ) : null}
                  {index !== -1 ? <span className="ved-scrub__order">{index + 1}</span> : null}
                </button>
              )
            })}
          </div>
        </section>

        <section className="ved-card">
          <h2>Homepage animation</h2>
          <p className="ved-muted">
            Choose up to four gallery images for the homepage hover animation. The first selected
            image is shown first.
          </p>
          <div className="ved-scrub-grid">
            {(doc.gallery ?? []).map((row) => {
              const imageId = asId(row.image)
              const index = homepageOrder.indexOf(imageId)
              const media = mediaById[imageId]
              return (
                <button
                  aria-pressed={index !== -1}
                  className={`ved-scrub${index !== -1 ? ' is-selected' : ''}`}
                  key={`homepage-${imageId || String(row.id)}`}
                  onClick={() => {
                    setHomepageOrder((current) => {
                      if (current.includes(imageId)) return current.filter((id) => id !== imageId)
                      if (current.length >= 4) return current
                      return [...current, imageId]
                    })
                    setDirty(true)
                    setSavedAt('idle')
                  }}
                  title={media?.alt ?? media?.filename ?? 'Gallery image'}
                  type="button"
                >
                  {media?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt="" src={media.url} />
                  ) : null}
                  {index !== -1 ? <span className="ved-scrub__order">{index + 1}</span> : null}
                </button>
              )
            })}
          </div>
          {doc.showOnHomepage && homepageOrder.length !== 4 ? (
            <p className="ved-error">Select exactly four images when this project is on the homepage.</p>
          ) : null}
        </section>

        <section className="ved-card">
          <h2>Credits</h2>
          <div className="ved-credit-list">
            {(doc.credits ?? []).map((credit, index) => (
              <div className="ved-field-grid" key={credit.id != null ? String(credit.id) : `credit-${index}`}>
                <label className="ved-field-row">
                  <span>Role</span>
                  <input
                    value={credit.role ?? ''}
                    onChange={(event) => {
                      const next = [...(doc.credits ?? [])]
                      next[index] = { ...credit, role: event.target.value }
                      update({ credits: next })
                    }}
                  />
                </label>
                <label className="ved-field-row">
                  <span>Name</span>
                  <input
                    value={credit.name ?? ''}
                    onChange={(event) => {
                      const next = [...(doc.credits ?? [])]
                      next[index] = { ...credit, name: event.target.value }
                      update({ credits: next })
                    }}
                  />
                </label>
                <button
                  className="ved-linkbtn"
                  onClick={() => update({ credits: (doc.credits ?? []).filter((_, itemIndex) => itemIndex !== index) })}
                  type="button"
                >
                  Remove credit
                </button>
              </div>
            ))}
            <button
              className="ved-btn"
              onClick={() => update({ credits: [...(doc.credits ?? []), { role: '', name: '' }] })}
              type="button"
            >
              + Add credit
            </button>
          </div>
        </section>

        <section className="ved-card">
            <h2>Search &amp; sharing</h2>
            <label className="ved-field-row">
              <span>SEO title</span>
              <input value={doc.seo?.title ?? ''} onChange={(e) => update({ seo: { ...doc.seo, title: e.target.value } })} />
            </label>
            <label className="ved-field-row">
              <span>SEO description</span>
              <textarea rows={2} value={doc.seo?.description ?? ''} onChange={(e) => update({ seo: { ...doc.seo, description: e.target.value } })} />
            </label>
            <div className="ved-field-row">
              <span>Social sharing image</span>
              <button className="ved-pick" onClick={() => setPicker('seoSocialImage')} type="button">
                {asId(doc.seo?.socialImage) ? mediaLabel(doc.seo?.socialImage) : 'Choose image…'}
              </button>
            </div>
        </section>
      </div>

      {picker ? (
        <MediaPicker
          allowMultiple={false}
          onClose={() => setPicker(null)}
          onSelect={(chosen) => {
            const id = chosen[0]?.id
            if (!id) return
            if (picker === 'coverImage') update({ coverImage: id })
            if (picker === 'mobileCoverImage') update({ mobileCoverImage: id })
            if (picker === 'seoSocialImage') update({ seo: { ...doc.seo, socialImage: id } })
            setPicker(null)
          }}
          title="Choose an image"
        />
      ) : null}
    </div>
  )
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * The custom edit view also owns the Payload "create" route. Keep the first
 * step intentionally small: a project needs a title and URL before the
 * gallery/details workspace can take over.
 */
export function ProjectCreateScreen() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = useCallback(async () => {
    const nextTitle = title.trim()
    const nextSlug = slugify(slug || title)
    if (!nextTitle || !nextSlug || saving) return

    setSaving(true)
    setError(null)
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          title: nextTitle,
          slug: nextSlug,
          status: 'draft',
          showOnHomepage: false,
          gallery: [],
        }),
      })
      const body = (await response.json().catch((): null => null)) as Record<string, unknown> | null
      if (!response.ok) {
        const errors = Array.isArray(body?.errors) ? body.errors : []
        const message = errors
          .map((item) => (item && typeof item === 'object' ? (item as { message?: string }).message : null))
          .filter(Boolean)
          .join(', ')
        throw new Error(message || `Could not create project (${response.status})`)
      }

      const id = body?.doc && typeof body.doc === 'object'
        ? (body.doc as { id?: number | string }).id
        : body?.id
      if (id == null) throw new Error('Project was created but its ID was not returned')
      router.replace(`/admin/visual/projects/${encodeURIComponent(String(id))}?mode=details`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create project')
      setSaving(false)
    }
  }, [router, saving, slug, title])

  return (
    <div className="ved-settings">
      <header className="ved-settings__top">
        <div className="ved-settings__heading">
          <Link className="ved-open-link" href="/admin/collections/projects">
            ← Projects
          </Link>
          <h1>New project</h1>
        </div>
        <button
            className="ved-btn ved-btn--primary"
            disabled={saving || !title.trim() || !slugify(slug || title)}
            form="new-project-form"
            type="submit"
        >
          {saving ? 'Creating…' : 'Create project'}
        </button>
      </header>

      <div className="ved-settings__body">
        {error ? <p className="ved-error" role="alert">{error}</p> : null}
        <form
          id="new-project-form"
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <section className="ved-card">
          <h2>Start a project</h2>
          <p className="ved-muted">
            Add the basics now. You can add images, metadata, covers, credits, and SEO in the
            project editor after creation.
          </p>
          <label className="ved-field-row">
            <span>Title</span>
            <input
              autoFocus
              value={title}
              onChange={(event) => {
                const nextTitle = event.target.value
                setTitle(nextTitle)
                if (!slugTouched) setSlug(slugify(nextTitle))
              }}
            />
          </label>
          <label className="ved-field-row">
            <span>URL slug</span>
            <input
              value={slug}
              onChange={(event) => {
                setSlugTouched(true)
                setSlug(event.target.value)
              }}
            />
          </label>
          </section>
        </form>
      </div>
    </div>
  )
}

export default ProjectSettingsScreen
