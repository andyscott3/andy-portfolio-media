import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/** Persist the compact, site-wide animation timing controls. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`motion_ui_duration\` numeric DEFAULT 280;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`motion_hover_duration\` numeric DEFAULT 1000;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`motion_dissolve_duration\` numeric DEFAULT 1000;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`motion_ambient_dissolve_duration\` numeric DEFAULT 6000;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`motion_layout_duration\` numeric DEFAULT 3000;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`motion_ui_duration\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`motion_hover_duration\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`motion_dissolve_duration\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`motion_ambient_dissolve_duration\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`motion_layout_duration\`;`)
}

