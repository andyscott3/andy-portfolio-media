'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import type { ReactElement } from 'react'

/** Client-side navigation into a full-window editor route. */
export function RedirectToEditor({ href }: { href: string }): ReactElement {
  const router = useRouter()
  useEffect(() => {
    router.replace(href)
  }, [href, router])
  return null
}
