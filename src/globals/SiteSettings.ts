import type { Field, GlobalConfig } from 'payload'

const identityFields: Field[] = [
  {
    name: 'siteName',
    type: 'text',
    label: 'Site title',
    required: true,
    defaultValue: 'Andy J. Scott',
    admin: {
      description: 'The name shown in the browser title, header, and sharing metadata.',
    },
  },
  {
    name: 'logo',
    type: 'upload',
    relationTo: 'media',
    label: 'Site logo',
    admin: {
      description: 'Optional logo used by the header or sharing metadata.',
    },
  },
]

const navigationField: Field = {
  name: 'navigation',
  type: 'array',
  label: 'Primary navigation',
  labels: {
    singular: 'Navigation link',
    plural: 'Navigation links',
  },
  admin: {
    description: 'Set the links and sequence visitors see in the site header.',
    isSortable: true,
  },
  fields: [
    {
      name: 'label',
      type: 'text',
      label: 'Link label',
      required: true,
    },
    {
      name: 'type',
      type: 'select',
      label: 'Link type',
      defaultValue: 'internal',
      options: [
        {
          label: 'Internal page',
          value: 'internal',
        },
        {
          label: 'External link',
          value: 'external',
        },
      ],
    },
    {
      name: 'page',
      type: 'relationship',
      label: 'Page',
      relationTo: 'pages',
      admin: {
        condition: (_data, siblingData) =>
          (siblingData as { type?: string })?.type !== 'external',
        description: 'Choose the internal page this link should open.',
      },
    },
    {
      name: 'url',
      type: 'text',
      label: 'URL',
      admin: {
        condition: (_data, siblingData) =>
          (siblingData as { type?: string })?.type === 'external',
        description: 'Include the full address, for example https://example.com.',
      },
    },
    {
      name: 'openInNewTab',
      type: 'checkbox',
      label: 'Open in a new tab',
      defaultValue: false,
      admin: {
        condition: (_data, siblingData) =>
          (siblingData as { type?: string })?.type === 'external',
      },
    },
  ],
}

const contactField: Field = {
  name: 'contact',
  type: 'group',
  label: 'Contact information',
  admin: {
    description: 'The copy, contact details, and portrait used on the contact page.',
  },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Contact headline',
      defaultValue: 'Commercial and Editorial Photographer & Director',
    },
    {
      name: 'email',
      type: 'email',
      label: 'Email address',
    },
    {
      name: 'phone',
      type: 'text',
      label: 'Phone number',
    },
    {
      name: 'location',
      type: 'text',
      label: 'Location',
      admin: {
        description: 'For example Raleigh, North Carolina.',
      },
    },
    {
      name: 'availability',
      type: 'text',
      label: 'Availability note',
      admin: {
        description: 'Optional line about project availability.',
      },
    },
    {
      name: 'clients',
      type: 'textarea',
      label: 'Clients / supporting copy',
      admin: {
        description: 'Client list or other supporting paragraph.',
      },
    },
    {
      name: 'award',
      type: 'textarea',
      label: 'Awards / recognition',
      admin: {
        description: 'Optional award or recognition paragraph.',
      },
    },
    {
      name: 'biography',
      type: 'textarea',
      label: 'Biography',
      admin: {
        description: 'Short biography shown in the contact panel and page.',
      },
    },
    {
      name: 'portrait',
      type: 'upload',
      relationTo: 'media',
      label: 'Contact portrait',
      admin: {
        description: 'Portrait or studio image shown beside the contact copy.',
      },
    },
  ],
}

const socialLinksField: Field = {
  name: 'socialLinks',
  type: 'array',
  label: 'Social links',
  labels: {
    singular: 'Social link',
    plural: 'Social links',
  },
  admin: {
    description: 'Optional links shown with your contact information.',
    isSortable: true,
  },
  fields: [
    {
      name: 'label',
      type: 'text',
      label: 'Link label',
      required: true,
    },
    {
      name: 'url',
      type: 'text',
      label: 'URL',
      required: true,
    },
  ],
}

const seoField: Field = {
  name: 'seo',
  type: 'group',
  label: 'Search and sharing defaults',
  admin: {
    description: 'Fallback metadata used when an individual page or project has no overrides.',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Default search title',
      admin: {
        description: 'Leave empty to use the site title.',
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Default search description',
    },
    {
      name: 'socialImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Default sharing image',
      admin: {
        description: 'Image used when a page is shared without its own social image.',
      },
    },
  ],
}

