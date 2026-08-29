import type { GlobalConfig } from 'payload'

/**
 * Saved visual sequence for the homepage.
 * Eligibility stays on the Project (`showOnHomepage`); order, grouping and
 * scale live here.
 */
export const HomepageLayout: GlobalConfig = {
  slug: 'homepage-layout',
  label: 'Homepage',
  admin: {
    group: 'Layouts',
    hidden: true,
    description: 'Visual sequence for the public homepage.',
    hideAPIURL: true,
    components: {
      views: {
        edit: {
          default: {
            Component: '@/components/admin/card-layout-view#HomepageLayoutEntry',
          },
        },
      },
    },
  },
  access: {
    read: () => true,
    update: ({ req: { user } }) => Boolean(user),
  },
  fields: [
    {
      name: 'placements',
      type: 'array',
      label: 'Homepage sequence',
      admin: {
        description: 'Written by the visual sequence editor.',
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
  ],
}
