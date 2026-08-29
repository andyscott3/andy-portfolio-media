export type IndexFocal = { x: number; y: number }

/** Resolve a Media doc's focal point with safe defaults. */
export function mediaFocal(
  media: { focalPoint?: { x?: number | null; y?: number | null } | null } | null | undefined,
): IndexFocal {
  return {
    x: media?.focalPoint?.x ?? 0.5,
    y: media?.focalPoint?.y ?? 0.5,
  }
}