const homepageField: Field = {
  name: 'homepage',
  type: 'group',
  label: 'Homepage layout',
  admin: {
    description: 'Choose the default gallery mode and its shared sizing constraints.',
  },
  fields: [
    {
      name: 'intro',
      type: 'textarea',
      label: 'Intro copy',
      admin: {
        description: 'Optional copy shown above the homepage project gallery.',
      },
    },
    {
      name: 'defaultLayoutMode',
      type: 'select',
      label: 'Default gallery mode',
      defaultValue: 'drift',
      options: [
        {
          label: 'Drift',
          value: 'drift',
        },
        {
          label: 'Columns',
          value: 'columns',
        },
        {
          label: 'Row',
          value: 'order',
        },
      ],
      admin: {
        description: 'The mode visitors see before choosing a different layout on their device.',
      },
    },
    {
      name: 'columns',
      type: 'number',
      label: 'Column count',
      defaultValue: 4,
      min: 1,
      max: 8,
      admin: {
        description: 'Number of columns used by the homepage Columns mode.',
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
      name: 'orderItemHeight',
      type: 'number',
      label: 'Row image height',
      defaultValue: 220,
      min: 80,
      max: 600,
      admin: {
        description: 'Shared image height in pixels for the homepage Row mode.',
      },
    },
    {
      name: 'maxWidth',
      type: 'number',
      label: 'Gallery width',
      defaultValue: 100,
      min: 40,
      max: 100,
      admin: {
        description: 'Maximum homepage gallery width as a percentage of the viewport.',
      },
    },
  ],
}

const motionField: Field = {
  name: 'motion',
  type: 'group',
  label: 'Motion timing',
  admin: {
    description:
      'Set the speed of the site-wide fades, hover interactions, layout changes, and interface feedback. Values are in milliseconds; 0 disables that transition.',
  },
  fields: [
    {
      name: 'dissolveDuration',
      type: 'number',
      label: 'Dissolves & fades (ms)',
      defaultValue: 1000,
      min: 0,
      max: 5000,
      admin: {
        description:
          'Image, page, contact-panel, and lightbox fade transitions. A shorter value feels more immediate.',
      },
    },
    {
      name: 'ambientDissolveDuration',
      type: 'number',
      label: 'Ambient background dissolve (ms)',
      defaultValue: 6000,
      min: 0,
      max: 20000,
      admin: {
        description:
          'The soft background cross-fade triggered while hovering homepage projects.',
      },
    },
    {
      name: 'hoverDuration',
      type: 'number',
      label: 'Mouseover & hover (ms)',
      defaultValue: 1000,
      min: 0,
      max: 5000,
      admin: {
        description:
          'Photo expansion, hover titles, project-card reveals, and collection button expansion.',
      },
    },
    {
      name: 'layoutDuration',
      type: 'number',
      label: 'Display-mode movement (ms)',
      defaultValue: 3000,
      min: 0,
      max: 10000,
      admin: {
        description:
          'How long images move between Drift, Columns, and Row. Set 0 for an instant switch.',
      },
    },
    {
      name: 'uiDuration',
      type: 'number',
      label: 'Interface details (ms)',
      defaultValue: 280,
      min: 0,
      max: 2000,
      admin: {
        description:
          'Small color, border, icon, toolbar, and control-state transitions throughout the site.',
      },
    },
  ],
}

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Site settings',
  admin: {
    hideAPIURL: true,
  },
  access: {
    read: () => true,
    update: ({ req: { user } }) => Boolean(user),
  },
  // Tabs are UI-only. Their child fields are flattened by Payload, so this
  // reorganizes the editor without changing any stored keys or API shapes.
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Site',
          fields: [...identityFields, navigationField],
        },
        {
          label: 'Contact',
          // Contact is authored as a page (slug "contact") in Pages. These
          // fields are retained as migration sources until the migration is
          // verified; they are hidden from every interface.
          admin: {
            condition: () => false,
          },
          fields: [contactField, socialLinksField],
        },
        {
          label: 'Homepage & design',
          // Homepage display controls now live in the Homepage Design editor,
          // beside the card sequence they affect. Keep this tab in the schema
          // for backwards-compatible storage/API reads, but do not expose a
          // second place to edit the same values.
          admin: {
            condition: () => false,
          },
          fields: [homepageField],
        },
        {
          label: 'Motion & interaction',
          fields: [motionField],
        },
        {
          label: 'Search & sharing',
          fields: [seoField],
        },
      ],
    },
  ],
}
