import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  assertLocalApplyAllowed,
  buildCargoImportPlan,
  parseCargoImportArgs,
} from '../../scripts/cargo-import/index'

const ARCHIVE_ROOT = process.cwd()
const ENTITY_KEY = /^cargo:(media|category|project|page):.+$/
const SHA256 = /^[a-f0-9]{64}$/

describe('Cargo importer planning', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('parses dry-run and local-apply arguments', () => {
    expect(parseCargoImportArgs(['--source', 'archive', '--output', 'reports'])).toEqual({
      sourceDir: 'archive',
      outputDir: 'reports',
    })
    expect(parseCargoImportArgs(['--apply-local', '--help'])).toEqual({
      applyLocal: true,
      help: true,
    })
    expect(() => parseCargoImportArgs(['--unknown'])).toThrow('Unknown option: --unknown')
  })

  it('refuses local apply unless every local-only guard is satisfied', () => {
    expect(() => assertLocalApplyAllowed(ARCHIVE_ROOT)).toThrow('CLOUDFLARE_LOCAL_ONLY=true')

    vi.stubEnv('CLOUDFLARE_LOCAL_ONLY', 'true')
    expect(() => assertLocalApplyAllowed(ARCHIVE_ROOT)).toThrow('PAYLOAD_DB_PUSH=true')

    vi.stubEnv('PAYLOAD_DB_PUSH', 'true')
    expect(() => assertLocalApplyAllowed(ARCHIVE_ROOT)).toThrow('CLOUDFLARE_LOCAL_PERSIST_PATH')

    vi.stubEnv('CLOUDFLARE_LOCAL_PERSIST_PATH', 'outside-database')
    expect(() => assertLocalApplyAllowed(ARCHIVE_ROOT)).toThrow('must be within')
  })

  it('builds the complete deterministic plan from the local archive', async () => {
    const plan = await buildCargoImportPlan({ rootDir: ARCHIVE_ROOT })

    expect(plan.mode).toBe('dry-run')
    expect(plan.sourceRelativePath).toBe('local-migration/cargo-export')
    expect(plan.counts).toEqual({
      projects: 48,
      categories: 11,
      pages: 2,
      media: 708,
      mediaPlacements: 977,
      videoEmbeds: 9,
      portfolioGalleryPlacements: 67,
    })
    expect(plan.validation).toEqual(
      expect.objectContaining({
        imageManifestRows: 977,
        archiveFilesChecked: 977,
        archiveBytesChecked: expect.any(Number),
        manifestDeclaredBytes: expect.any(Number),
        manifestSha256: expect.stringMatching(SHA256),
      }),
    )
    expect(plan.validation.archiveBytesChecked).toBe(plan.validation.manifestDeclaredBytes)

    const records = [...plan.media, ...plan.categories, ...plan.projects, ...plan.pages]
    expect(records.every((record) => ENTITY_KEY.test(String(record.entityKey)))).toBe(true)
    expect(new Set(records.map((record) => record.entityKey)).size).toBe(records.length)
    expect(plan.projects.every((project) => project.status === 'published')).toBe(true)
    expect(new Set(plan.projects.map((project) => project.slug)).size).toBe(plan.projects.length)
    const homepageProjects = plan.projects.filter((project) => project.showOnHomepage)
    expect(homepageProjects).toHaveLength(39)
    expect(
      homepageProjects.every(
        (project) =>
          project.coverImage &&
          Number.isFinite(project.homepageOrder) &&
          project.homepageImages.length === 4 &&
          project.homepageImages.every((placement: { image: string }) =>
            project.gallery.some((galleryPlacement: { image: string }) =>
              galleryPlacement.image === placement.image,
            ),
          ),
      ),
    ).toBe(true)
    expect(plan.media.every((media) => SHA256.test(String(media.sha256)))).toBe(true)
    expect(plan.media.every((media) => String(media.filename).startsWith(`cargo-${media.sha256}.`))).toBe(true)

    const mediaKeys = new Set(plan.media.map((media) => media.entityKey))
    const projectKeys = new Set(plan.projects.map((project) => project.entityKey))
    const categoryKeys = new Set(plan.categories.map((category) => category.entityKey))
    expect(
      plan.projects.every((project) =>
        project.gallery.every((placement: { image: string }) => mediaKeys.has(placement.image)),
      ),
    ).toBe(true)
    expect(
      plan.categories.every((category) =>
        category.layout.every((placement: { project: string }) => projectKeys.has(placement.project)),
      ),
    ).toBe(true)
    expect(
      plan.projects.every((project) =>
        project.categories.every((category: string) => categoryKeys.has(category)),
      ),
    ).toBe(true)
    expect(plan.media.reduce((total, media) => total + media.provenance.placements.length, 0)).toBe(977)
    expect(plan.provenance.rss).toEqual(
      expect.objectContaining({ handling: 'provenance-only', importedAsPage: false }),
    )
  }, 30_000)
})
