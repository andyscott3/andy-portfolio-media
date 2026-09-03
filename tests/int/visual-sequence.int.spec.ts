import { describe, expect, it } from 'vitest'

import {
  breakPair,
  createPair,
  deriveDefaultDriftSequence,
  deriveRows,
  insertPlacement,
  normalizeSequence,
  setPlacementScale,
  swapPlacements,
} from '../../src/lib/visual-sequence'

type Item = { id: string; pairSlot?: 'left' | 'right' | null; scale?: number | null }

const item = (id: string, extra: Partial<Item> = {}): Item => ({ id, ...extra })

describe('deriveRows', () => {
  it('groups consecutive left/right marks into pairs', () => {
    const rows = deriveRows([
      item('1', { pairSlot: 'left' }),
      item('2', { pairSlot: 'right' }),
      item('3'),
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0].type).toBe('pair')
    if (rows[0].type === 'pair') {
      expect(rows[0].left.id).toBe('1')
      expect(rows[0].right.id).toBe('2')
    }
    expect(rows[1]).toEqual({ type: 'single', item: item('3') })
  });

  it('treats orphan marks as singles', () => {
    const rows = deriveRows([item('1', { pairSlot: 'right' }), item('2', { pairSlot: 'left' })])
    expect(rows.every((row) => row.type === 'single')).toBe(true)
})})

describe('deriveDefaultDriftSequence', () => {
  it('creates a stable single-and-pair rhythm without changing item order', () => {
    const source = Array.from({ length: 9 }, (_, index) => item(String(index + 1)))
    const sequence = deriveDefaultDriftSequence(source)
    const rows = deriveRows(sequence)

    expect(sequence.map((entry) => entry.id)).toEqual(source.map((entry) => entry.id))
    expect(rows.map((row) => row.type)).toEqual(['single', 'pair', 'pair', 'pair', 'pair'])
    expect(sequence[0].scale).toBeLessThan(1)
    expect(sequence[1]).toMatchObject({ pairSlot: 'left' })
    expect(sequence[2]).toMatchObject({ pairSlot: 'right' })
    expect(sequence[1].scale).not.toBe(sequence[2].scale)
  })

  it('does not mutate the source placements', () => {
    const source = [item('1'), item('2'), item('3')]
    deriveDefaultDriftSequence(source)
    expect(source).toEqual([item('1'), item('2'), item('3')])
  })
})

describe('swapPlacements', () => {
  it('inherits destination slot role and scale (acceptance #5, #7)', () => {
    // Row 1: [1][2]  Row 2: [3]
    const items = [
      item('1', { pairSlot: 'left', scale: 0.8 }),
      item('2', { pairSlot: 'right' }),
      item('3'),
    ]
    const next = swapPlacements(items, '3', '2')
    expect(next.map((entry) => entry.id)).toEqual(['1', '3', '2'])
    // Incoming 3 takes slot 2's right role; displaced 2 becomes single with its own scale.
    expect(next[1]).toMatchObject({ id: '3', pairSlot: 'right' })
    expect(next[2]).toMatchObject({ id: '2' })
    expect(next[2].pairSlot ?? null).toBeNull()
  })

  it('keeps overall composition stable after a swap inside a pair', () => {
    const items = [
      item('1', { pairSlot: 'left' }),
      item('2', { pairSlot: 'right', scale: 0.6 }),
    ]
    const next = swapPlacements(items, '1', '2')
    const rows = deriveRows(next)
    expect(rows).toHaveLength(1)
    expect(rows[0].type).toBe('pair')
    if (rows[0].type === 'pair') {
      expect(rows[0].left.id).toBe('2')
      expect(rows[0].right.id).toBe('1')
      expect(rows[0].right.scale).toBe(0.6)
    }
  })
})

describe('insertPlacement', () => {
  it('inserts between items and shifts the sequence (acceptance #6)', () => {
    const items = [item('1'), item('2'), item('3')]
    const next = insertPlacement(items, '3', '1', 'after')
    expect(next.map((entry) => entry.id)).toEqual(['1', '3', '2'])
  })

  it('clears pairing on the moved item but keeps its scale', () => {
    const items = [item('1', { pairSlot: 'left' }), item('2', { pairSlot: 'right' }), item('3', { scale: 0.5 })]
    const next = insertPlacement(items, '3', '1', 'before')
    expect(next[0]).toMatchObject({ id: '3', scale: 0.5 })
    expect(next[0].pairSlot ?? null).toBeNull()
  })
})

describe('createPair / breakPair', () => {
  it('pairs beside a target on the requested side and dissolves only the target row', () => {
    const items = [
      item('1', { pairSlot: 'left' }),
      item('2', { pairSlot: 'right' }),
      item('3'),
      item('4'),
    ]
    const next = createPair(items, '4', '1', 'right')
    const rows = deriveRows(next)
    expect(rows[0].type).toBe('pair')
    if (rows[0].type === 'pair') {
      expect(rows[0].left.id).toBe('1')
      expect(rows[0].right.id).toBe('4')
    }
    // Row 2 keeps 3 as a single; old partner 2 remains in sequence as a single.
    expect(rows.slice(1).map((row) => (row.type === 'single' ? row.item.id : 'pair'))).toEqual([
      '2',
      '3',
    ])
  })

  it('breaks the pair containing the item (acceptance: unpair)', () => {
    const items = [
      item('1', { pairSlot: 'left' }),
      item('2', { pairSlot: 'right', scale: 0.7 }),
      item('3'),
    ]
    const next = breakPair(items, '2')
    expect(next.map((entry) => entry.pairSlot ?? null)).toEqual([null, null, null])
    expect(next[1].scale).toBe(0.7)
  })
})

describe('normalizeSequence', () => {
  it('rewrites stray marks to canonical form without touching order or scale', () => {
    const items = [
      item('1', { pairSlot: 'right', scale: 0.9 }),
      item('2', { pairSlot: 'left' }),
    ]
    const next = normalizeSequence(items)
    expect(next.map((entry) => entry.pairSlot ?? null)).toEqual([null, null])
    expect(next[0].scale).toBe(0.9)
    expect(next.map((entry) => entry.id)).toEqual(['1', '2'])
  })
})

describe('setPlacementScale', () => {
  it('clamps into range', () => {
    const next = setPlacementScale([item('1')], '1', 42)
    expect(next[0].scale).toBeLessThanOrEqual(1)
  })
})
