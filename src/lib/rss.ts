export type RssProject = {
  title: string
  slug: string
  shortDescription?: string | null
  seo?: {
    title?: string | null
    description?: string | null
  } | null
  updatedAt?: string | null
  createdAt?: string | null
}

const DEFAULT_SITE_ORIGIN = 'https://andyjscott.com'

/** Escape text before placing it in an XML element or attribute. */
export function escapeXml(value: unknown): string {
  return String(value ?? '')
    // XML 1.0 does not permit C0/C1 control characters (apart from tabs,
    // line feeds, and carriage returns). Removing them keeps the feed
    // parseable even when legacy text contains copied control characters.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function siteOrigin(value?: string | null): string {
  const candidate = (value?.trim() || DEFAULT_SITE_ORIGIN).replace(/\/+$/, '')

  try {
    const url = new URL(candidate)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString().replace(/\/$/, '')
  } catch {
    // Fall through to the known-good public origin when an environment value
    // is malformed. A feed should never emit a relative project URL.
  }

  return DEFAULT_SITE_ORIGIN
}

function projectUrl(project: RssProject, origin: string): string | null {
  const slug = typeof project.slug === 'string' ? project.slug.trim() : ''
  if (!slug) return null
  return `${origin}/projects/${encodeURIComponent(slug)}`
}

function publicationDate(project: RssProject): string | null {
  const value = project.updatedAt ?? project.createdAt
  if (!value) return null

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toUTCString()
}

export type RssFeedOptions = {
  siteUrl?: string | null
  title?: string
  description?: string
}

/** Build a deterministic RSS 2.0 document from published project records. */
export function buildRssFeed(projects: readonly RssProject[], options: RssFeedOptions = {}): string {
  const origin = siteOrigin(options.siteUrl)
  const title = options.title ?? 'Andy J Scott — Projects'
  const description = options.description ?? 'Photography projects by Andy J Scott.'
  const items = projects.flatMap((project) => {
    const url = projectUrl(project, origin)
    if (!url) return []

    const seoTitle = typeof project.seo?.title === 'string' ? project.seo.title.trim() : ''
    const itemTitle = seoTitle || project.title
    const itemDescription = project.seo?.description ?? project.shortDescription ?? ''
    const date = publicationDate(project)
    return [
      [
        '    <item>',
        `      <title>${escapeXml(itemTitle)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <description>${escapeXml(itemDescription)}</description>`,
        ...(date ? [`      <pubDate>${escapeXml(date)}</pubDate>`] : []),
        '    </item>',
      ].join('\n'),
    ]
  })

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    `    <title>${escapeXml(title)}</title>`,
    `    <link>${escapeXml(origin + '/projects')}</link>`,
    `    <description>${escapeXml(description)}</description>`,
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}
