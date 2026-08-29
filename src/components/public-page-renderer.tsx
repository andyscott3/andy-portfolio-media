import Image from 'next/image'
import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState, SerializedLexicalNode } from '@payloadcms/richtext-lexical/lexical'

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
  body?: unknown
  gallery?: PublicPageGalleryItem[] | null
}

export default function PublicPageRenderer({
  page,
}: {
  page: PublicPage
}) {
  const isPortfolioArchive = page.title.trim().toLowerCase() === 'portfolio'

  return (
    <article className="public-page">
      {!isPortfolioArchive ? <h1>{page.title}</h1> : null}
      {!isPortfolioArchive && page.body ? (
        <div className="public-page__body">
          <RichText
            data={page.body as SerializedEditorState<SerializedLexicalNode>}
          />
        </div>
      ) : null}
      {page.gallery?.length ? (
        <section
          aria-label="Portfolio archive"
          className="public-page__gallery"
          style={{
            display: 'grid',
            gap: 'clamp(1rem, 3vw, 3rem)',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 18rem), 1fr))',
            marginTop: isPortfolioArchive ? 0 : 'clamp(3rem, 8vw, 8rem)',
          }}
        >
          {page.gallery.map((item, index) => {
            const url = getMediaUrl(item.image)
            if (!url) return null

            const media = typeof item.image === 'number' ? undefined : item.image
            const dimensions = getMediaDimensions(item.image)
            const alt = item.alt?.trim() || media?.alt || `Portfolio image ${index + 1}`
            const caption = item.caption?.trim() || media?.caption

            return (
              <figure key={item.id ?? `${url}-${index}`} style={{ margin: 0 }}>
                <Image
                  alt={alt}
                  height={dimensions.height}
                  src={url}
                  style={{ display: 'block', height: 'auto', width: '100%' }}
                  unoptimized
                  width={dimensions.width}
                />
                {caption ? <figcaption style={{ marginTop: '0.65rem' }}>{caption}</figcaption> : null}
              </figure>
            )
          })}
        </section>
      ) : null}
    </article>
  )
}
