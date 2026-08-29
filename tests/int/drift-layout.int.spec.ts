import { describe, expect, it } from 'vitest'

import {
  DRIFT_OVERRIDE_VERSION,
  normalizeDriftOverride,
  resolveDriftPresentation,
} from '../../src/lib/drift-layout'

describe('Drift visual overrides', () => {
  it('normalizes malformed or out-of-range editor values', () => {
    expect(normalizeDriftOverride({ version: 99, scale: 99, x: -999, y: 'nope' })).toEqual({
      version: DRIFT_OVERRIDE_VERSION,
      scale: 1.6,
      x: -45,
      y: 0,
    })
  })

  it('keeps legacy values when no versioned override exists', () => {
    expect(resolveDriftPresentation({ driftWidth: 42, driftOffset: 8, driftHorizontalOffset: -4 })).toMatchObject({
      width: 42,
      offset: 8,
      horizontalOffset: -4,
      override: { version: 1, scale: 1, x: 0, y: 0 },
    })
  })

  it('treats empty legacy fields as automatic defaults', () => {
    expect(resolveDriftPresentation({ driftWidth: null, driftOffset: null, driftHorizontalOffset: null })).toMatchObject({
      width: 38,
      offset: 0,
      horizontalOffset: 0,
    })
  })

  it('layers v1 scale and position over legacy values', () => {
    expect(resolveDriftPresentation({
      driftWidth: 36,
      driftOffset: 4,
      driftHorizontalOffset: 3,
      driftOverrides: { version: 1, scale: 1.25, x: -6, y: 12 },
    })).toMatchObject({
      width: 45,
      offset: 16,
      horizontalOffset: -3,
    })
  })
})
