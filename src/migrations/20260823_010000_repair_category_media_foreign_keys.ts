import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

type DeleteAction = 'no action' | 'set null'

type ChildTable = {
  table: string
  columns: string
  foreignKeys: string
  indexes: readonly { name: string; column: string }[]
}

const categoryChildren: readonly ChildTable[] = [
  {
    table: 'projects_rels',
    columns: [
      '"id" integer PRIMARY KEY NOT NULL',
      '"order" integer',
      '"parent_id" integer NOT NULL',
      '"path" text NOT NULL',
      '"categories_id" integer',
      '"projects_id" integer',
    ].join(',\n  '),
    foreignKeys: [
      'FOREIGN KEY ("parent_id") REFERENCES "projects"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("categories_id") REFERENCES "categories"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("projects_id") REFERENCES "projects"("id") ON UPDATE no action ON DELETE cascade',
    ].join(',\n  '),
    indexes: [
      { name: 'projects_rels_order_idx', column: '"order"' },
      { name: 'projects_rels_parent_idx', column: '"parent_id"' },
      { name: 'projects_rels_path_idx', column: '"path"' },
      { name: 'projects_rels_categories_id_idx', column: '"categories_id"' },
      { name: 'projects_rels_projects_id_idx', column: '"projects_id"' },
    ],
  },
  {
    table: 'payload_locked_documents_rels',
    columns: [
      '"id" integer PRIMARY KEY NOT NULL',
      '"order" integer',
      '"parent_id" integer NOT NULL',
      '"path" text NOT NULL',
      '"users_id" integer',
      '"media_id" integer',
      '"categories_id" integer',
      '"projects_id" integer',
      '"pages_id" integer',
    ].join(',\n  '),
    foreignKeys: [
      'FOREIGN KEY ("parent_id") REFERENCES "payload_locked_documents"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("users_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("media_id") REFERENCES "media"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("categories_id") REFERENCES "categories"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("projects_id") REFERENCES "projects"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("pages_id") REFERENCES "pages"("id") ON UPDATE no action ON DELETE cascade',
    ].join(',\n  '),
    indexes: [
      { name: 'payload_locked_documents_rels_order_idx', column: '"order"' },
      { name: 'payload_locked_documents_rels_parent_idx', column: '"parent_id"' },
      { name: 'payload_locked_documents_rels_path_idx', column: '"path"' },
      { name: 'payload_locked_documents_rels_users_id_idx', column: '"users_id"' },
      { name: 'payload_locked_documents_rels_media_id_idx', column: '"media_id"' },
      { name: 'payload_locked_documents_rels_categories_id_idx', column: '"categories_id"' },
      { name: 'payload_locked_documents_rels_projects_id_idx', column: '"projects_id"' },
      { name: 'payload_locked_documents_rels_pages_id_idx', column: '"pages_id"' },
    ],
  },
  {
    table: 'categories_layout',
    columns: [
      '"_order" integer NOT NULL',
      '"_parent_id" integer NOT NULL',
      '"id" text PRIMARY KEY NOT NULL',
      '"project_id" integer NOT NULL',
      '"pair_slot" text',
      '"scale" numeric DEFAULT 1',
    ].join(',\n  '),
    foreignKeys: [
      'FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE no action ON DELETE cascade',
      'FOREIGN KEY ("_parent_id") REFERENCES "categories"("id") ON UPDATE no action ON DELETE cascade',
    ].join(',\n  '),
    indexes: [
      { name: 'categories_layout_order_idx', column: '"_order"' },
      { name: 'categories_layout_parent_id_idx', column: '"_parent_id"' },
      { name: 'categories_layout_project_idx', column: '"project_id"' },
    ],
  },
]

/**
 * SQLite cannot change a foreign-key action with ALTER TABLE. Rebuild the
 * categories table so the two optional media relationships use SET NULL,
 * preserving every category value and every Payload-managed index.
 *
 * D1 may execute a Payload migration inside a transaction, where
 * PRAGMA foreign_keys=OFF is a no-op. In that case SQLite retargets child
 * foreign keys when the parent is renamed. Rebuilding the three known child
 * tables in the same migration keeps those references pointed at the new
 * categories table; outside a transaction the same path remains harmless.
 */
