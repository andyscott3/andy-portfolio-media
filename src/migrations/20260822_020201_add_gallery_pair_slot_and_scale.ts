import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Visual sequence editor (Phase 1): per-placement pairing and scale.
 *
 * Additive only. Existing rows keep their order, images, overrides, and
 * legacy presentation values. Galleries are then seeded into the default
 * 2-up presentation they already showed under Drift: consecutive images
 * alternate left/right zones, except legacy "full"-width images which stay
 * one-up. Guarded by `pair_slot IS NULL` so re-running never reshuffles
 * sequences an editor has already arranged.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`projects_gallery\` ADD \`pair_slot\` text;`)
  await db.run(sql`ALTER TABLE \`projects_gallery\` ADD \`scale\` numeric DEFAULT 1;`)
  await db.run(sql`
    WITH numbered AS (
      SELECT id,
             ROW_NUMBER() OVER (PARTITION BY _parent_id ORDER BY _order) AS rn,
             presentation_layout_size
      FROM projects_gallery
    )
    UPDATE projects_gallery
    SET pair_slot = CASE WHEN numbered.rn % 2 = 1 THEN 'left' ELSE 'right' END,
        scale = 1
    FROM numbered
    WHERE projects_gallery.id = numbered.id
      AND projects_gallery.pair_slot IS NULL
      AND numbered.presentation_layout_size IS NOT 'full'
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`projects_gallery\` DROP COLUMN \`pair_slot\`;`)
  await db.run(sql`ALTER TABLE \`projects_gallery\` DROP COLUMN \`scale\`;`)
}
