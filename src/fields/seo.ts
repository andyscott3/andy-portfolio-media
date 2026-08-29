import type { Field } from 'payload'

export const seoField: Field = {
  name: 'seo',
  type: 'group',
  label: 'SEO',
  admin: {
    description: 'Optional search engine and social sharing metadata.',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'SEO title',
      admin: {
        description: 'Leave empty to use the document title.',
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'SEO description',
    },
    {
      name: 'socialImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Social sharing image',
      admin: {
        description: 'Used when the page is shared on social platforms.',
      },
    },
  ],
}
