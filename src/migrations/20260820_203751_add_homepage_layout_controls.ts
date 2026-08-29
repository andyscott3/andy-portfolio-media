import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`homepage_columns\` numeric DEFAULT 4;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`homepage_order_columns\` numeric DEFAULT 3;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`homepage_order_item_height\` numeric DEFAULT 220;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`homepage_max_width\` numeric DEFAULT 100;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`homepage_columns\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`homepage_order_columns\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`homepage_order_item_height\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`homepage_max_width\`;`)
}
