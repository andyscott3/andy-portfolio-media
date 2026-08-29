import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MOTION_SETTINGS,
  motionCssVariables,
  normalizeMotionSettings,
} from '@/lib/motion'

describe('motion settings', () => {
  it('falls back to the current defaults when an older site has no values', () => {
    expect(normalizeMotionSettings(undefined)).toEqual(DEFAULT_MOTION_SETTINGS)
  })

  it('clamps and rounds persisted values to safe runtime timings', () => {
    expect(
      normalizeMotionSettings({
        uiDuration: null,
        hoverDuration: 100.6,
        dissolveDuration: 99999,
        ambientDissolveDuration: 'not-a-duration',
        layoutDuration: 0,
      }),
    ).toEqual({
      uiDuration: 280,
      hoverDuration: 101,
      dissolveDuration: 5000,
      ambientDissolveDuration: 6000,
      layoutDuration: 0,
    })
  })

  it('emits the same millisecond values consumed by CSS and client timers', () => {
    expect(motionCssVariables({ layoutDuration: 2400 })).toMatchObject({
      '--motion-layout-duration': '2400ms',
      '--motion-dissolve-duration': '1000ms',
    })
  })
})
