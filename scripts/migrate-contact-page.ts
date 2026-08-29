/**
 * Migrate the legacy structured contact fields (SiteSettings.contact) into a
 * real Contact Page (Pages, slug "contact") with a single rich-text body.
 *
 * Preserves display order: headline, biography, availability (with location),
 * clients, awards, phone. Portrait, social links, advanced structured values
 * and SEO are copied to their new homes. Legacy fields remain in Settings,
 * hidden, until the migrated output has been verified.
 *
 * Run with the dev server STOPPED:  npx tsx scripts/migrate-contact-page.ts
 */
import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../src/payload.config.js'

function text(value: string): Record<string, unknown> {
  return { type: 'text', version: 1, text: value }
}

function boldText(value: string): Record<string, unknown> {
  return { type: 'text', version: 1, text: value, format: 2 }
}

function paragraph(children: Array<Record<string, unknown>>): Record<string, unknown> {
  return { type: 'paragraph', version: 1, children }
}

async function main() {
  const payload = await getPayload({ config })

  const existing = await payload.find({
    collection: 'pages',
    where: { slug: { equals: 'contact' } },
    limit: 1,
  })
  if (existing.docs.length > 0) {
    console.log('Contact page already exists — skipping creation.')
    return
  }

  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 1 })
  const contact = settings.contact ?? {}

  const children: Array<Record<string, unknown>> = []

  if (contact.heading) children.push(paragraph([text(contact.heading)]))
  if (contact.biography) children.push(paragraph([text(contact.biography)]))
  if (contact.location || contact.availability) {
    const parts: string[] = []
    if (contact.location) parts.push(`Based in ${contact.location}`)
    if (contact.availability) parts.push(contact.availability)
    children.push(paragraph([text(parts.join(' – '))]))
  }
  if (contact.clients) children.push(paragraph([text(contact.clients)]))
  if (contact.award) {
    children.push(
      contact.award.startsWith('Winner of ')
        ? paragraph([
            text('Winner of '),
            boldText(contact.award.slice('Winner of '.length)),
          ])
        : paragraph([boldText(contact.award)]),
    )
  }
  if (contact.phone) children.push(paragraph([text(contact.phone)]))

  const body = {
    root: {
      type: 'root',
      version: 1,
      children,
      direction: 'ltr',
      format: '',
      indent: 0,
      textFormat: 0,
      textStyle: '',
    },
  }

  const portraitId =
    contact.portrait && typeof contact.portrait !== 'number' && contact.portrait.id != null
      ? contact.portrait.id
      : undefined

  const socialImageId =
    settings.seo?.socialImage &&
    typeof settings.seo.socialImage !== 'number' &&
    settings.seo.socialImage.id != null
      ? settings.seo.socialImage.id
      : undefined

  const page = await payload.create({
    collection: 'pages',
    data: {
      title: 'Contact',
      slug: 'contact',
      status: 'published',
      showInNavigation: true,
      body: body as never,
      contactExtras: {
        portrait: portraitId,
        socialLinks: (settings.socialLinks ?? []).map((link) => ({
          label: link.label,
          url: link.url,
        })),
        email: contact.email ?? '',
        phone: contact.phone ?? '',
        location: contact.location ?? '',
        availability: contact.availability ?? '',
      },
      seo: {
        title: settings.seo?.title ?? '',
        description: settings.seo?.description ?? '',
        socialImage: socialImageId,
      },
    },
  })

  console.log('Created contact page:', page.id)
  console.log('Paragraphs migrated:', children.length)
  console.log('Portrait:', portraitId ? 'copied' : 'none', '| social links:', (settings.socialLinks ?? []).length)
}

void main()
