import type { CollectionConfig } from 'payload'

import { cargoMigrationField } from '../fields/cargoMigration'

export const Media: CollectionConfig = {
  slug: 'media',
  defaultSort: '-updatedAt',
  labels: {
    singular: 'Image',
    plural: 'Media library',
  },
  admin: {
    group: 'Media',
    useAsTitle: 'alt',
    defaultColumns: ['alt', 'filename', 'mimeType', 'width', 'height', 'updatedAt'],
    listSearchableFields: ['alt', 'caption', 'filename', 'credit'],
    pagination: {
      defaultLimit: 24,
      limits: [12, 24, 48, 96],
    },
    enableListViewSelectAPI: true,
    hideAPIURL: true,
  },
  access: {
    read: () => true,
    create: ({ req: { user } }) => Boolean(user),
    update: ({ req: { user } }) => Boolean(user),
    delete: ({ req: { user } }) => Boolean(user),
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Alt text',
      required: true,
      admin: {
        description:
          'Media library default used by screen readers and search engines everywhere this image appears. A project can override it for one placement.',
      },
    },
    {
      name: 'caption',
      type: 'textarea',
      label: 'Caption',
      admin: {
        description:
          'Media library default caption used everywhere this image appears. A project can override it for one placement.',
      },
    },
    {
      name: 'focalPoint',
      type: 'group',
      label: 'Focal point (media library default)',
      admin: {
        description:
          'Default crop focus for this image. Changes affect every framed use of the image unless a future placement-specific crop is added.',
      },
      fields: [
        {
          name: 'x',
          type: 'number',
          defaultValue: 0.5,
          min: 0,
          max: 1,
          required: true,
          admin: {
            description: 'Horizontal focus: 0 is left, 1 is right.',
          },
        },
        {
          name: 'y',
          type: 'number',
          defaultValue: 0.5,
          min: 0,
          max: 1,
          required: true,
          admin: {
            description: 'Vertical focus: 0 is top, 1 is bottom.',
          },
        },
      ],
    },
    {
      name: 'doNotCrop',
      type: 'checkbox',
      label: 'Show full image by default',
      defaultValue: false,
      admin: {
        description:
          'Media library default: preserve the complete image instead of cropping it to a frame everywhere it is used.',
      },
    },
    {
      name: 'mobileReplacement',
      type: 'upload',
      relationTo: 'media',
      label: 'Default mobile replacement',
      admin: {
        description:
          'Optional media library default for phone layouts. This affects every use of the image; use the visual editor for a project-specific phone image.',
      },
    },
    {
      name: 'credit',
      type: 'text',
      label: 'Copyright / credit',
      admin: {
        description:
          'Media library default copyright, photographer, or source credit shown wherever this image is used.',
      },
    },
    cargoMigrationField,
  ],
  upload: {
    // These are not supported on Workers yet due to lack of sharp
    crop: false,
    focalPoint: false,
  },
}
