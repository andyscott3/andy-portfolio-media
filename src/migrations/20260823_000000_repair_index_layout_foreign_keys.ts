import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Repair the project relationship on the layout placement tables.
 *
 * The first version of the index-layout migration declared project_id as
 * NOT NULL while using ON DELETE SET NULL. SQLite stores that contradiction
 * in the table definition, so changing the source migration alone would not
 * repair databases where it has already run. Rebuild each child table in the
 * active migration transaction, preserving rows and indexes.
 */

type DeleteAction = 'cascade' | 'set null'

type PlacementTableOptions = {
  orderIndexName: string
  onDelete: DeleteAction
  parentTable: string
  table: string
  nullableProject: boolean
  parentIndexName: string
  projectIndexName: string
}

function identifier(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"'
}

async function rebuildPlacementTable(
  db: MigrateUpArgs['db'],
  {
    onDelete,
    orderIndexName,
    parentIndexName,
    parentTable,
    projectIndexName,
    table,
    nullableProject,
  }: PlacementTableOptions,
): Promise<void> {
  const legacyTable = table + '__repair_legacy'
  const tableId = identifier(table)
  const legacyTableId = identifier(legacyTable)
  const parentTableId = identifier(parentTable)
  const projectColumn = identifier('project_id') + ' integer' + (nullableProject ? '' : ' NOT NULL')

  await db.run(sql.raw('ALTER TABLE ' + tableId + ' RENAME TO ' + legacyTableId))
  await db.run(
    sql.raw(
      [
        'CREATE TABLE ' + tableId + ' (',
        '  "_order" integer NOT NULL,',
        '  "_parent_id" integer NOT NULL,',
        '  "id" text PRIMARY KEY NOT NULL,',
        '  ' + projectColumn + ',',
        '  "pair_slot" text,',
        '  "scale" numeric DEFAULT 1,',
        '  FOREIGN KEY ("project_id") REFERENCES "projects"("id")',
        '    ON UPDATE no action ON DELETE ' + onDelete + ',',
        '  FOREIGN KEY ("_parent_id") REFERENCES ' + parentTableId + '("id")',
        '    ON UPDATE no action ON DELETE cascade',
        ')',
      ].join('\n'),
    ),
  )
  await db.run(
    sql.raw(
      'INSERT INTO ' + tableId +
        ' ("_order", "_parent_id", "id", "project_id", "pair_slot", "scale")' +
        ' SELECT "_order", "_parent_id", "id", "project_id", "pair_slot", "scale"' +
        ' FROM ' + legacyTableId,
    ),
  )
  await db.run(sql.raw('DROP TABLE ' + legacyTableId))
  await db.run(
    sql.raw(
      'CREATE INDEX ' + identifier(orderIndexName) + ' ON ' + tableId + ' ("_order")',
    ),
  )
  await db.run(
    sql.raw(
      'CREATE INDEX ' + identifier(parentIndexName) + ' ON ' + tableId + ' ("_parent_id")',
    ),
  )
  await db.run(
    sql.raw(
      'CREATE INDEX ' + identifier(projectIndexName) + ' ON ' + tableId + ' ("project_id")',
    ),
  )
}

const placementTables: readonly PlacementTableOptions[] = [
  {
    table: 'homepage_layout_placements',
    parentTable: 'homepage_layout',
    orderIndexName: 'homepage_layout_placements_order_idx',
    parentIndexName: 'homepage_layout_placements_parent_id_idx',
    projectIndexName: 'homepage_layout_placements_project_idx',
    onDelete: 'cascade',
    nullableProject: false,
  },
  {
    table: 'projects_index_layout_placements',
    parentTable: 'projects_index_layout',
    orderIndexName: 'projects_index_layout_placements_order_idx',
    parentIndexName: 'projects_index_layout_placements_parent_id_idx',
    projectIndexName: 'projects_index_layout_placements_project_idx',
    onDelete: 'cascade',
    nullableProject: false,
  },
  {
    table: 'categories_layout',
    parentTable: 'categories',
    orderIndexName: 'categories_layout_order_idx',
    parentIndexName: 'categories_layout_parent_id_idx',
    projectIndexName: 'categories_layout_project_idx',
    onDelete: 'cascade',
    nullableProject: false,
  },
]

export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const table of placementTables) {
    await rebuildPlacementTable(db, table)
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Restore the exact pre-repair shape for a historical rollback. The
  // nullable column is required for SQLite to honor ON DELETE SET NULL.
  for (const table of placementTables) {
    await rebuildPlacementTable(db, {
      ...table,
      onDelete: 'set null',
      nullableProject: true,
    })
  }
}
