import { describe, expect, it } from 'vitest'

import { Media } from '@/collections/Media'

type AdminField = {
  name?: string
  label?: string
  admin?: { description?: string }
}

function fieldNamed(name: string): AdminField {
  const field = (Media.fields as AdminField[]).find((entry) => entry.name === name)
  if (!field) throw new Error(`Media field not found: ${name}`)
  return field
}

describe('media library editor scope', () => {
  it('labels shared image values as defaults that affect every use', () => {
    expect(Media.labels?.plural).toBe('Media library')
    expect(fieldNamed('alt').admin?.description).toContain('everywhere this image appears')
    expect(fieldNamed('caption').admin?.description).toContain('everywhere this image appears')
    expect(fieldNamed('focalPoint').label).toContain('media library default')
    expect(fieldNamed('doNotCrop').label).toContain('by default')
    expect(fieldNamed('credit').admin?.description).toContain('wherever this image is used')
  })
})
