import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Phase 2: saved visual layouts for the homepage, Projects index, and each
 * category page. Additive only — existing projects, categories and values are
 * untouched. Layouts are seeded from legacy numeric ordering by a separate
 * script; pages fall back to the previous behavior until a layout exists.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`
    CREATE TABLE \`homepage_layout\` (
      \`id\` integer PRIMARY KEY NOT NULL,
      \`updated_at\` text,
      \`created_at\` text
    );
  `)
  await db.run(sql`
    CREATE TABLE \`homepage_layout_placements\` (
      \`_order\` integer NOT NULL,
      \`_parent_id\` integer NOT NULL,
      \`id\` text PRIMARY KEY NOT NULL,
      \`project_id\` integer NOT NULL,
      \`pair_slot\` text,
      \`scale\` numeric DEFAULT 1,
      FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON UPDATE no action ON DELETE cascade,
      FOREIGN KEY (\`_parent_id\`) REFERENCES \`homepage_layout\`(\`id\`) ON UPDATE no action ON DELETE cascade
    );
  `)
  await db.run(sql`CREATE INDEX \`homepage_layout_placements_order_idx\` ON \`homepage_layout_placements\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`homepage_layout_placements_parent_id_idx\` ON \`homepage_layout_placements\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`homepage_layout_placements_project_idx\` ON \`homepage_layout_placements\` (\`project_id\`);`)

  await db.run(sql`
    CREATE TABLE \`projects_index_layout\` (
      \`id\` integer PRIMARY KEY NOT NULL,
      \`updated_at\` text,
      \`created_at\` text
    );
  `)
  await db.run(sql`
    CREATE TABLE \`projects_index_layout_placements\` (
      \`_order\` integer NOT NULL,
      \`_parent_id\` integer NOT NULL,
      \`id\` text PRIMARY KEY NOT NULL,
      \`project_id\` integer NOT NULL,
      \`pair_slot\` text,
      \`scale\` numeric DEFAULT 1,
      FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON UPDATE no action ON DELETE cascade,
      FOREIGN KEY (\`_parent_id\`) REFERENCES \`projects_index_layout\`(\`id\`) ON UPDATE no action ON DELETE cascade
    );
  `)
  await db.run(sql`CREATE INDEX \`projects_index_layout_placements_order_idx\` ON \`projects_index_layout_placements\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`projects_index_layout_placements_parent_id_idx\` ON \`projects_index_layout_placements\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`projects_index_layout_placements_project_idx\` ON \`projects_index_layout_placements\` (\`project_id\`);`)

  await db.run(sql`
    CREATE TABLE \`categories_layout\` (
      \`_order\` integer NOT NULL,
      \`_parent_id\` integer NOT NULL,
      \`id\` text PRIMARY KEY NOT NULL,
      \`project_id\` integer NOT NULL,
      \`pair_slot\` text,
      \`scale\` numeric DEFAULT 1,
      FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON UPDATE no action ON DELETE cascade,
      FOREIGN KEY (\`_parent_id\`) REFERENCES \`categories\`(\`id\`) ON UPDATE no action ON DELETE cascade
    );
  `)
  await db.run(sql`CREATE INDEX \`categories_layout_order_idx\` ON \`categories_layout\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`categories_layout_parent_id_idx\` ON \`categories_layout\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`categories_layout_project_idx\` ON \`categories_layout\` (\`project_id\`);`)

  // These media relationships are optional. Deleting a media record must not
  // make the category row undeletable or leave a dangling reference behind.
  await db.run(sql`ALTER TABLE \`categories\` ADD \`background_image_id\` integer REFERENCES media(id) ON DELETE SET NULL;`)
  await db.run(sql`ALTER TABLE \`categories\` ADD \`background_blur\` numeric DEFAULT 0;`)
  await db.run(sql`ALTER TABLE \`categories\` ADD \`seo_title\` text;`)
  await db.run(sql`ALTER TABLE \`categories\` ADD \`seo_description\` text;`)
  await db.run(sql`ALTER TABLE \`categories\` ADD \`seo_social_image_id\` integer REFERENCES media(id) ON DELETE SET NULL;`)
  await db.run(sql`CREATE INDEX \`categories_background_image_idx\` ON \`categories\` (\`background_image_id\`);`)
  await db.run(sql`CREATE INDEX \`categories_seo_seo_social_image_idx\` ON \`categories\` (\`seo_social_image_id\`);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // SQLite will not drop an indexed column until its dependent indexes have
  // been removed explicitly.
  await db.run(sql`DROP INDEX IF EXISTS \`categories_background_image_idx\`;`)
  await db.run(sql`DROP INDEX IF EXISTS \`categories_seo_seo_social_image_idx\`;`)
  await db.run(sql`DROP TABLE \`categories_layout\`;`)
  await db.run(sql`DROP TABLE \`homepage_layout_placements\`;`)
  await db.run(sql`DROP TABLE \`homepage_layout\`;`)
  await db.run(sql`DROP TABLE \`projects_index_layout_placements\`;`)
  await db.run(sql`DROP TABLE \`projects_index_layout\`;`)
  await db.run(sql`ALTER TABLE \`categories\` DROP COLUMN \`background_image_id\`;`)
  await db.run(sql`ALTER TABLE \`categories\` DROP COLUMN \`background_blur\`;`)
  await db.run(sql`ALTER TABLE \`categories\` DROP COLUMN \`seo_title\`;`)
  await db.run(sql`ALTER TABLE \`categories\` DROP COLUMN \`seo_description\`;`)
  await db.run(sql`ALTER TABLE \`categories\` DROP COLUMN \`seo_social_image_id\`;`)
}
