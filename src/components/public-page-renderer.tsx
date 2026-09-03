import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState, SerializedLexicalNode } from '@payloadcms/richtext-lexical/lexical'

import ProjectGallery, { type ProjectGalleryItem } from '@/components/project-gallery'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import type { Media } from '@/payload-types'

type PublicPageGalleryItem = {
  id?: string | null
  image: number | Media
  alt?: string | null
  caption?: string | null
}

type PublicPage = {
  title: string
  slug: string
  body?: unknown
  gallery?: PublicPageGalleryItem[] | null
}

export default function PublicPageRenderer({
  page,
}: {
  page: PublicPage
}) {
  const isPortfolioArchive = page.title.trim().toLowerCase() === 'portfolio'
  const galleryItems: ProjectGalleryItem[] = (page.gallery ?? []).flatMap((item, index) => {
    const url = getMediaUrl(item.image)
    if (!url) return []

    const media = typeof item.image === 'number' ? undefined : item.image
    const dimensions = getMediaDimensions(item.image)
    const id = item.id ?? media?.id ?? `${page.slug}-${index}`

    return [{
      alt: item.alt?.trim() || media?.alt || `Portfolio image ${index + 1}`,
      caption: item.caption?.trim() || media?.caption,
      filename: media?.filename?.trim() || `portfolio-image-${index + 1}`,
      height: dimensions.height,
      id,
      mediaId: String(media?.id ?? id),
      projectSlug: page.slug,
      projectTitle: page.title,
      renderId: `page-${page.slug}-${id}-${index}`,
      url,
      width: dimensions.width,
    }]
  })

  return (
    <article className={`public-page${isPortfolioArchive ? ' public-page--portfolio' : ''}`}>
      {!isPortfolioArchive ? <h1>{page.title}</h1> : null}
      {!isPortfolioArchive && page.body ? (
        <div className="public-page__body">
          <RichText
            data={page.body as SerializedEditorState<SerializedLexicalNode>}
          />
        </div>
      ) : null}
      {galleryItems.length ? (
        <section aria-label={`${page.title} gallery`} className="public-page__gallery">
          <ProjectGallery
            columns={4}
            eagerFirstImage
            gap={32}
            initialMode="columns"
            items={galleryItems}
            layoutLabel={`${page.title} gallery layout`}
            maxWidth={100}
            orderItemHeight={220}
            showCaptions
          />
        </section>
      ) : null}
    </article>
  )
}
