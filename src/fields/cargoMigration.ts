import type { GroupField } from 'payload'

/** Hidden source identity retained for Cargo import reconciliation. */
export const cargoMigrationField: GroupField = {
  name: 'migrationMetadata',
  type: 'group',
  label: 'Migration metadata',
  admin: { hidden: true },
  fields: [
    { name: 'source', type: 'text' },
    { name: 'version', type: 'text' },
    { name: 'snapshot', type: 'text' },
    { name: 'entityKey', type: 'text', unique: true, index: true },
    { name: 'inputDigest', type: 'text' },
    { name: 'legacyUrl', type: 'text' },
    { name: 'legacyPath', type: 'text' },
    { name: 'sha256', type: 'text' },
    { name: 'provenance', type: 'json' },
  ],
}
