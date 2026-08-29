'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import { fetchMedia, toId } from './visual-editor/api'
import type { EditorMedia } from './visual-editor/api'
import { MediaPicker } from './visual-editor/media-picker'

type CategoryDoc = {
  id?: string
  name: string
  slug: string
  description?: string | null
  backgroundImage?: number | string | null
  backgroundBlur?: number | null
  seo?: {
    title?: string | null
    description?: string | null
    socialImage?: number | string | null
  } | null
}

const asId = (value: unknown): string =>
  typeof value === 'number' ? String(value) : typeof value === 'string' ? value : ''

const EMPTY_CATEGORY: CategoryDoc = {
  name: '',
  slug: '',
  description: '',
  backgroundImage: null,
  backgroundBlur: 0,
  seo: {},
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function responseError(body: unknown, fallback: string): Error {
  if (body && typeof body === 'object' && 'errors' in body) {
    const messages = (body as { errors?: Array<{ message?: string }> }).errors
      ?.map((error) => error.message)
      .filter(Boolean)
    if (messages?.length) return new Error(messages.join(', '))
  }
  return new Error(fallback)
}

/** Category Details mode. Layout mode is the linked full-window visual editor. */
export function CategorySettingsScreen({ categoryId }: { categoryId?: string }) {
  const router = useRouter()
  const params = useParams<{ segments?: string[] }>()
  const segments = Array.isArray(params?.segments) ? params.segments : []
  const routeCategoryId =
    segments[0] === 'collections' &&
    segments[1] === 'categories' &&
    segments[2] &&
    segments[2] !== 'create'
      ? segments[2]
      : undefined
  const resolvedCategoryId = categoryId ?? routeCategoryId
  const isCreate = !resolvedCategoryId
  const [doc, setDoc] = useState<CategoryDoc | null>(null)
  const [mediaById, setMediaById] = useState<Record<string, EditorMedia>>({})
  const [slugTouched, setSlugTouched] = useState(Boolean(resolvedCategoryId))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<'idle' | 'ok' | 'fail'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState<'background' | 'social' | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const categoryRequest = resolvedCategoryId
          ? fetch(`/api/categories/${resolvedCategoryId}?depth=0`, { credentials: 'same-origin' }).then(
              async (response): Promise<CategoryDoc> => {
                const body = (await response.json().catch((): null => null)) as unknown
                if (!response.ok) throw responseError(body, `Could not load category (${response.status})`)
                return body as CategoryDoc
              },
            )
          : Promise.resolve(EMPTY_CATEGORY)
        const [res, mediaList] = await Promise.all([categoryRequest, fetchMedia()])
        if (cancelled) return
        setDoc({ ...EMPTY_CATEGORY, ...res, seo: res.seo ?? {} })
        const table: Record<string, EditorMedia> = {}
        for (const item of mediaList) table[item.id] = item
        setMediaById(table)
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load category')
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [resolvedCategoryId])

  // Payload's record view is a client-side editor. Protect both existing and
  // new categories when the browser is closed or refreshed while Details has
  // edits that have not reached the API yet.
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const update = useCallback((patch: Partial<CategoryDoc>) => {
    setDoc((current) => (current ? { ...current, ...patch } : current))
    setDirty(true)
    setSavedAt('idle')
  }, [])

  const updateName = useCallback(
    (name: string) => {
      setDoc((current) => {
        if (!current) return current
        return {
          ...current,
          name,
          ...(!slugTouched && isCreate ? { slug: slugify(name) } : {}),
        }
      })
      setDirty(true)
      setSavedAt('idle')
    },
    [isCreate, slugTouched],
  )

  const save = useCallback(async () => {
    if (!doc || saving) return
    if (!doc.name.trim() || !doc.slug.trim()) {
      setSavedAt('fail')
      setError('Name and URL slug are required.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(
        resolvedCategoryId ? `/api/categories/${resolvedCategoryId}` : '/api/categories', {
        method: resolvedCategoryId ? 'PATCH' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: doc.name.trim(),
          slug: doc.slug.trim(),
          description: doc.description ?? '',
          backgroundImage: toId(asId(doc.backgroundImage)),
          backgroundBlur: doc.backgroundBlur ?? 0,
          seo: {
            title: doc.seo?.title ?? '',
            description: doc.seo?.description ?? '',
            socialImage: toId(asId(doc.seo?.socialImage)),
          },
        }),
        },
      )
      const body = (await response.json().catch((): null => null)) as
        | { id?: number | string; doc?: { id?: number | string } }
        | null
      if (!response.ok) throw responseError(body, `Save failed (${response.status})`)

      const createdId = body?.doc?.id ?? body?.id
      if (isCreate) {
        if (createdId == null) throw new Error('Category was saved but no ID was returned.')
      }

      setDirty(false)
      setSavedAt('ok')

      if (isCreate) {
        router.replace(`/admin/collections/categories/${createdId}`)
      }
    } catch (cause) {
      setSavedAt('fail')
      setError(cause instanceof Error ? cause.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }, [doc, isCreate, resolvedCategoryId, router, saving])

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

  const label = (id: unknown) => mediaById[asId(id)]?.alt || mediaById[asId(id)]?.filename || '—'

  return (
    <div className="ved-settings">
      <header className="ved-settings__top">
        <div className="ved-settings__heading">
          <Link
            className="ved-open-link"
            href="/admin/collections/categories"
            onClick={(event) => {
              if (dirty && !window.confirm('Discard unsaved changes?')) event.preventDefault()
            }}
          >
            ← Back to categories
          </Link>
          <h1>{isCreate ? 'New category' : doc.name}</h1>
          {!isCreate ? (
            <nav aria-label="Category editor" className="ved-mode-nav">
              <Link aria-current="page" href={`/admin/collections/categories/${resolvedCategoryId}`}>Details</Link>
              <Link
                href={`/admin/visual/category/${resolvedCategoryId}`}
                onClick={(event) => {
                  if (dirty && !window.confirm('Discard unsaved changes?')) event.preventDefault()
                }}
              >
                Layout
              </Link>
            </nav>
          ) : null}
          {dirty ? (
            <span className="ved-savestate" data-state="dirty">Unsaved changes</span>
          ) : savedAt === 'ok' ? (
            <span className="ved-savestate" data-state="saved">✓ Saved</span>
          ) : savedAt === 'fail' ? (
            <span className="ved-savestate" data-state="error">Save failed</span>
          ) : null}
        </div>
        <button className="ved-btn ved-btn--primary" disabled={saving || !dirty} onClick={() => void save()} type="button">
          {saving ? 'Saving…' : isCreate ? 'Create category' : 'Save changes'}
        </button>
      </header>

      {error ? <p className="ved-error" role="alert">{error}</p> : null}

      <div className="ved-settings__body">
        <section className="ved-card">
          <h2>Category</h2>
          <label className="ved-field-row">
            <span>Title</span>
            <input autoFocus={isCreate} value={doc.name} onChange={(e) => updateName(e.target.value)} />
          </label>
          <label className="ved-field-row">
            <span>Slug</span>
            <input
              value={doc.slug}
              onChange={(e) => {
                setSlugTouched(true)
                update({ slug: e.target.value })
              }}
            />
          </label>
          <label className="ved-field-row">
            <span>Introduction</span>
            <textarea rows={3} value={doc.description ?? ''} onChange={(e) => update({ description: e.target.value })} />
          </label>
        </section>

        <section className="ved-card">
          <h2>Page background</h2>
          <div className="ved-field-row">
            <span>Background image</span>
            <button className="ved-pick" onClick={() => setPicker('background')} type="button">
              {asId(doc.backgroundImage) ? label(doc.backgroundImage) : 'Choose image…'}
            </button>
          </div>
          <label className="ved-field-row">
            <span>Background blur</span>
            <input
              inputMode="numeric"
              type="number"
              min={0}
              max={24}
              value={doc.backgroundBlur ?? 0}
              onChange={(e) => update({ backgroundBlur: Number(e.target.value) })}
            />
          </label>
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
            <button className="ved-pick" onClick={() => setPicker('social')} type="button">
              {asId(doc.seo?.socialImage) ? label(doc.seo?.socialImage) : 'Choose image…'}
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
            if (picker === 'background') update({ backgroundImage: id })
            else update({ seo: { ...doc.seo, socialImage: id } })
            setPicker(null)
          }}
          title="Choose an image"
        />
      ) : null}
    </div>
  )
}
