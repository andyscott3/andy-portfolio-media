import type { Metadata } from 'next'

import ContactContent from '@/components/contact-content'
import { getMediaDimensions, getMediaUrl } from '@/lib/media'
import { getSiteSettings } from '@/lib/metadata'
import { getPayloadClient } from '@/lib/payload'

export const metadata: Metadata = {
  title: 'Contact',
}

// Contact details are CMS-managed and the current OpenNext deployment does
// not yet have a shared incremental-cache resource. Keep this route fresh on
// every request instead of baking contact data into the deployment output.
export const dynamic = 'force-dynamic'

export default async function ContactPage() {
  const payload = await getPayloadClient()

  // New model: the contact page is a real Page (slug "contact") whose body is
  // free rich text. Falls back to the legacy structured settings while the
  // migration is being verified.
  const pageResult = await payload.find({
    collection: 'pages',
    depth: 1,
    limit: 1,
    select: {
      title: true,
      body: true,
      contactExtras: {
        portrait: true,
        socialLinks: {
          label: true,
          url: true,
        },
      },
    },
    where: {
      slug: { equals: 'contact' },
      status: { equals: 'published' },
    },
  })
  const contactPage = pageResult.docs[0]

  if (contactPage) {
    const extras = contactPage.contactExtras
    const portrait =
      extras?.portrait && typeof extras.portrait !== 'number' ? extras.portrait : undefined
    const portraitUrl = getMediaUrl(portrait)
    const portraitDimensions = getMediaDimensions(portrait)
    return (
      <article className="contact-page">
        <ContactContent
          contact={{
            heading: contactPage.title,
            body: contactPage.body,
            portrait:
              portrait && portraitUrl
                ? {
                    alt: portrait.alt,
                    height: portraitDimensions.height,
                    url: portraitUrl,
                    width: portraitDimensions.width,
                  }
                : null,
            links:
              extras?.socialLinks?.flatMap((link) =>
                link.url ? [{ label: link.label, url: link.url }] : [],
              ) ?? [],
          }}
          titleId="contact-title-page"
          variant="page"
        />
      </article>
    )
  }

  // Legacy fallback (pre-migration).
  // Reuse the root layout's request-scoped settings lookup for the migration
  // fallback, rather than issuing a second global query in the same render.
  const settings = await getSiteSettings()
  const contact = settings.contact
  const portrait =
    contact?.portrait && typeof contact.portrait !== 'number'
      ? contact.portrait
      : undefined
  const portraitUrl = getMediaUrl(portrait)
  const portraitDimensions = getMediaDimensions(portrait)
  const contactContent = {
    heading: contact?.heading,
    email: contact?.email,
    phone: contact?.phone,
    location: contact?.location,
    availability: contact?.availability,
    clients: contact?.clients,
    award: contact?.award,
    biography: contact?.biography,
    portrait:
      portrait && portraitUrl
        ? {
            alt: portrait.alt,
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

  return (
    <article className="contact-page">
      <ContactContent contact={contactContent} titleId="contact-title-page" variant="page" />
    </article>
  )
}
