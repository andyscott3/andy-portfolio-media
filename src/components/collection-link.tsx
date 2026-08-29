'use client'

import Link from 'next/link'

import { useCollection } from './collection-provider'

export default function CollectionLink() {
  const { document } = useCollection()
  const count = document.assets.length
  const countLabel = count > 99 ? '99+' : String(count)

  return (
    <Link aria-label={`Moodboard, ${count} ${count === 1 ? 'image' : 'images'}`} className="collection-link" href="/moodboard">
      <span className="collection-link__word">Moodboard</span>
      {count > 0 ? <span aria-hidden="true" className="collection-link__count">{countLabel}</span> : null}
    </Link>
  )
}
