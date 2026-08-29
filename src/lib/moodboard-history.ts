import type { MoodboardPlacement } from './collection-types'
import { reindexPlacementStack } from './collection-types'

const HISTORY_LIMIT = 100

export type MoodboardHistoryState = {
  placements: MoodboardPlacement[]
  past: MoodboardPlacement[][]
  future: MoodboardPlacement[][]
}

export type MoodboardHistoryAction =
  | { type: 'hydrate'; placements: MoodboardPlacement[] }
  | { type: 'commit'; placements: MoodboardPlacement[]; before?: MoodboardPlacement[] }
  | { type: 'transient'; placements: MoodboardPlacement[] }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'clear' }

function normalize(placements: MoodboardPlacement[]): MoodboardPlacement[] {
  return reindexPlacementStack(placements.map((placement) => ({ ...placement, rotation: 0 })))
}

export function createMoodboardHistoryState(): MoodboardHistoryState {
  return { placements: [], past: [], future: [] }
}

export function moodboardHistoryReducer(
  state: MoodboardHistoryState,
  action: MoodboardHistoryAction,
): MoodboardHistoryState {
  switch (action.type) {
    case 'hydrate':
      return { placements: normalize(action.placements), past: [], future: [] }
    case 'commit':
      return {
        placements: normalize(action.placements),
        past: [...state.past, normalize(action.before ?? state.placements)].slice(-HISTORY_LIMIT),
        future: [],
      }
    case 'transient':
      return { ...state, placements: normalize(action.placements) }
    case 'undo': {
      const previous = state.past[state.past.length - 1]
      if (!previous) return state
      return {
        placements: previous,
        past: state.past.slice(0, -1),
        future: [...state.future, state.placements].slice(-HISTORY_LIMIT),
      }
    }
    case 'redo': {
      const next = state.future[state.future.length - 1]
      if (!next) return state
      return {
        placements: next,
        past: [...state.past, state.placements].slice(-HISTORY_LIMIT),
        future: state.future.slice(0, -1),
      }
    }
    case 'clear':
      return createMoodboardHistoryState()
  }
}
