import Link from 'next/link'
import type { AdminViewServerProps } from 'payload'

type CategorySummary = { id: string | number; name?: string | null; slug?: string | null }

/**
 * A plain-language landing page for page layout editing. Categories remain a
 * normal collection for metadata, while their visual sequences are linked
 * directly from this Design destination.
 */
export async function DesignHubView(props: AdminViewServerProps) {
  let categories: CategorySummary[] = []

  try {
    const result = await props.initPageResult.req.payload.find({
      collection: 'categories',
      depth: 0,
      limit: 100,
      sort: 'name',
    })
    categories = result.docs.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
    }))
  } catch {
    // The destination remains useful even if a category query fails. The
    // collection link below still gives the editor a recovery path.
  }

  return (
    <div className="ved-settings design-hub">
      <header className="ved-settings__top design-hub__header">
        <div className="ved-settings__heading">
          <h1>Design</h1>
          <p className="ved-muted">
            Arrange the project cards visitors see on each page.
          </p>
        </div>
      </header>

      <div className="ved-settings__body design-hub__body">
        <section className="ved-card design-hub__card">
          <h2>Site pages</h2>
          <p className="ved-muted">
            Choose a page to arrange its cards. Changes are saved independently for each page.
          </p>
          <div className="design-hub__links">
            <Link className="ved-btn ved-btn--primary" href="/admin/visual/homepage">
              Edit homepage
            </Link>
            <Link className="ved-btn" href="/admin/visual/projects-index">
              Edit projects index
            </Link>
          </div>
        </section>

        <section className="ved-card design-hub__card">
          <div className="design-hub__section-heading">
            <div>
              <h2>Category layouts</h2>
              <p className="ved-muted">
                Each category has its own project sequence.
              </p>
            </div>
            <Link className="ved-open-link" href="/admin/collections/categories">
              Manage categories →
            </Link>
          </div>

          {categories.length > 0 ? (
            <div className="design-hub__category-list">
              {categories.map((category) => (
                <Link
                  className="design-hub__category"
                  href={`/admin/visual/category/${encodeURIComponent(String(category.id))}`}
                  key={String(category.id)}
                >
                  <span>{category.name || category.slug || 'Untitled category'}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="ved-muted">No categories yet. Create one to start arranging a category page.</p>
          )}
        </section>
      </div>
    </div>
  )
}

export default DesignHubView
