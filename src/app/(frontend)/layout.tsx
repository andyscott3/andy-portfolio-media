import type { Metadata } from 'next'
import React, { type CSSProperties } from 'react'

import SiteChrome from '@/components/site-chrome'
import { CollectionProvider } from '@/components/collection-provider'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import type { SerializedEditorState, SerializedLexicalNode } from '@payloadcms/richtext-lexical/lexical'
import { motionCssVariables } from '@/lib/motion'
import { createSiteMetadata, getSiteSettings } from '@/lib/metadata'
import { getPayloadClient } from '@/lib/payload'

import './fonts.css'
import './site.css'

export async function generateMetadata(): Promise<Metadata> {
  return createSiteMetadata(await getSiteSettings())
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const payload = await getPayloadClient()
  const [settings, contactPageResult] = await Promise.all([
    getSiteSettings(),
    payload.find({
      collection: 'pages',
      depth: 1,
      limit: 1,
      where: {
        slug: { equals: 'contact' },
        status: { equals: 'published' },
      },
    }),
  ])

  const configuredNavigation =
    settings.navigation?.flatMap((item) => {
      const href =
        item.type === 'external'
          ? item.url
          : item.page &&
              typeof item.page !== 'number' &&
              item.page.status === 'published'
            ? `/${item.page.slug}`
            : undefined
      if (!href) return []
      return [
        {
          label: item.label,
          href,
          openInNewTab: Boolean(item.openInNewTab),
        },
      ]
    }) ?? []

  // Cargo's scraped settings may not contain the old site's primary links.
  // Keep the public chrome deterministic until an editor explicitly configures
  // a different navigation set.
  const navigation = configuredNavigation.length
    ? configuredNavigation
    : [
        { label: 'Projects', href: '/projects', openInNewTab: false },
        { label: 'Portfolio', href: '/portfolio', openInNewTab: false },
        { label: 'Video', href: '/categories/video', openInNewTab: false },
      ]

  const portrait = settings.contact?.portrait
  const portraitMedia =
    portrait && typeof portrait !== 'number' ? portrait : undefined
  const portraitUrl = getMediaUrl(portraitMedia)
  const portraitDimensions = getMediaDimensions(portraitMedia)
  const motionStyle = motionCssVariables(settings.motion) as CSSProperties

  // Contact copy comes from the contact Page when it exists (new model),
  // falling back to the legacy structured settings while migrating.
  const contactPage = contactPageResult.docs[0]

  let siteContact: {
    heading?: string | null
    body?: SerializedEditorState<SerializedLexicalNode> | null
    email?: string | null
    phone?: string | null
    location?: string | null
    availability?: string | null
    clients?: string | null
    award?: string | null
    biography?: string | null
    portrait?: { alt: string; height: number; url: string; width: number } | null
    links: Array<{ label: string; url: string }>
  }

  if (contactPage) {
    const extras = contactPage.contactExtras
    const pagePortrait =
      extras?.portrait && typeof extras.portrait !== 'number' ? extras.portrait : undefined
    const pagePortraitUrl = getMediaUrl(pagePortrait)
    const pagePortraitDimensions = getMediaDimensions(pagePortrait)
    siteContact = {
      heading: contactPage.title,
      body: contactPage.body,
      portrait:
        pagePortrait && pagePortraitUrl
          ? {
              alt: pagePortrait.alt,
              height: pagePortraitDimensions.height,
              url: pagePortraitUrl,
              width: pagePortraitDimensions.width,
            }
          : null,
      links:
        extras?.socialLinks?.flatMap((link) =>
          link.url ? [{ label: link.label, url: link.url }] : [],
        ) ?? [],
    }
  } else {
    siteContact = {
      heading: settings.contact?.heading,
      email: settings.contact?.email,
      phone: settings.contact?.phone,
      location: settings.contact?.location,
      availability: settings.contact?.availability,
      clients: settings.contact?.clients,
      award: settings.contact?.award,
      biography: settings.contact?.biography,
      portrait:
        portraitMedia && portraitUrl
          ? {
              alt: portraitMedia.alt,
              height: portraitDimensions.height,
              url: portraitUrl,
              width: portraitDimensions.width,
            }
          : null,
      links:
        settings.socialLinks?.flatMap((link) =>
          link.url ? [{ label: link.label, url: link.url }] : [],
        ) ?? [],
    }
  }

  return (
    <html lang="en" style={motionStyle}>
      <head>
        <link
          as="font"
          crossOrigin="anonymous"
          href="/fonts/cormorant/cormorant-latin.woff2"
          rel="preload"
          type="font/woff2"
        />
      </head>
      <body>
        <CollectionProvider>
          <SiteChrome
            contact={siteContact}
            navigation={navigation}
            siteName={settings.siteName || 'Andy J. Scott'}
          >
            {children}
          </SiteChrome>
        </CollectionProvider>
      </body>
    </html>
  )
}
