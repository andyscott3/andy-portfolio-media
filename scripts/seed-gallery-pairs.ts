/**
 * One-off local seed: bring the dev database's galleries into the default
 * 2-up sequence (alternating left/right, legacy 'full' images stay one-up).
 * Mirrors src/migrations/20260822_020201_add_gallery_pair_slot_and_scale.ts.
 *
 * Run with the dev server STOPPED (D1 lock):
 *   npx tsx scripts/seed-gallery-pairs.ts
 */
import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../src/payload.config.js'

async function main() {
  const payload = await getPayload({ config })

  const projects = await payload.find({ collection: 'projects', limit: 100, depth: 0 })

  for (const project of projects.docs) {
    const gallery = project.gallery ?? []
    if (gallery.length === 0) continue

    let changed = false
    const updated = gallery.map((item, index) => {
      if (item.pairSlot) return item
      const layoutSize = item.presentation?.layoutSize
      if (layoutSize === 'full') return item
      changed = true
      return {
        ...item,
        pairSlot: index % 2 === 0 ? ('left' as const) : ('right' as const),
        scale: item.scale ?? 1,
      }
    })

    if (!changed) {
      console.log(`project ${project.slug}: already seeded`)
      continue
    }

    await payload.update({
      collection: 'projects',
      id: project.id,
      data: { gallery: updated },
    })
    console.log(
      `project ${project.slug}: paired ${updated.filter((item) => item.pairSlot).length}/${updated.length} placements`,
    )
  }

  console.log('seed complete')
}

void main()
