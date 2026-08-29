'use client'

import { useEffect, useState } from 'react'

function getColumnCount(configuredColumns: number): number {
  const configured = Math.max(1, Math.round(configuredColumns))
  if (typeof window === 'undefined') return configured
  const breakpointLimit = window.innerWidth <= 720 ? 2 : window.innerWidth <= 900 ? 3 : configured
  return Math.min(configured, breakpointLimit)
}

export function useResponsiveColumnCount(configuredColumns: number): number {
  const [columnCount, setColumnCount] = useState(() => Math.max(1, Math.round(configuredColumns)))

  useEffect(() => {
    const update = () => setColumnCount(getColumnCount(configuredColumns))
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [configuredColumns])

  return columnCount
}
