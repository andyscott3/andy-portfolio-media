import { describe, expect, it } from 'vitest'

import { Projects } from '@/collections/Projects'
import { resolvePublicCardLayout } from '@/lib/public-card-layout'

type ValidatorContext = { siblingData?: unknown }

type HomepageImagesField = {
  minRows?: number
  maxRows?: number
  validate?: (value: unknown, context: ValidatorContext) => true | string
}

const homepageImagesField = Projects.fields.find(
  (field) => 'name' in field && field.name === 'homepageImages',
) as unknown as HomepageImagesField | undefined

if (!homepageImagesField?.validate) {
  throw new Error('Projects.homepageImages validation is not configured')
}

const validateHomepageImages = (value: unknown, siblingData: Record<string, unknown>) =>
  homepageImagesField.validate!(value, { siblingData })

const gallery = [1, 2, 3, 4].map((image) => ({ image }))
const homepageImages = [1, 2, 3, 4].map((image) => ({ image }))

describe('homepage project eligibility', () => {
  it('allows a non-homepage draft to save without animation images', () => {
    expect(homepageImagesField.minRows).toBeUndefined()
    expect(validateHomepageImages([], { showOnHomepage: false, gallery: [] })).toBe(true)
    expect(validateHomepageImages(undefined, { showOnHomepage: false, gallery: [] })).toBe(true)
  })

  it('requires exactly four gallery-backed images for homepage projects', () => {
    expect(validateHomepageImages(homepageImages, { showOnHomepage: true, gallery })).toBe(true)
    expect(validateHomepageImages([], { showOnHomepage: true, gallery })).toContain('exactly four')
    expect(
      validateHomepageImages(homepageImages, {
        showOnHomepage: true,
        gallery: [{ image: 1 }, { image: 2 }, { image: 3 }],
      }),
    ).toContain('gallery')
    expect(validateHomepageImages(homepageImages, { showOnHomepage: true, gallery: [] })).toContain('gallery')
  })
})

describe('homepage project query and layout resolution', () => {
  it('resolves every eligible project and saved placement beyond ten items', () => {
    const candidates = Array.from({ length: 12 }, (_, index) => ({
      id: index + 1,
      title: `Project ${index + 1}`,
    }))
    const placements = candidates.map((project, index) => ({
      id: `placement-${project.id}`,
      project: project.id,
      pairSlot: index % 2 === 0 ? 'left' : 'right',
      scale: 1,
    }))

    const result = resolvePublicCardLayout(candidates, placements)

    expect(result.hasSavedLayout).toBe(true)
    expect(result.projects).toHaveLength(12)
    expect(result.projects.map((project) => project.id)).toEqual(candidates.map((project) => project.id))
  })
})
