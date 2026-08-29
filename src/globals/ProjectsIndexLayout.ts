import type { GlobalConfig } from 'payload'

/**
 * Saved visual sequence for the public Projects index page.
 * Each placement references a Project; page-specific presentation (order,
 * grouping, scale) lives here, never on the Project document.
 */
export const ProjectsIndexLayout: GlobalConfig = {
  slug: 'projects-index-layout',
  label: 'Projects index',
  admin: {
    group: 'Layouts',
    hidden: true,
    description: 'Visual sequence for the public /projects page.',
    hideAPIURL: true,
    components: {
      views: {
        edit: {
          default: {
            Component: '@/components/admin/card-layout-view#ProjectsIndexLayoutEntry',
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
      label: 'Projects index sequence',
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
