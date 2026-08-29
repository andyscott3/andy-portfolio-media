import type { CollectionConfig } from 'payload'

import { cargoMigrationField } from '../fields/cargoMigration'
import { seoField } from '../fields/seo'

function validateVideoEmbedURL(value: unknown): true | string {
  if (typeof value !== 'string' || !value.trim()) return 'An embed URL is required.'

  try {
    const url = new URL(value.trim())
    const host = url.hostname.toLowerCase()
    const isYouTube =
      (host === 'youtube.com' || host === 'www.youtube.com') &&
      /^\/embed\/[A-Za-z0-9_-]+$/.test(url.pathname)
    const isVimeo = host === 'player.vimeo.com' && /^\/video\/\d+$/.test(url.pathname)
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      (!isYouTube && !isVimeo) ||
      url.hash
    ) {
      return 'Use a secure YouTube /embed or Vimeo player /video URL.'
    }
  } catch {
    return 'Enter a valid YouTube or Vimeo embed URL.'
  }

  return true
}

function resolveId(value: unknown): string | number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if ('value' in record) return resolveId(record.value)
    if ('id' in record) return resolveId(record.id)
  }
  return value as string | number
}

function collectImageIds(value: unknown): Set<string> {
  const ids = new Set<string>()
  if (!Array.isArray(value)) return ids

  for (const item of value) {
    const image = (item as Record<string, unknown>)?.image
    const id = resolveId(image)
    if (id !== null) ids.add(String(id))
  }

  return ids
}

function projectPreviewURL(
  doc: Record<string, unknown>,
  { req }: { req: { url?: string } },
): string | null {
  const slug = typeof doc.slug === 'string' ? doc.slug.trim() : ''
  if (!slug) return null

  if (!req.url) return `/projects/${encodeURIComponent(slug)}`

  try {
    return new URL(`/projects/${encodeURIComponent(slug)}`, req.url).toString()
  } catch {
    return `/projects/${encodeURIComponent(slug)}`
  }
}

