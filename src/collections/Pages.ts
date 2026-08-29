import type { CollectionConfig } from 'payload'

import { cargoMigrationField } from '../fields/cargoMigration'
import { seoField } from '../fields/seo'

export const Pages: CollectionConfig = {
  slug: 'pages',
  defaultSort: '-updatedAt',
  labels: {
    singular: 'Page',
    plural: 'Pages',
  },
  admin: {
    group: 'Content',
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'status', 'updatedAt'],
    listSearchableFields: ['title', 'slug', 'body'],
    pagination: {
      defaultLimit: 20,
      limits: [10, 20, 40],
    },
    enableListViewSelectAPI: true,
    hideAPIURL: true,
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
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'URL slug',
      admin: {
        description: 'URL-safe identifier used by page links, for example contact.',
      },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'draft',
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
      admin: {
        position: 'sidebar',
        description: 'Draft pages stay private until they are ready to publish.',
      },
    },
    {
      name: 'showInNavigation',
      type: 'checkbox',
      label: 'Show in navigation',
      defaultValue: true,
      admin: {
        description: 'Allow the site navigation settings to link to this page.',
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Page content',
          fields: [
            {
              name: 'body',
              type: 'richText',
              admin: {
                description: 'Main page content.',
              },
            },
            {
              name: 'gallery',
              type: 'array',
              label: 'Portfolio archive gallery',
              admin: {
                description: 'Images retained from the legacy Portfolio archive.',
                initCollapsed: true,
                isSortable: true,
              },
              fields: [
                {
                  name: 'image',
                  type: 'upload',
                  relationTo: 'media',
                  required: true,
                },
                {
                  name: 'alt',
                  type: 'text',
                  label: 'Alt text override',
                },
                {
                  name: 'caption',
                  type: 'textarea',
                  label: 'Caption',
                },
              ],
            },
            // Contact-page extras: only meaningful on the contact page.
            {
              type: 'group',
              name: 'contactExtras',
              label: 'Contact',
              admin: {
                condition: (data, siblingData) =>
                  String((siblingData as { slug?: string })?.slug ?? data?.slug ?? '') === 'contact',
              },
              fields: [
                {
                  name: 'portrait',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Contact portrait',
                  admin: {
                    description: 'Portrait or studio image shown beside the contact copy.',
                  },
                },
                {
                  name: 'socialLinks',
                  type: 'array',
                  label: 'Social links',
                  labels: { singular: 'Social link', plural: 'Social links' },
                  admin: {
                    description: 'Reusable links shown with your contact information.',
                  },
                  fields: [
                    { name: 'label', type: 'text', required: true },
                    { name: 'url', type: 'text', required: true },
                  ],
                },
                {
                  type: 'collapsible',
                  label: 'Advanced contact data',
                  admin: {
                    initCollapsed: true,
                    description: 'Structured values used where email/phone links or listings apply.',
                  },
                  fields: [
                    { name: 'email', type: 'email', label: 'Email address' },
                    { name: 'phone', type: 'text', label: 'Phone number' },
                    {
                      name: 'location',
                      type: 'text',
                      label: 'Location',
                      admin: { description: 'For example Raleigh, North Carolina.' },
                    },
                    { name: 'availability', type: 'text', label: 'Availability / service area' },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: 'Search & sharing',
          fields: [seoField],
        },
      ],
    },
    cargoMigrationField,
  ],
}
