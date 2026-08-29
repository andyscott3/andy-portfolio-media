export type LayoutMode = 'drift' | 'columns' | 'order'

export function layoutModeLabel(mode: LayoutMode): string {
  return mode === 'drift' ? 'Drift' : mode === 'columns' ? 'Columns' : 'Row'
}

const LAYOUT_MODE_STORAGE_KEY = 'andy-portfolio-layout-mode'

export function getStoredLayoutMode(): LayoutMode | null {
  if (typeof window === 'undefined') return null
  const value = window.localStorage.getItem(LAYOUT_MODE_STORAGE_KEY)
  return value === 'drift' || value === 'columns' || value === 'order'
    ? value
    : null
}

export function storeLayoutMode(mode: LayoutMode) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(LAYOUT_MODE_STORAGE_KEY, mode)
}
