import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`projects\` ADD \`homepage_presentation_drift_width\` numeric;`)
  await db.run(sql`ALTER TABLE \`projects\` ADD \`homepage_presentation_drift_offset\` numeric;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`contact_heading\` text DEFAULT 'Commercial and Editorial Photographer & Director';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`contact_clients\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`contact_award\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`contact_biography\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`contact_portrait_id\` integer REFERENCES media(id);`)
  await db.run(sql`CREATE INDEX \`site_settings_contact_contact_portrait_idx\` ON \`site_settings\` (\`contact_portrait_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_site_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`site_name\` text DEFAULT 'Andy J. Scott' NOT NULL,
  	\`logo_id\` integer,
  	\`contact_email\` text,
  	\`contact_phone\` text,
  	\`contact_location\` text,
  	\`contact_availability\` text,
  	\`seo_title\` text,
  	\`seo_description\` text,
  	\`seo_social_image_id\` integer,
  	\`homepage_intro\` text,
  	\`homepage_default_layout_mode\` text DEFAULT 'drift',
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_social_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_site_settings\`("id", "site_name", "logo_id", "contact_email", "contact_phone", "contact_location", "contact_availability", "seo_title", "seo_description", "seo_social_image_id", "homepage_intro", "homepage_default_layout_mode", "updated_at", "created_at") SELECT "id", "site_name", "logo_id", "contact_email", "contact_phone", "contact_location", "contact_availability", "seo_title", "seo_description", "seo_social_image_id", "homepage_intro", "homepage_default_layout_mode", "updated_at", "created_at" FROM \`site_settings\`;`)
  await db.run(sql`DROP TABLE \`site_settings\`;`)
  await db.run(sql`ALTER TABLE \`__new_site_settings\` RENAME TO \`site_settings\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`site_settings_logo_idx\` ON \`site_settings\` (\`logo_id\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_seo_seo_social_image_idx\` ON \`site_settings\` (\`seo_social_image_id\`);`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`homepage_presentation_drift_width\`;`)
  await db.run(sql`ALTER TABLE \`projects\` DROP COLUMN \`homepage_presentation_drift_offset\`;`)
}
