import { describe, expect, it } from 'vitest'

import { resolvePublicCardLayout } from '@/lib/public-card-layout'

const candidates = [
  { id: 1, title: 'One' },
  { id: 2, title: 'Two' },
  { id: 3, title: 'Three' },
]

describe('resolvePublicCardLayout', () => {
  it('keeps the existing query order when no saved layout exists', () => {
    const result = resolvePublicCardLayout(candidates, undefined)

    expect(result.hasSavedLayout).toBe(false)
    expect(result.projects.map((project) => project.id)).toEqual([1, 2, 3])
    expect(result.projects.every((project) => project.pairSlot === null && project.scale === 1)).toBe(true)
  })

  it('applies saved order and presentation metadata', () => {
    const result = resolvePublicCardLayout(candidates, [
      { id: 'row-two', project: 2, pairSlot: 'right', scale: 0.65 },
      { id: 'row-one', project: { id: 1 }, pairSlot: 'left', scale: 1.2 },
    ])

    expect(result.hasSavedLayout).toBe(true)
    expect(result.projects.map((project) => project.id)).toEqual([2, 1])
    expect(result.projects.map((project) => project.placementId)).toEqual(['row-two', 'row-one'])
    expect(result.projects.map((project) => project.pairSlot)).toEqual(['right', 'left'])
    expect(result.projects.map((project) => project.scale)).toEqual([0.65, 1])
  })

  it('filters stale, duplicate, and ineligible candidates', () => {
    const result = resolvePublicCardLayout(candidates.slice(0, 2), [
      { project: 3 },
      { project: 2 },
      { project: 2 },
      { project: 1 },
    ])

    expect(result.hasSavedLayout).toBe(true)
    expect(result.projects.map((project) => project.id)).toEqual([2, 1])
  })

  it('falls back when every saved row is stale', () => {
    const result = resolvePublicCardLayout(candidates, [{ project: 999 }])

    expect(result.hasSavedLayout).toBe(false)
    expect(result.projects.map((project) => project.id)).toEqual([1, 2, 3])
  })
})

