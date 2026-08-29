import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`projects\` ADD \`homepage_presentation_drift_horizontal_offset\` numeric;`)
  await db.run(sql`ALTER TABLE \`projects\` ADD \`gallery_presentation_default_mode\` text DEFAULT 'drift';`)
  await db.run(sql`ALTER TABLE \`projects\` ADD \`gallery_presentation_columns\` numeric DEFAULT 4;`)
  await db.run(sql`ALTER TABLE \`projects\` ADD \`gallery_presentation_order_columns\` numeric DEFAULT 3;`)
  await db.run(sql`ALTER TABLE \`projects\` ADD \`gallery_presentation_gap\` numeric DEFAULT 48;`)
  await db.run(sql`ALTER TABLE \`projects\` ADD \`gallery_presentation_max_width\` numeric DEFAULT 100;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`homepage_presentation_drift_horizontal_offset\`;`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`gallery_presentation_default_mode\`;`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`gallery_presentation_columns\`;`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`gallery_presentation_order_columns\`;`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`gallery_presentation_gap\`;`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`gallery_presentation_max_width\`;`)
}
