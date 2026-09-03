import Image from 'next/image'
import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState, SerializedLexicalNode } from '@payloadcms/richtext-lexical/lexical'

export type ContactContentData = {
  /** Page title used when the overlay needs a heading. */
  heading?: string | null
  /** Lexical rich-text body (new contact page model). */
  body?: SerializedEditorState<SerializedLexicalNode> | null
  /** Legacy structured fields — fallback only. */
  email?: string | null
  phone?: string | null
  location?: string | null
  availability?: string | null
  clients?: string | null
  award?: string | null
  biography?: string | null
  portrait?: {
    alt: string
    height: number
    url: string
    width: number
  } | null
  links: Array<{
    label: string
    url: string
  }>
}

export default function ContactContent({
  contact,
  titleId,
  variant,
}: {
  contact: ContactContentData
  titleId: string
  variant: 'overlay' | 'page'
}) {
  const gridClass = variant === 'overlay' ? 'contact-overlay__grid' : 'contact-page__grid'
  const portraitClass = variant === 'overlay'
    ? 'contact-overlay__portrait'
    : 'contact-page__portrait'

  return (
    <div className={gridClass}>
      <div className="contact-copy">
        <h1 id={titleId}>{contact.heading || 'Contact'}</h1>

        {contact.body ? (
          <div className={`${variant === 'overlay' ? 'contact-overlay__body' : 'contact-page__body'}`}>
            <RichText data={contact.body} />
          </div>
        ) : (
          /* Legacy fallback while the migration is being verified. */
          <>
            {contact.location || contact.availability ? (
              <p>
                {contact.location ? <>Based in <strong>{contact.location}</strong></> : null}
                {contact.location && contact.availability ? ' – ' : null}
                {contact.availability}
              </p>
            ) : null}
            {contact.clients ? <p>{contact.clients}</p> : null}
            {contact.award ? (
              <p>
                {contact.award.startsWith('Winner of ') ? (
                  <>Winner of <strong>{contact.award.slice('Winner of '.length)}</strong></>
                ) : <strong>{contact.award}</strong>}
              </p>
            ) : null}
            {contact.biography ? <p>{contact.biography}</p> : null}
            {contact.phone ? <p>{contact.phone}</p> : null}
          </>
        )}

        {contact.links.length > 0 ? (
          <ul className={`${variant === 'overlay' ? 'contact-overlay__links' : 'contact-page__links'}`}>
            {contact.links.map((link) => (
              <li key={link.url}>
                <a href={link.url} rel="noreferrer" target="_blank">{link.label}</a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {contact.portrait && contact.portrait.url ? (
        <div className={portraitClass}>
          <Image
            alt={contact.portrait.alt}
            fetchPriority={variant === 'page' ? 'high' : 'auto'}
            height={contact.portrait.height}
            loading={variant === 'page' ? 'eager' : 'lazy'}
            sizes="(max-width: 720px) 100vw, 33vw"
            src={contact.portrait.url}
            width={contact.portrait.width}
          />
        </div>
      ) : null}
    </div>
  )
}