export const Projects: CollectionConfig = {
  slug: 'projects',
  defaultSort: '-updatedAt',
  labels: {
    singular: 'Project',
    plural: 'Projects',
  },
  admin: {
    group: 'Content',
    useAsTitle: 'title',
    defaultColumns: ['title', 'status', 'year', 'updatedAt'],
    // One searchable field keeps the search placeholder exactly
    // "Search projects" (the placeholder is generated from these labels).
    listSearchableFields: ['title'],
    pagination: {
      defaultLimit: 20,
      limits: [10, 20, 40],
    },
    enableListViewSelectAPI: true,
    preview: projectPreviewURL,
    hideAPIURL: true,

    livePreview: {
      url: ({ data }: { data: Record<string, unknown> }) =>
        typeof data?.slug === 'string' && data.slug
          ? `/projects/${encodeURIComponent(data.slug)}?visualPreview=1`
          : null,
    },
    components: {
      views: {
        create: {
          default: {
            Component: '@/components/admin/project-editor-entry#ProjectEditorEntry',
          },
        },
        edit: {
          default: {
            Component: '@/components/admin/project-editor-entry#ProjectEditorEntry',
          },
        },
      },
    },
  },
  access: {
    read: ({ req: { user } }) =>
      user ? true : { status: { equals: 'published' } },
    create: ({ req: { user } }) => Boolean(user),
    update: ({ req: { user } }) => Boolean(user),
    delete: ({ req: { user } }) => Boolean(user),
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
      admin: {
        components: {
          Cell: '@/components/admin/open-editor-cell#OpenEditorCell',
        },
      },
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'URL slug',
      admin: {
        position: 'sidebar',
        description: 'URL-safe identifier used by the project link, for example major-league-soccer-2023.',
      },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'draft',
      admin: {
        position: 'sidebar',
        description: 'Only published projects are visible to the public site.',
        components: {
          Cell: '@/components/admin/admin-status-badge#ProjectStatusCell',
        },
      },
      options: [
        {
          label: 'Draft',
          value: 'draft',
        },
        {
          label: 'Published',
          value: 'published',
        },
      ],
    },
    {
      name: 'client',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'year',
      type: 'number',
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'categories',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'showOnHomepage',
      type: 'checkbox',
      label: 'Show on homepage',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Include this project on the homepage gallery.',
      },
    },
    {
      name: 'homepageOrder',
      type: 'number',
      label: 'Homepage position',
      admin: {
        position: 'sidebar',
        description: 'Lower positions appear first on the homepage.',
      },
    },
    {
      type: 'collapsible',
      label: 'Legacy homepage controls',
      admin: {
        hidden: true,
        initCollapsed: true,
        description: 'Retained for compatibility with older homepage layouts. Use Site & design for current controls.',
      },
      fields: [
        {
          name: 'homepagePresentation',
          type: 'group',
          label: 'Homepage presentation (optional)',
          admin: {
            position: 'sidebar',
            description:
              'Optional tuning for this project’s homepage placement. Leave blank for automatic sizing.',
          },
          fields: [
        {
          name: 'driftWidth',
          type: 'number',
          min: 20,
          max: 50,
          admin: {
            description: 'Desktop card width as a percentage of the Drift row. Leave blank for automatic sizing.',
          },
        },
        {
          name: 'driftOffset',
          type: 'number',
          min: -80,
          max: 80,
          admin: {
            description: 'Optional vertical offset in pixels for Drift mode.',
          },
        },
        {
          name: 'driftHorizontalOffset',
          type: 'number',
          min: -30,
          max: 30,
          admin: {
            description: 'Optional horizontal offset in percentage points for Drift mode.',
          },
        },
        {
          name: 'driftOverrides',
          type: 'json',
          label: 'Drift overrides (v1)',
          defaultValue: {
            version: 1,
            scale: 1,
            x: 0,
            y: 0,
          },
          admin: {
            hidden: true,
            description:
              'Versioned values written by the visual homepage Design editor. Legacy Drift fields remain supported.',
          },
        },
          ],
        },
      ],
    },
    {
      name: 'shortDescription',
      type: 'textarea',
      admin: {
        description: 'One or two sentences shown with the project.',
      },
    },
    {
      name: 'videos',
      type: 'array',
      label: 'Video embeds',
      admin: {
        description: 'Optional YouTube and Vimeo embeds captured from the legacy portfolio.',
        initCollapsed: true,
        isSortable: true,
      },
      fields: [
        {
          name: 'provider',
          type: 'select',
          required: true,
          options: [
            { label: 'YouTube', value: 'youtube' },
            { label: 'Vimeo', value: 'vimeo' },
          ],
        },
        {
          name: 'embedUrl',
          type: 'text',
          required: true,
          label: 'Embed URL',
          validate: validateVideoEmbedURL,
        },
        { name: 'videoId', type: 'text', label: 'Video ID' },
        { name: 'title', type: 'text', label: 'Title' },
        {
          name: 'posterImage',
          type: 'upload',
          relationTo: 'media',
          label: 'Poster image',
        },
        { name: 'autoplay', type: 'checkbox', label: 'Autoplay' },
        { name: 'loop', type: 'checkbox', label: 'Loop' },
        { name: 'mute', type: 'checkbox', label: 'Muted' },
        {
          name: 'aspectRatio',
          type: 'text',
          label: 'Aspect ratio',
          defaultValue: '16:9',
        },
        {
          name: 'captionOrCredit',
          type: 'textarea',
          label: 'Caption / credit',
        },
      ],
    },
    {
      name: 'coverImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Primary thumbnail / cover image',
      admin: {
        position: 'sidebar',
        description:
          'The single image used for the idle thumbnail, project/category cards, and SEO fallback previews. Reuse an image already in this project gallery.',
      },
      validate: (value: unknown, { siblingData }: { siblingData?: unknown }) => {
        const id = resolveId(value)
        if (id === null) return true

        const galleryIds = collectImageIds((siblingData as { gallery?: unknown })?.gallery)
        if (galleryIds.size > 0 && !galleryIds.has(String(id))) {
          return "The primary thumbnail must reference an image already in this project's gallery."
        }

        return true
      },
    },
    {
      name: 'mobileCoverImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Mobile cover image',
      admin: {
        position: 'sidebar',
        description: 'Optional phone-optimized cover. Reuse an existing Media item when possible.',
      },
    },
    {
      type: 'collapsible',
      label: 'Gallery layout defaults',
      admin: {
        initCollapsed: true,
        description:
          'Optional defaults for this project page. Individual gallery images can still override Drift sizing and offsets.',
      },
      fields: [
        {
          name: 'galleryPresentation',
          type: 'group',
          label: 'Gallery layout defaults (optional)',
          fields: [
        {
          name: 'defaultMode',
          type: 'select',
          label: 'Default gallery mode',
          defaultValue: 'drift',
          options: [
            { label: 'Drift', value: 'drift' },
            { label: 'Columns', value: 'columns' },
            { label: 'Row', value: 'order' },
          ],
        },
        {
          name: 'columns',
          type: 'number',
          label: 'Column count',
          defaultValue: 4,
          min: 1,
          max: 8,
          admin: {
            description: 'Number of columns used by Columns mode.',
          },
        },
        {
          name: 'orderColumns',
          type: 'number',
          label: 'Legacy row column count',
          defaultValue: 3,
          min: 1,
          max: 12,
          admin: {
            hidden: true,
          },
        },
        {
          name: 'gap',
          type: 'number',
          label: 'Padding',
          defaultValue: 48,
          min: 0,
          max: 160,
          admin: {
            description: 'Equal horizontal and vertical space between gallery images in pixels.',
          },
        },
        {
          name: 'maxWidth',
          type: 'number',
          defaultValue: 100,
          min: 40,
          max: 100,
          admin: {
            description: 'Maximum gallery width as a percentage of the project page.',
          },
        },
          ],
        },
      ],
    },
    {
      name: 'gallery',
      type: 'array',
      label: 'Project gallery',
      admin: {
        // Sequencing lives entirely in the visual editor. The default
        // expanded Payload rendering must never appear as the main interface.
        hidden: true,
        description:
          'Managed by the visual sequence editor at /admin/visual/projects/:id.',
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          required: true,
          admin: {
            description: 'The Media image shown at this position in the gallery.',
          },
        },
        {
          name: 'pairSlot',
          type: 'select',
          label: 'Pair slot (visual editor)',
          admin: {
            hidden: true,
            description:
              'Written by the visual sequence editor. A right slot immediately after a left slot renders as a two-up row.',
          },
          options: [
            { label: 'Left zone', value: 'left' },
            { label: 'Right zone', value: 'right' },
          ],
        },
        {
          name: 'scale',
          type: 'number',
          label: 'Scale (visual editor)',
          min: 0.3,
          max: 1,
          defaultValue: 1,
          admin: {
            hidden: true,
            step: 0.01,
            description:
              'Relative size within its row zone. 1 fills the zone. Written by the visual sequence editor.',
          },
        },
        {
          name: 'altOverride',
          type: 'text',
          label: 'Alt text override',
          admin: {
            description: 'Optional. Overrides the Media image alt text for this placement.',
          },
        },
        {
          name: 'captionOverride',
          type: 'textarea',
          label: 'Caption override',
          admin: {
            description: 'Optional. Overrides the Media image caption for this placement.',
          },
        },
        {
          type: 'collapsible',
          label: 'Legacy & advanced presentation',
          admin: {
            // All positioning controls are removed from every interface.
            // The visual editor owns pairing + scale; these values are
            // retained in the database only.
            hidden: true,
          },
          fields: [
            {
              name: 'presentation',
              type: 'group',
              label: 'Presentation (legacy)',
              fields: [
            {
              name: 'layoutSize',
              type: 'select',
              defaultValue: 'medium',
              options: [
                {
                  label: 'Full',
                  value: 'full',
                },
                {
                  label: 'Wide',
                  value: 'wide',
                },
                {
                  label: 'Large',
                  value: 'large',
                },
                {
                  label: 'Medium',
                  value: 'medium',
                },
                {
                  label: 'Small',
                  value: 'small',
                },
              ],
            },
            {
              name: 'horizontalPosition',
              type: 'number',
              defaultValue: 0,
              min: -100,
              max: 100,
              admin: {
                description: 'Shift the image left or right from its saved position.',
              },
            },
            {
              name: 'verticalOffset',
              type: 'number',
              defaultValue: 0,
              min: -100,
              max: 100,
              admin: {
                description: 'Shift the image up or down from its saved position.',
              },
            },
            {
              name: 'orderMode',
              type: 'select',
              defaultValue: 'natural',
              options: [
                {
                  label: 'Natural',
                  value: 'natural',
                },
                {
                  label: 'Uniform',
                  value: 'uniform',
                },
              ],
              admin: {
                hidden: true,
              },
            },
            {
              name: 'driftMode',
              type: 'select',
              defaultValue: 'saved',
              options: [
                {
                  label: 'Saved',
                  value: 'saved',
                },
                {
                  label: 'Center',
                  value: 'center',
                },
                {
                  label: 'Cover',
                  value: 'cover',
                },
              ],
            },
            {
              name: 'mobile',
              type: 'group',
              label: 'Mobile settings',
              fields: [
                {
                  name: 'mode',
                  type: 'select',
                  defaultValue: 'show',
                  options: [
                    {
                      label: 'Show',
                      value: 'show',
                    },
                    {
                      label: 'Hide',
                      value: 'hide',
                    },
                    {
                      label: 'Replacement',
                      value: 'replacement',
                    },
                  ],
                },
                {
                  name: 'image',
                  type: 'upload',
                  relationTo: 'media',
                  admin: {
                    description: 'Optional phone-specific image. Reuse an existing Media item when possible.',
                  },
                },
              ],
            },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'scrubImages',
      type: 'array',
      label: 'Thumbnail scrub images',
      admin: {
        description:
          'Optional image sequence used while hovering project and category thumbnails. The primary thumbnail remains the idle frame.',
        initCollapsed: true,
        isSortable: true,
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          required: true,
          admin: {
            description: 'Choose an existing image from this project gallery. Do not upload a duplicate.',
          },
        },
      ],
      validate: (value, { siblingData }) => {
        if (!Array.isArray(value)) return true

        const galleryIds = collectImageIds((siblingData as { gallery?: unknown })?.gallery)
        const scrubIds = new Set<string>()

        for (const item of value) {
          const id = resolveId((item as Record<string, unknown>)?.image)
          if (id === null) continue

          const key = String(id)
          if (scrubIds.has(key)) {
            return 'Each scrub image may only be selected once.'
          }
          scrubIds.add(key)

          if (galleryIds.size > 0 && !galleryIds.has(key)) {
            return "Each scrub image must reference an image already in this project's gallery."
          }
        }

        return true
      },
    },
    {
      name: 'homepageImages',
      type: 'array',
      label: 'Homepage animation images',
      maxRows: 4,
      admin: {
        description:
          'Exactly four references to images already in the project gallery for the homepage hover animation.',
        initCollapsed: true,
        isSortable: true,
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          required: true,
          admin: {
            description: 'Choose from the Media items already used in the project gallery.',
          },
        },
      ],
      validate: (value, { siblingData }) => {
        const project = siblingData as {
          gallery?: unknown
          showOnHomepage?: boolean
        }
        const galleryIds = collectImageIds(project.gallery)
        const selectedIds = collectImageIds(value)

        if (project.showOnHomepage) {
          if (!Array.isArray(value) || value.length !== 4) {
            return 'Homepage projects need exactly four homepage animation images.'
          }

          // A homepage animation is only valid when all four selections can
          // be proven to come from this project's gallery. The regular
          // array-field `maxRows` constraint still caps drafts at four, while
          // this branch supplies the conditional minimum for homepage docs.
          if (galleryIds.size === 0 || selectedIds.size !== 4) {
            return "Each homepage image must reference an image already in this project's gallery."
          }
        }

        if (galleryIds.size > 0) {
          for (const id of selectedIds) {
            if (!galleryIds.has(id)) {
              return "Each homepage image must reference an image already in this project's gallery."
            }
          }
        }

        return true
      },
    },
    {
      name: 'relatedProjects',
      type: 'relationship',
      relationTo: 'projects',
      hasMany: true,
      label: 'Related projects',
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'credits',
      type: 'array',
      label: 'Credits',
      labels: {
        singular: 'Credit',
        plural: 'Credits',
      },
      admin: {
        initCollapsed: true,
        isSortable: true,
      },
      fields: [
        {
          name: 'role',
          type: 'text',
          admin: {
            description: 'For example Photographer, Producer, or Retoucher.',
          },
        },
        {
          name: 'name',
          type: 'text',
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Search & sharing',
      admin: {
        initCollapsed: true,
        description: 'Optional metadata for search results and social sharing.',
      },
      fields: [seoField],
    },
    cargoMigrationField,
  ],
}
