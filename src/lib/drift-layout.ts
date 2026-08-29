/**
 * Durable, design-specific Drift overrides.
 *
 * The first version of the homepage editor stored width and offsets directly
 * on `homepagePresentation`. Keep those fields as the source of legacy
 * values, and use this small versioned object for new direct-manipulation
 * controls. Unknown/future keys are intentionally ignored by the renderer so
 * a later editor can extend the shape without breaking older builds.
 */
export const DRIFT_OVERRIDE_VERSION = 1 as const

export type DriftOverrideV1 = {
  version: typeof DRIFT_OVERRIDE_VERSION
  /** Relative scale applied to the legacy Drift width. */
  scale: number
  /** Additional horizontal offset in percentage points. */
  x: number
  /** Additional vertical offset in pixels. */
  y: number
}

export type LegacyDriftPresentation = {
  driftWidth?: number | null
  driftOffset?: number | null
  driftHorizontalOffset?: number | null
  driftOverrides?: unknown
}

export type ResolvedDriftPresentation = {
  width: number
  offset: number
  horizontalOffset: number
  override: DriftOverrideV1
}

const DEFAULT_DRIFT_WIDTH = 38
const DEFAULT_DRIFT_OFFSET = 0
const DEFAULT_DRIFT_HORIZONTAL_OFFSET = 0
const MIN_DRIFT_WIDTH = 20
const MAX_DRIFT_WIDTH = 50
const MAX_RENDERED_DRIFT_WIDTH = 70
const MIN_DRIFT_SCALE = 0.55
const MAX_DRIFT_SCALE = 1.6
const MIN_DRIFT_X = -45
const MAX_DRIFT_X = 45
const MIN_DRIFT_Y = -160
const MAX_DRIFT_Y = 160

function numeric(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback
  const result = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(result) ? result : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** Normalize stored or client-edited values into the current v1 shape. */
export function normalizeDriftOverride(value: unknown): DriftOverrideV1 {
  const candidate = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

  return {
    version: DRIFT_OVERRIDE_VERSION,
    scale: round(clamp(numeric(candidate.scale, 1), MIN_DRIFT_SCALE, MAX_DRIFT_SCALE)),
    x: round(clamp(numeric(candidate.x, 0), MIN_DRIFT_X, MAX_DRIFT_X)),
    y: round(clamp(numeric(candidate.y, 0), MIN_DRIFT_Y, MAX_DRIFT_Y)),
  }
}

/**
 * Resolve legacy fields plus v1 overrides. Legacy values remain meaningful
 * when no object has been saved, which keeps existing projects unchanged.
 */
export function resolveDriftPresentation(
  value: LegacyDriftPresentation | null | undefined,
): ResolvedDriftPresentation {
  const source = value ?? {}
  const override = normalizeDriftOverride(source.driftOverrides)
  const legacyWidth = clamp(numeric(source.driftWidth, DEFAULT_DRIFT_WIDTH), MIN_DRIFT_WIDTH, MAX_DRIFT_WIDTH)
  const legacyOffset = clamp(numeric(source.driftOffset, DEFAULT_DRIFT_OFFSET), MIN_DRIFT_Y, MAX_DRIFT_Y)
  const legacyHorizontal = clamp(
    numeric(source.driftHorizontalOffset, DEFAULT_DRIFT_HORIZONTAL_OFFSET),
    MIN_DRIFT_X,
    MAX_DRIFT_X,
  )

  return {
    width: round(clamp(legacyWidth * override.scale, MIN_DRIFT_WIDTH, MAX_RENDERED_DRIFT_WIDTH)),
    offset: round(clamp(legacyOffset + override.y, MIN_DRIFT_Y, MAX_DRIFT_Y)),
    horizontalOffset: round(clamp(legacyHorizontal + override.x, MIN_DRIFT_X, MAX_DRIFT_X)),
    override,
  }
}

export const driftEditorLimits = {
  scale: { min: MIN_DRIFT_SCALE, max: MAX_DRIFT_SCALE, step: 0.01 },
  x: { min: MIN_DRIFT_X, max: MAX_DRIFT_X, step: 1 },
  y: { min: MIN_DRIFT_Y, max: MAX_DRIFT_Y, step: 1 },
} as const
