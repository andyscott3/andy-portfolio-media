import { describe, expect, it } from 'vitest'

import {
  createMoodboardHistoryState,
  moodboardHistoryReducer,
} from '../../src/lib/moodboard-history'
import type { MoodboardPlacement } from '../../src/lib/collection-types'

const placement = (id: string, x: number): MoodboardPlacement => ({
  id,
  assetId: id,
  x,
  y: 100,
  width: 200,
  height: 100,
  rotation: 12,
  z: 40,
})

describe('moodboardHistoryReducer', () => {
  it('keeps undo and redo availability in state and restores snapshots', () => {
    const first = [placement('one', 100)]
    const second = [placement('one', 240)]
    let state = moodboardHistoryReducer(createMoodboardHistoryState(), {
      type: 'hydrate',
      placements: first,
    })

    state = moodboardHistoryReducer(state, { type: 'commit', placements: second })
    expect(state.past).toHaveLength(1)
    expect(state.future).toHaveLength(0)
    expect(state.placements[0]).toMatchObject({ x: 240, rotation: 0, z: 0 })

    state = moodboardHistoryReducer(state, { type: 'undo' })
    expect(state.placements[0]).toMatchObject({ x: 100 })
    expect(state.past).toHaveLength(0)
    expect(state.future).toHaveLength(1)

    state = moodboardHistoryReducer(state, { type: 'redo' })
    expect(state.placements[0]).toMatchObject({ x: 240 })
    expect(state.past).toHaveLength(1)
    expect(state.future).toHaveLength(0)
  })

  it('updates transient drag state without creating an undo entry', () => {
    const first = [placement('one', 100)]
    const dragged = [placement('one', 300)]
    let state = moodboardHistoryReducer(createMoodboardHistoryState(), {
      type: 'hydrate',
      placements: first,
    })

    state = moodboardHistoryReducer(state, { type: 'transient', placements: dragged })
    expect(state.placements[0]).toMatchObject({ x: 300 })
    expect(state.past).toHaveLength(0)
    expect(state.future).toHaveLength(0)
  })

  it('records the pre-drag snapshot when a transient gesture is committed', () => {
    const first = [placement('one', 100)]
    const dragged = [placement('one', 300)]
    let state = moodboardHistoryReducer(createMoodboardHistoryState(), {
      type: 'hydrate',
      placements: first,
    })

    state = moodboardHistoryReducer(state, { type: 'transient', placements: dragged })
    state = moodboardHistoryReducer(state, {
      type: 'commit',
      placements: dragged,
      before: first,
    })
    state = moodboardHistoryReducer(state, { type: 'undo' })
    expect(state.placements[0]).toMatchObject({ x: 100 })
  })

  it('clears both the board and history', () => {
    const state = moodboardHistoryReducer(
      moodboardHistoryReducer(createMoodboardHistoryState(), {
        type: 'hydrate',
        placements: [placement('one', 100)],
      }),
      { type: 'commit', placements: [placement('one', 200)] },
    )

    expect(moodboardHistoryReducer(state, { type: 'clear' })).toEqual(
      createMoodboardHistoryState(),
    )
  })
})
