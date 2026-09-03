import type { Metadata } from 'next'
import { cache } from 'react'

import type { Page, SiteSetting } from '@/payload-types'

import { getMediaDimensions, getMediaUrl } from './media'
import { getPayloadClient } from './payload'

export const DEFAULT_SITE_NAME = 'Andy J. Scott'
export const DEFAULT_SITE_DESCRIPTION =
  'Andy J. Scott commercial and editorial photography portfolio.'

// Keep the fallback stable for build-time metadata generation on Cloudflare.
// Deployments can set NEXT_PUBLIC_SITE_URL (or SITE_URL/CF_PAGES_URL) without
// requiring request headers or a Node-only URL discovery API.
export const DEFAULT_SITE_URL = 'https://andyjscott.com'

function readSiteUrlValue() {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    process.env.CF_PAGES_URL ||
    DEFAULT_SITE_URL
  ).trim()
}

export function getSiteUrl(): URL {
  const value = readSiteUrlValue()
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url
  } catch {
    // Fall through to the known public domain when an environment value is
    // malformed. Metadata generation should never take the whole page down.
  }
  return new URL(DEFAULT_SITE_URL)
}

export function absoluteSiteUrl(
  value: string | URL | null | undefined,
  base: URL = getSiteUrl(),
): string | undefined {
  if (!value) return undefined
  try {
    return new URL(value, base).toString()
  } catch {
    return undefined
  }
}

type MetadataSettings = Pick<SiteSetting, 'siteName' | 'logo' | 'seo'>

function textOrUndefined(value: string | null | undefined) {
  const text = value?.trim()
  return text || undefined
}

function mediaImage(
  media: MetadataSettings['logo'],
  base: URL,
  alt: string,
) {
  const mediaRecord =
    typeof media === 'object' && media !== null ? media : undefined
  const url = mediaRecord
    ? absoluteSiteUrl(getMediaUrl(mediaRecord), base)
    : undefined
  if (!url) return undefined
  const dimensions = getMediaDimensions(mediaRecord)
  return {
    alt: mediaRecord.alt || alt,
    height: dimensions.height,
    url,
    width: dimensions.width,
  }
}

export function createSiteMetadata(
  settings?: Partial<MetadataSettings> | null,
): Metadata {
  const siteName = textOrUndefined(settings?.siteName) || DEFAULT_SITE_NAME
  const title = textOrUndefined(settings?.seo?.title) || siteName
  const description =
    textOrUndefined(settings?.seo?.description) || DEFAULT_SITE_DESCRIPTION
  const base = getSiteUrl()
  const socialImage =
    mediaImage(settings?.seo?.socialImage, base, siteName) ||
    mediaImage(settings?.logo, base, siteName)

  return {
    metadataBase: base,
    title: {
      default: title,
      template: `%s - ${siteName}`,
    },
    description,
    openGraph: {
      type: 'website',
      title,
      description,
      siteName,
      url: base.toString(),
      images: socialImage ? [socialImage] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: socialImage ? [socialImage.url] : undefined,
    },
  }
}

export function createPageMetadata(
  page: Pick<Page, 'slug' | 'title' | 'seo'>,
  settings?: Partial<MetadataSettings> | null,
): Metadata {
  const siteMetadata = createSiteMetadata(settings)
  const base = getSiteUrl()
  const siteName = textOrUndefined(settings?.siteName) || DEFAULT_SITE_NAME
  const title = textOrUndefined(page.seo?.title) || page.title
  const description =
    textOrUndefined(page.seo?.description) ||
    textOrUndefined(settings?.seo?.description) ||
    DEFAULT_SITE_DESCRIPTION
  const socialImage =
    mediaImage(page.seo?.socialImage, base, page.title) ||
    mediaImage(settings?.seo?.socialImage, base, page.title) ||
    mediaImage(settings?.logo, base, page.title)
  const url = absoluteSiteUrl(`/${page.slug}`, base)

  return {
    ...siteMetadata,
    title,
    description,
    openGraph: {
      ...(siteMetadata.openGraph ?? {}),
      type: 'article',
      title,
      description,
      siteName,
      url,
      images: socialImage ? [socialImage] : undefined,
    },
    twitter: {
      ...(siteMetadata.twitter ?? {}),
      card: 'summary_large_image',
      title,
      description,
      images: socialImage ? [socialImage.url] : undefined,
    },
    alternates: url ? { canonical: url } : undefined,
  }
}

/** Request-scoped settings lookup shared by metadata and public routes. */
export const getSiteSettings = cache(async () => {
  const payload = await getPayloadClient()
  return payload.findGlobal({
    slug: 'site-settings',
    depth: 1,
    // Keep the shared public settings read to fields consumed by the root
    // chrome, public pages, and metadata. Relationship fields stay populated
    // at depth 1 so configured navigation and social images keep working.
    select: {
      siteName: true,
      logo: true,
      navigation: {
        label: true,
        type: true,
        page: true,
        url: true,
        openInNewTab: true,
      },
      contact: {
        heading: true,
        email: true,
        phone: true,
        location: true,
        availability: true,
        clients: true,
        award: true,
        biography: true,
        portrait: true,
      },
      socialLinks: {
        label: true,
        url: true,
      },
      homepage: {
        intro: true,
        defaultLayoutMode: true,
        columns: true,
        orderItemHeight: true,
        maxWidth: true,
      },
      motion: {
        dissolveDuration: true,
        ambientDissolveDuration: true,
        hoverDuration: true,
        layoutDuration: true,
        uiDuration: true,
      },
      seo: {
        title: true,
        description: true,
        socialImage: true,
      },
    },
  })
})
