import type { CollectionConfig } from 'payload'

import { cargoMigrationField } from '../fields/cargoMigration'
import { seoField } from '../fields/seo'

function categoryPreviewURL(
  doc: Record<string, unknown>,
  { req }: { req: { url?: string } },
): string | null {
  const slug = typeof doc.slug === 'string' ? doc.slug.trim() : ''
  if (!slug) return null

  if (!req.url) return `/categories/${encodeURIComponent(slug)}`

  try {
    return new URL(`/categories/${encodeURIComponent(slug)}`, req.url).toString()
  } catch {
    return `/categories/${encodeURIComponent(slug)}`
  }
}

export const Categories: CollectionConfig = {
  slug: 'categories',
  defaultSort: 'name',
  labels: {
    singular: 'Category',
    plural: 'Categories',
  },
  admin: {
    group: 'Content',
    useAsTitle: 'name',
    defaultColumns: ['name', 'description', 'updatedAt'],
    listSearchableFields: ['name', 'slug', 'description'],
    pagination: {
      defaultLimit: 30,
      limits: [15, 30, 60],
    },
    hideAPIURL: true,
    preview: categoryPreviewURL,
    components: {
      views: {
        create: {
          default: {
            Component: '@/components/admin/category-editor-entry#CategoryEditorEntry',
          },
        },
        edit: {
          default: {
            Component: '@/components/admin/category-editor-entry#CategoryEditorEntry',
          },
        },
      },
    },
  },
  access: {
    read: () => true,
    create: ({ req: { user } }) => Boolean(user),
    update: ({ req: { user } }) => Boolean(user),
    delete: ({ req: { user } }) => Boolean(user),
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: {
        components: {
          Cell: '@/components/admin/open-category-editor-cell#OpenCategoryEditorCell',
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
        description: 'URL-safe identifier used by category links, for example portrait.',
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Introduction',
      admin: {
        description: 'Optional copy shown above the category projects.',
      },
    },
    {
      name: 'backgroundImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Background image',
      admin: {
        description: 'Optional page background image.',
      },
    },
    {
      name: 'backgroundBlur',
      type: 'number',
      label: 'Background blur',
      defaultValue: 0,
      min: 0,
      max: 24,
      admin: {
        description: 'Blur applied to the background image.',
      },
    },
    {
      name: 'layout',
      type: 'array',
      label: 'Category sequence',
      admin: {
        hidden: true,
        description: 'Saved visual sequence for this category page. Written by the visual sequence editor.',
      },
      fields: [
        {
          name: 'project',
          type: 'relationship',
          relationTo: 'projects',
          required: true,
        },
        {
          name: 'pairSlot',
          type: 'select',
          options: [
            { label: 'Left zone', value: 'left' },
            { label: 'Right zone', value: 'right' },
          ],
          admin: { hidden: true },
        },
        {
          name: 'scale',
          type: 'number',
          defaultValue: 1,
          min: 0.3,
          max: 1,
          admin: { hidden: true },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Search & sharing',
      admin: { initCollapsed: true },
      fields: [seoField],
    },
    cargoMigrationField,
  ],
}
