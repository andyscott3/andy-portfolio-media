import Link from 'next/link'

/**
 * The layout globals are storage records, not useful destinations for a site
 * editor. Keep their generated Payload links out of the sidebar and expose
 * the actual editing destinations here instead.
 */
export function DesignNavLinks() {
  return (
    <div className="nav__group design-nav__group">
      <div className="nav__group-label">Design</div>
      <nav aria-label="Design" className="design-nav__links">
        <Link className="nav__link" href="/admin/visual/homepage">
          Homepage
        </Link>
        <Link className="nav__link" href="/admin/visual/projects-index">
          Projects index
        </Link>
        <Link className="nav__link" href="/admin/design">
          Category layouts
        </Link>
      </nav>
    </div>
  )
}

export default DesignNavLinks
