/**
 * Site-wide animation timing defaults and the small adapter shared by the
 * server layout, CSS, and client-side FLIP/lightbox interactions.
 *
 * Values are stored as milliseconds in Payload. CSS receives the same values
 * as custom properties so the first server render uses the configured timing
 * without waiting for client hydration.
 */
export const DEFAULT_MOTION_SETTINGS = {
  uiDuration: 280,
  hoverDuration: 1000,
  dissolveDuration: 1000,
  ambientDissolveDuration: 6000,
  layoutDuration: 3000,
} as const

export type MotionSettings = {
  uiDuration: number
  hoverDuration: number
  dissolveDuration: number
  ambientDissolveDuration: number
  layoutDuration: number
}

type MotionInput = Partial<Record<keyof MotionSettings, unknown>> | null | undefined

const RANGES: Record<keyof MotionSettings, { min: number; max: number }> = {
  uiDuration: { min: 0, max: 2000 },
  hoverDuration: { min: 0, max: 5000 },
  dissolveDuration: { min: 0, max: 5000 },
  ambientDissolveDuration: { min: 0, max: 20000 },
  layoutDuration: { min: 0, max: 10000 },
}

function clamp(value: unknown, fallback: number, min: number, max: number) {
  if (value === null || value === undefined || value === '') return fallback
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(max, Math.max(min, Math.round(numeric)))
}

export function normalizeMotionSettings(input: MotionInput): MotionSettings {
  return {
    uiDuration: clamp(
      input?.uiDuration,
      DEFAULT_MOTION_SETTINGS.uiDuration,
      RANGES.uiDuration.min,
      RANGES.uiDuration.max,
    ),
    hoverDuration: clamp(
      input?.hoverDuration,
      DEFAULT_MOTION_SETTINGS.hoverDuration,
      RANGES.hoverDuration.min,
      RANGES.hoverDuration.max,
    ),
    dissolveDuration: clamp(
      input?.dissolveDuration,
      DEFAULT_MOTION_SETTINGS.dissolveDuration,
      RANGES.dissolveDuration.min,
      RANGES.dissolveDuration.max,
    ),
    ambientDissolveDuration: clamp(
      input?.ambientDissolveDuration,
      DEFAULT_MOTION_SETTINGS.ambientDissolveDuration,
      RANGES.ambientDissolveDuration.min,
      RANGES.ambientDissolveDuration.max,
    ),
    layoutDuration: clamp(
      input?.layoutDuration,
      DEFAULT_MOTION_SETTINGS.layoutDuration,
      RANGES.layoutDuration.min,
      RANGES.layoutDuration.max,
    ),
  }
}

export function motionCssVariables(settings: MotionInput): Record<string, string> {
  const normalized = normalizeMotionSettings(settings)
  return {
    '--motion-ui-duration': `${normalized.uiDuration}ms`,
    '--motion-hover-duration': `${normalized.hoverDuration}ms`,
    '--motion-dissolve-duration': `${normalized.dissolveDuration}ms`,
    '--motion-ambient-dissolve-duration': `${normalized.ambientDissolveDuration}ms`,
    '--motion-layout-duration': `${normalized.layoutDuration}ms`,
  }
}

/** Read the server-provided CSS variable for client-only timers. */
export function readMotionDuration(
  variable: string,
  fallback: number,
  element: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement,
) {
  if (!element || typeof window === 'undefined') return fallback
  const raw = window.getComputedStyle(element).getPropertyValue(variable).trim()
  const value = Number.parseFloat(raw.replace(/ms$/i, ''))
  return Number.isFinite(value) ? Math.max(0, value) : fallback
}
