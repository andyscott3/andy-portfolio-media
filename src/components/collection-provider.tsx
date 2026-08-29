'use client'

import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import type {
  CollectionAsset,
  CollectionBackground,
  CollectionDocument,
  MoodboardPlacement,
} from '@/lib/collection-types'
import {
  createDefaultPlacements,
  createPlacementAtFreeSlot,
  EMPTY_COLLECTION,
  isCollectionDocument,
  isPristinePlacementSet,
  normalizeCollectionDocument,
  reindexPlacementStack,
} from '@/lib/collection-types'

const DATABASE_NAME = 'andy-portfolio-collection'
const STORE_NAME = 'documents'
const DOCUMENT_KEY = 'current'

type CollectionContextValue = {
  document: CollectionDocument
  hydrated: boolean
  addAsset: (asset: CollectionAsset) => void
  clear: () => void
  hasAsset: (mediaId: string | number) => boolean
  moveAsset: (mediaId: string, delta: number) => void
  removeAsset: (mediaId: string | number) => void
  setBackground: (background: CollectionBackground) => void
  setPlacements: (placements: MoodboardPlacement[]) => void
}

const CollectionContext = createContext<CollectionContextValue | null>(null)

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readDocument() {
  const database = await openDatabase()
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const request = database.transaction(STORE_NAME).objectStore(STORE_NAME).get(DOCUMENT_KEY)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    database.close()
  }
}

async function writeDocument(document: CollectionDocument) {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(document, DOCUMENT_KEY)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

export function CollectionProvider({ children }: { children: ReactNode }) {
  const [document, setDocument] = useState<CollectionDocument>(EMPTY_COLLECTION)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    let active = true
    void readDocument()
      .then((saved) => {
        if (active && isCollectionDocument(saved)) setDocument(normalizeCollectionDocument(saved))
      })
      .catch((): void => undefined)
      .finally(() => {
        if (active) setHydrated(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!hydrated) return
    const timer = window.setTimeout((): void => {
      void writeDocument(document).catch((): void => undefined)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [document, hydrated])

  const addAsset = useCallback((asset: CollectionAsset) => {
    setDocument((current) =>
      current.assets.some((item) => item.mediaId === asset.mediaId)
        ? current
        : (() => {
            const assets = [...current.assets, asset]
            const placements = reindexPlacementStack(current.placements)
            const nextPlacements = isPristinePlacementSet(current.assets, placements)
              ? createDefaultPlacements(assets, placements)
              : [
                  ...placements,
                  createPlacementAtFreeSlot(asset, current.assets.length, placements, assets.length),
                ]
            return {
              ...current,
              assets,
              placements: reindexPlacementStack(nextPlacements),
            }
          })(),
    )
  }, [])

  const removeAsset = useCallback((mediaId: string | number) => {
    const key = String(mediaId)
    setDocument((current) => ({
      ...current,
      assets: current.assets.filter((asset) => asset.mediaId !== key),
      placements: reindexPlacementStack(
        current.placements.filter((placement) => placement.assetId !== key),
      ),
    }))
  }, [])

  const moveAsset = useCallback((mediaId: string, delta: number) => {
    setDocument((current) => {
      const index = current.assets.findIndex((asset) => asset.mediaId === mediaId)
      const target = Math.max(0, Math.min(current.assets.length - 1, index + delta))
      if (index < 0 || target === index) return current
      const assets = [...current.assets]
      const [asset] = assets.splice(index, 1)
      assets.splice(target, 0, asset)
      return { ...current, assets }
    })
  }, [])

  const clear = useCallback(() => setDocument(EMPTY_COLLECTION), [])
  const setPlacements = useCallback(
    (placements: MoodboardPlacement[]) =>
      setDocument((current) => ({
        ...current,
        placements: reindexPlacementStack(
          placements.map((placement) => ({ ...placement, rotation: 0 })),
        ),
      })),
    [],
  )
  const setBackground = useCallback(
    (background: CollectionBackground) =>
      setDocument((current) => ({ ...current, background })),
    [],
  )
  const hasAsset = useCallback(
    (mediaId: string | number) => document.assets.some((asset) => asset.mediaId === String(mediaId)),
    [document.assets],
  )

  const value = useMemo<CollectionContextValue>(
    () => ({
      addAsset,
      clear,
      document,
      hasAsset,
      hydrated,
      moveAsset,
      removeAsset,
      setBackground,
      setPlacements,
    }),
    [addAsset, clear, document, hasAsset, hydrated, moveAsset, removeAsset, setBackground, setPlacements],
  )

  return <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>
}

export function useCollection() {
  const value = useContext(CollectionContext)
  if (!value) throw new Error('useCollection must be used inside CollectionProvider')
  return value
}
