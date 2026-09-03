import { afterEach, describe, expect, it } from 'vitest'

import { getScrubNetworkPolicy } from '@/lib/scrub-preloader'

const originalConnection = Object.getOwnPropertyDescriptor(navigator, 'connection')

afterEach(() => {
  if (originalConnection) {
    Object.defineProperty(navigator, 'connection', originalConnection)
  } else {
    Reflect.deleteProperty(navigator, 'connection')
  }
})

describe('scrub-frame network policy', () => {
  it.each(['slow-2g', '2g', '3g'])('avoids speculative loading on %s', (effectiveType) => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { effectiveType, saveData: false },
    })

    expect(getScrubNetworkPolicy()).toEqual({
      constrained: true,
      effectiveType,
      saveData: false,
    })
  })

  it('honors Save-Data even on a fast connection', () => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { effectiveType: '4g', saveData: true },
    })

    expect(getScrubNetworkPolicy()).toEqual({
      constrained: true,
      effectiveType: '4g',
      saveData: true,
    })
  })

  it('allows proximity warming on an unconstrained connection', () => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { effectiveType: '4g', saveData: false },
    })

    expect(getScrubNetworkPolicy()).toEqual({
      constrained: false,
      effectiveType: '4g',
      saveData: false,
    })
  })
})