async function rebuildCategoriesTable(db: MigrateUpArgs['db'], onDelete: DeleteAction): Promise<void> {
  const legacyTable = 'categories__repair_legacy'
  const action = onDelete.toUpperCase()

  // Keep child-table foreign keys pointed at categories where SQLite allows
  // PRAGMA changes. The child rebuild below is also required when this runs
  // inside an active transaction, where foreign_keys cannot be toggled.
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`PRAGMA legacy_alter_table=ON;`)
  await db.run(sql.raw('ALTER TABLE "categories" RENAME TO "' + legacyTable + '"'))
  await db.run(
    sql.raw(
      [
        'CREATE TABLE "categories" (',
        '  "id" integer PRIMARY KEY NOT NULL,',
        '  "name" text NOT NULL,',
        '  "slug" text NOT NULL,',
        '  "description" text,',
        '  "updated_at" text DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\')) NOT NULL,',
        '  "created_at" text DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\')) NOT NULL,',
        '  "background_image_id" integer,',
        '  "background_blur" numeric DEFAULT 0,',
        '  "seo_title" text,',
        '  "seo_description" text,',
        '  "seo_social_image_id" integer,',
        '  FOREIGN KEY ("background_image_id") REFERENCES "media"("id") ON UPDATE no action ON DELETE ' + action + ',',
        '  FOREIGN KEY ("seo_social_image_id") REFERENCES "media"("id") ON UPDATE no action ON DELETE ' + action,
        ')',
      ].join('\n'),
    ),
  )
  await db.run(
    sql.raw(
      'INSERT INTO "categories" ("id", "name", "slug", "description", "updated_at", "created_at", "background_image_id", "background_blur", "seo_title", "seo_description", "seo_social_image_id")' +
        ' SELECT "id", "name", "slug", "description", "updated_at", "created_at", "background_image_id", "background_blur", "seo_title", "seo_description", "seo_social_image_id"' +
        ' FROM "' + legacyTable + '"',
    ),
  )
  for (const child of categoryChildren) {
    const childLegacyTable = child.table + '__repair_legacy'
    const childColumns = child.columns
      .split(',\n  ')
      .map((column) => column.slice(0, column.indexOf('"', 1) + 1))
      .join(', ')

    await db.run(
      sql.raw('ALTER TABLE "' + child.table + '" RENAME TO "' + childLegacyTable + '"'),
    )
    await db.run(
      sql.raw(
        'CREATE TABLE "' + child.table + '" (\n  ' + child.columns + ',\n  ' + child.foreignKeys + '\n)',
      ),
    )
    await db.run(
      sql.raw(
        'INSERT INTO "' + child.table + '" (' + childColumns + ')' +
          ' SELECT ' + childColumns + ' FROM "' + childLegacyTable + '"',
      ),
    )
    await db.run(sql.raw('DROP TABLE "' + childLegacyTable + '"'))

    for (const index of child.indexes) {
      await db.run(
        sql.raw(
          'CREATE INDEX "' + index.name + '" ON "' + child.table + '" (' + index.column + ')',
        ),
      )
    }
  }

  await db.run(sql.raw('DROP TABLE "' + legacyTable + '"'))
  await db.run(sql`PRAGMA legacy_alter_table=OFF;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)

  await db.run(sql`CREATE UNIQUE INDEX "categories_slug_idx" ON "categories" ("slug");`)
  await db.run(sql`CREATE INDEX "categories_updated_at_idx" ON "categories" ("updated_at");`)
  await db.run(sql`CREATE INDEX "categories_created_at_idx" ON "categories" ("created_at");`)
  await db.run(sql`CREATE INDEX "categories_background_image_idx" ON "categories" ("background_image_id");`)
  await db.run(sql`CREATE INDEX "categories_seo_seo_social_image_idx" ON "categories" ("seo_social_image_id");`)
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await rebuildCategoriesTable(db, 'set null')
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Restore the historical no-action relationship when this migration is
  // rolled back; source migration rollback then removes these columns.
  await rebuildCategoriesTable(db, 'no action')
}
