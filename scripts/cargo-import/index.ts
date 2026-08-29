import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

type JsonObject = Record<string, any>

export type CargoImportOptions = {
  rootDir?: string
  sourceDir?: string
  outputDir?: string
  applyLocal?: boolean
}

export type CargoImportPlan = {
  mode: 'dry-run' | 'apply-local'
  rootDir: string
  sourceDir: string
  sourceRelativePath: string
  source: JsonObject
  validation: JsonObject
  counts: JsonObject
  media: JsonObject[]
  categories: JsonObject[]
  projects: JsonObject[]
  pages: JsonObject[]
  videoEmbeds: JsonObject[]
  provenance: JsonObject
}

const SHA256 = /^[a-f0-9]{64}$/i

const mimeTypes: Record<string, string> = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
}

function readJson<T = JsonObject>(filename: string): Promise<T> {
  return readFile(filename, 'utf8').then((value) => JSON.parse(value) as T)
}

function normalizeUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.startsWith('//') ? `https:${value}` : value
}

function extensionFor(row: JsonObject): string {
  const fromType = String(row.fileType ?? '').replace(/^\./, '').trim().toLowerCase()
  const fromFile = path.posix.extname(String(row.file ?? '')).replace(/^\./, '').toLowerCase()
  const extension = fromType || fromFile || 'bin'
  return extension.replace(/[^a-z0-9]/g, '') || 'bin'
}

function entityKey(kind: string, value: string): string {
  return `cargo:${kind}:${value}`
}

function migrationMetadata(
  key: string,
  values: { legacyUrl?: string; legacyPath?: string; sha256?: string; [key: string]: unknown } = {},
): JsonObject {
  const { legacyUrl = '', legacyPath = '', sha256 = '', provenance: suppliedProvenance, ...provenance } = values
  const inputDigest = sha256 || createHash('sha256')
    .update(JSON.stringify({ legacyUrl, legacyPath, provenance }))
    .digest('hex')
  return {
    source: 'cargo',
    version: '1',
    snapshot: '2026-08-19T17:58:05.112Z',
    entityKey: key,
    inputDigest,
    legacyUrl,
    legacyPath,
    sha256,
    provenance: {
      ...provenance,
      ...(suppliedProvenance && typeof suppliedProvenance === 'object' ? suppliedProvenance : {}),
    },
  }
}

function relativeArchivePath(sourceDir: string, absolute: string): string {
  return path.relative(sourceDir, absolute).split(path.sep).join('/')
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

async function sha256File(filename: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filename)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

function parseCsv(text: string): JsonObject[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        cell += character
      }
    } else if (character === '"' && cell === '') {
      quoted = true
    } else if (character === ',') {
      row.push(cell)
      cell = ''
    } else if (character === '\n') {
      row.push(cell.replace(/\r$/, ''))
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += character
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.replace(/\r$/, ''))
    rows.push(row)
  }
  const headers = rows.shift() ?? []
  return rows.filter((values) => values.some(Boolean)).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])),
  )
}

function lexicalText(value: unknown): JsonObject {
  const text = typeof value === 'string' ? value : ''
  const children = text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => ({
      type: 'paragraph',
      version: 1,
      children: [{ type: 'text', version: 1, text: line }],
    }))
  return {
    root: {
      type: 'root',
      version: 1,
      children,
      direction: 'ltr',
      format: '',
      indent: 0,
      textFormat: 0,
      textStyle: '',
    },
  }
}

function sourceText(content: JsonObject | undefined): string {
  return typeof content?.text === 'string' ? content.text : ''
}

async function loadArchive(sourceDir: string) {
  const pagesDocument = await readJson<JsonObject>(path.join(sourceDir, 'manifests', 'pages.json'))
  const pages = Array.isArray(pagesDocument.pages) ? pagesDocument.pages : pagesDocument
  if (!Array.isArray(pages)) throw new Error('Cargo pages manifest must contain a pages array')
  const images = await readJson<JsonObject[]>(path.join(sourceDir, 'manifests', 'images.json'))
  if (!Array.isArray(images)) throw new Error('Cargo images manifest must be an array')
  const videoCsv = await readFile(path.join(sourceDir, 'manifests', 'videos.csv'), 'utf8')
  const videos = parseCsv(videoCsv)
  const projectDirectories = (await readdir(path.join(sourceDir, 'projects'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
  const projects = await Promise.all(
    projectDirectories.map(async (directory) => ({
      folder: directory,
      data: await readJson<JsonObject>(path.join(sourceDir, 'projects', directory, 'project.json')),
      content: await readJson<JsonObject>(path.join(sourceDir, 'projects', directory, 'content.json')),
    })),
  )
  const pageByUrl = new Map<string, JsonObject>()
  for (const page of pages) {
    if (typeof page?.url === 'string') pageByUrl.set(page.url, page)
  }
  return { pages, images, videos, projects, pageByUrl, pagesDocument }
}

async function validateArchive(sourceDir: string, archive: Awaited<ReturnType<typeof loadArchive>>) {
  const rowsByFile = new Map<string, JsonObject[]>()
  let expectedBytes = 0
  for (const row of archive.images) {
    if (!SHA256.test(String(row.sha256 ?? ''))) throw new Error(`Invalid SHA-256 in images manifest for ${row.file}`)
    const page = archive.pageByUrl.get(String(row.pageUrl))
    if (!page?.folder) throw new Error(`No page folder for image placement ${row.pageUrl}`)
    const relativeFile = String(row.file ?? '')
    const absoluteFile = path.resolve(
      sourceDir,
      relativeFile.startsWith('shared-media/') ? relativeFile : String(page.folder),
      relativeFile.startsWith('shared-media/') ? '' : relativeFile,
    )
    if (!isInside(sourceDir, absoluteFile)) throw new Error(`Image path escapes Cargo archive: ${row.file}`)
    const list = rowsByFile.get(absoluteFile) ?? []
    list.push(row)
    rowsByFile.set(absoluteFile, list)
    expectedBytes += Number(row.fileSizeBytes ?? 0)
  }

  const files = [...rowsByFile.keys()].sort((a, b) => a.localeCompare(b))
  let bytesChecked = 0
  for (const filename of files) {
    const fileStat = await stat(filename).catch((): undefined => undefined)
    if (!fileStat?.isFile()) throw new Error(`Missing archived image: ${relativeArchivePath(sourceDir, filename)}`)
    const actualHash = await sha256File(filename)
    bytesChecked += fileStat.size
    for (const row of rowsByFile.get(filename) ?? []) {
      if (actualHash !== String(row.sha256).toLowerCase()) {
        throw new Error(`SHA-256 mismatch for ${relativeArchivePath(sourceDir, filename)}: expected ${row.sha256}, got ${actualHash}`)
      }
      if (row.fileSizeBytes != null && Number(row.fileSizeBytes) !== fileStat.size) {
        throw new Error(`Size mismatch for ${relativeArchivePath(sourceDir, filename)}: expected ${row.fileSizeBytes}, got ${fileStat.size}`)
      }
    }
  }
  return {
    imageManifestRows: archive.images.length,
    archiveFilesChecked: files.length,
    archiveBytesChecked: bytesChecked,
    manifestDeclaredBytes: expectedBytes,
    manifestSha256: createHash('sha256').update(await readFile(path.join(sourceDir, 'manifests', 'images.json'))).digest('hex'),
  }
}

function imageArchivePath(sourceDir: string, page: JsonObject, file: string): string {
  return path.resolve(
    sourceDir,
    file.startsWith('shared-media/') ? file : String(page.folder),
    file.startsWith('shared-media/') ? '' : file,
  )
}

function videoRecord(row: JsonObject): JsonObject {
  const position = String(row.position ?? '')
  const checkbox = (value: unknown): boolean => String(value ?? '').toLowerCase() === 'true'
  return {
    provider: row.provider ?? '',
    embedUrl: row.embed_url ?? '',
    videoId: row.video_id ?? '',
    title: row.title ?? '',
    posterImage: row.poster_image ?? '',
    autoplay: checkbox(row.autoplay),
    loop: checkbox(row.loop),
    mute: checkbox(row.mute),
    aspectRatio: row.aspect_ratio ?? '',
    captionOrCredit: row.caption_or_credit ?? '',
    position: position === '' ? null : Number(position),
    sourcePageUrl: row.page_url ?? '',
  }
}

function categoryProjectLinks(content: JsonObject, projectByOldPath: Map<string, JsonObject>): JsonObject[] {
  const seen = new Set<string>()
  const links: JsonObject[] = []
  for (const link of Array.isArray(content.links) ? content.links : []) {
    const href = typeof link?.href === 'string' ? link.href : ''
    if (!href || href.startsWith('/') || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('http')) continue
    const oldPath = href.startsWith('/') ? href : `/${href}`
    const project = projectByOldPath.get(oldPath)
    if (!project || seen.has(project.slug)) continue
    seen.add(project.slug)
    links.push({ project: entityKey('project', project.slug), sourceHref: href })
  }
  return links
}

export async function buildCargoImportPlan(options: CargoImportOptions = {}): Promise<CargoImportPlan> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd())
  const sourceDir = path.resolve(options.sourceDir ?? path.join(rootDir, 'local-migration', 'cargo-export'))
  const archive = await loadArchive(sourceDir)
  const validation = await validateArchive(sourceDir, archive)
  const source = await readJson<JsonObject>(path.join(sourceDir, 'site.json'))

  const projectByOldPath = new Map<string, JsonObject>()
  for (const project of archive.projects) projectByOldPath.set(project.data.oldPath, project.data)
  const rowByPageAndFile = new Map<string, JsonObject>()
  for (const row of archive.images) rowByPageAndFile.set(`${row.pageUrl}\u0000${row.file}`, row)

  const mediaBySha = new Map<string, JsonObject>()
  for (const row of [...archive.images].sort((a, b) => {
    const hash = String(a.sha256).localeCompare(String(b.sha256))
    return hash || String(a.file).localeCompare(String(b.file))
  })) {
    const sha = String(row.sha256).toLowerCase()
    const page = archive.pageByUrl.get(String(row.pageUrl)) as JsonObject
    const archiveFile = relativeArchivePath(sourceDir, imageArchivePath(sourceDir, page, String(row.file)))
    const existing = mediaBySha.get(sha)
    if (existing) {
      existing.provenance.sourceImageUrls = [...new Set([...existing.provenance.sourceImageUrls, normalizeUrl(row.sourceImageUrl)])].filter(Boolean).sort()
      existing.provenance.placements.push({
        pageUrl: row.pageUrl,
        file: row.file,
        order: row.order ?? null,
        role: row.role ?? '',
      })
      existing.provenance.originalFilenames = [...new Set([
        ...existing.provenance.originalFilenames,
        row.originalFilename ?? '',
      ])].filter(Boolean).sort()
      if (!existing.alt && row.altText) {
        existing.alt = row.altText
        existing.provenance.altReviewRequired = false
      }
      if (!existing.caption && row.caption) existing.caption = row.caption
      continue
    }
    const extension = extensionFor(row)
    mediaBySha.set(sha, {
      entityKey: entityKey('media', sha),
      sha256: sha,
      filename: `cargo-${sha}.${extension}`,
      extension,
      mimeType: mimeTypes[extension] ?? 'application/octet-stream',
      size: Number(row.fileSizeBytes ?? 0),
      width: row.width ?? null,
      height: row.height ?? null,
      alt: row.altText ?? '',
      caption: row.caption ?? '',
      credit: '',
      archiveFile,
      provenance: {
        altReviewRequired: !row.altText,
        sourceImageUrls: normalizeUrl(row.sourceImageUrl) ? [normalizeUrl(row.sourceImageUrl)] : [],
        placements: [{ pageUrl: row.pageUrl, file: row.file, order: row.order ?? null, role: row.role ?? '' }],
        originalFilenames: [row.originalFilename ?? ''],
      },
    })
  }
  const media = [...mediaBySha.values()].sort((a, b) => a.sha256.localeCompare(b.sha256))

  const videosByPage = new Map<string, JsonObject[]>()
  for (const row of archive.videos) {
    const list = videosByPage.get(String(row.page_url)) ?? []
    list.push(videoRecord(row))
    videosByPage.set(String(row.page_url), list)
  }
  const videoEmbeds = archive.videos.map(videoRecord)

  const projects = archive.projects.map(({ folder, data, content }) => {
    const page = archive.pageByUrl.get(data.oldUrl) as JsonObject
    const coverRow = data.coverImage
      ? rowByPageAndFile.get(`${data.oldUrl}\u0000${data.coverImage}`)
      : undefined
    if (data.coverImage && !coverRow) {
      throw new Error(`Project cover image is missing from manifest: ${data.oldUrl} ${data.coverImage}`)
    }
    const gallery = (Array.isArray(data.images) ? data.images : []).map((image: JsonObject, index: number) => {
      const row = rowByPageAndFile.get(`${data.oldUrl}\u0000${image.file}`)
      if (!row) throw new Error(`Project image is missing from manifest: ${data.oldUrl} ${image.file}`)
      return {
        image: entityKey('media', String(row.sha256).toLowerCase()),
        altOverride: image.altText ?? '',
        captionOverride: image.caption ?? '',
        order: image.order ?? index + 1,
      }
    })
    const projectVideos = videosByPage.get(data.oldUrl) ?? (Array.isArray(data.videos) ? data.videos.map((item: JsonObject) => ({
      provider: item.provider ?? '',
      embedUrl: item.src ?? '',
      videoId: item.id ?? '',
      title: '',
      posterImage: '',
      autoplay: '',
      loop: '',
      mute: '',
      aspectRatio: '',
      captionOrCredit: '',
      position: null as number | null,
      sourcePageUrl: data.oldUrl,
    })) : [])
    const homepageImages = gallery.slice(0, 4).map((placement: JsonObject) => ({
      image: placement.image,
    }))
    const showOnHomepage = Boolean(coverRow) && homepageImages.length === 4

    return {
      entityKey: entityKey('project', data.slug),
      title: data.title ?? '',
      slug: data.slug ?? '',
      status: 'published',
      client: data.client ?? '',
      year: data.year ?? null,
      categories: (Array.isArray(data.categories) ? data.categories : []).map((name: string) => entityKey('category', String(name).toLowerCase())),
      showOnHomepage,
      homepageOrder: showOnHomepage ? page?.order ?? null : null,
      homepageImages: showOnHomepage ? homepageImages : [],
      shortDescription: data.description ?? '',
      coverImage: coverRow ? entityKey('media', String(coverRow.sha256).toLowerCase()) : null,
      gallery,
      credits: Array.isArray(data.credits) ? data.credits : [],
      videos: projectVideos,
      migrationMetadata: migrationMetadata(entityKey('project', data.slug), {
        sourceFolder: `projects/${folder}`,
        sourcePageUrl: data.oldUrl ?? '',
        sourceText: sourceText(content),
        sourceOrder: page?.order ?? null,
        nextProjectUrl: data.nextProjectUrl ?? '',
        previousProjectUrl: data.previousProjectUrl ?? '',
        videos: projectVideos,
        legacyUrl: data.oldUrl ?? '',
        legacyPath: data.oldPath ?? '',
      }),
    }
  })

  const categories = archive.pages
    .filter((page) => page.pageType === 'category' && page.path !== '/Portfolio')
    .sort((a, b) => String(a.section).localeCompare(String(b.section)))
    .map((page) => {
      const contentPath = path.join(sourceDir, String(page.folder), 'content.json')
      return readJson<JsonObject>(contentPath).then((content) => ({
        entityKey: entityKey('category', String(page.section).toLowerCase()),
        name: page.section ?? '',
        slug: String(page.section ?? '').toLowerCase(),
        description: '',
        layout: categoryProjectLinks(content, projectByOldPath),
        videoEmbeds: videosByPage.get(String(page.url)) ?? [],
        migrationMetadata: migrationMetadata(entityKey('category', String(page.section).toLowerCase()), {
          sourceFolder: page.folder ?? '',
          sourcePageUrl: page.url ?? '',
          sourceText: sourceText(content),
          legacyUrl: page.url ?? '',
          legacyPath: page.path ?? '',
        }),
      }))
    })
  const categoryRecords = await Promise.all(categories)

  const mediaKeyForPage = (pageUrl: string, preferSocial = false): string | null => {
    const rows = archive.images.filter((row) => row.pageUrl === pageUrl && (!preferSocial || row.role === 'social'))
    const row = rows.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))[0]
    return row ? entityKey('media', String(row.sha256).toLowerCase()) : null
  }
  const pageByFolder = new Map(archive.pages.map((page) => [page.folder, page]))
  const makePage = async (folder: string, slug: string, title: string, kind: string): Promise<JsonObject> => {
    const page = pageByFolder.get(`pages/${folder}`) as JsonObject
    if (!page) throw new Error(`Missing Cargo page manifest record for pages/${folder}`)
    const content = await readJson<JsonObject>(path.join(sourceDir, `pages/${folder}`, 'content.json'))
    const galleryRows = archive.images
      .filter((row) => row.pageUrl === page.url && row.role !== 'social')
      .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
    const record: JsonObject = {
      entityKey: entityKey('page', slug),
      title,
      slug,
      status: 'published',
      showInNavigation: true,
      body: lexicalText(sourceText(content)),
      gallery: galleryRows.map((row) => ({
        image: entityKey('media', String(row.sha256).toLowerCase()),
        alt: row.altText ?? '',
        caption: row.caption ?? '',
        order: row.order ?? null,
      })),
      seo: {
        title: content.meta?.['og:title'] ?? '',
        description: content.meta?.['og:description'] ?? '',
        socialImage: mediaKeyForPage(String(page.url), true) ?? mediaKeyForPage(String(page.url)),
      },
      migrationMetadata: migrationMetadata(entityKey('page', slug), {
        sourceFolder: page.folder ?? '',
        sourcePageUrl: page.url ?? '',
        legacyPageType: kind,
        sourceText: sourceText(content),
        legacyUrl: page.url ?? '',
        legacyPath: page.path ?? '',
      }),
    }
    if (slug === 'contact') {
      const socialLinks = (Array.isArray(content.links) ? content.links : [])
        .filter((link: JsonObject) => typeof link.href === 'string' && (link.href.startsWith('http') || link.href.startsWith('mailto:')))
        .map((link: JsonObject) => link.href.startsWith('mailto:')
          ? null
          : { label: link.text ?? '', url: link.href })
        .filter(Boolean)
      const emailLink = (Array.isArray(content.links) ? content.links : []).find((link: JsonObject) => String(link.href ?? '').startsWith('mailto:'))
      record.contactExtras = {
        portrait: mediaKeyForPage(String(page.url)),
        socialLinks,
        email: emailLink ? String(emailLink.href).slice('mailto:'.length) : '',
        phone: '',
        location: '',
        availability: '',
      }
    }
    return record
  }
  const pages = [
    await makePage('portfolio', 'portfolio', 'Portfolio', 'portfolio-archive'),
    await makePage('contact', 'contact', 'Contact', 'contact'),
  ]

  const rssPage = archive.pages.find((page) => page.pageType === 'feed' || page.path === '/rss')
  const provenance = {
    rss: {
      sourceUrl: rssPage?.url ?? 'https://andyjscott.com/rss',
      oldPath: rssPage?.path ?? '/rss',
      sourceFolder: rssPage?.folder ?? 'pages/rss',
      handling: 'provenance-only',
      importedAsPage: false,
    },
  }

  return {
    mode: options.applyLocal ? 'apply-local' : 'dry-run',
    rootDir,
    sourceDir,
    sourceRelativePath: path.relative(rootDir, sourceDir).split(path.sep).join('/'),
    source: {
      source: source.source ?? 'cargo',
      siteUrl: source.siteUrl ?? '',
      generatedAt: source.generatedAt ?? '',
      pageCount: source.pageCount ?? null,
      projectCount: source.projectCount ?? null,
      manifests: ['manifests/pages.json', 'manifests/images.json', 'manifests/videos.csv'],
    },
    validation,
    counts: {
      projects: projects.length,
      categories: categoryRecords.length,
      pages: pages.length,
      media: media.length,
      mediaPlacements: archive.images.length,
      videoEmbeds: videoEmbeds.length,
      portfolioGalleryPlacements: pages.find((page) => page.slug === 'portfolio')?.gallery.length ?? 0,
    },
    media,
    categories: categoryRecords,
    projects,
    pages,
    videoEmbeds,
    provenance,
  }
}

export function assertLocalApplyAllowed(rootDir: string): string {
  if (process.env.CLOUDFLARE_LOCAL_ONLY !== 'true') {
    throw new Error('Refusing apply: CLOUDFLARE_LOCAL_ONLY=true is required')
  }
  if (process.env.PAYLOAD_DB_PUSH !== 'true') {
    throw new Error('Refusing apply: PAYLOAD_DB_PUSH=true is required')
  }
  const configured = String(process.env.CLOUDFLARE_LOCAL_PERSIST_PATH ?? '').trim()
  if (!configured) throw new Error('Refusing apply: CLOUDFLARE_LOCAL_PERSIST_PATH must be nonempty')
  const wranglerRoot = path.resolve(rootDir, '.wrangler')
  const persistPath = path.resolve(rootDir, configured)
  if (!isInside(wranglerRoot, persistPath)) {
    throw new Error(`Refusing apply: CLOUDFLARE_LOCAL_PERSIST_PATH must be within ${wranglerRoot}`)
  }
  return persistPath
}

type PayloadLike = any

async function upsert(payload: PayloadLike, collection: string, data: JsonObject, file?: JsonObject): Promise<any> {
  const existing = await payload.find({
    collection,
    where: { 'migrationMetadata.entityKey': { equals: data.migrationMetadata.entityKey } },
    limit: 1,
    depth: 0,
  })
  if (existing.docs?.[0]) {
    return payload.update({ collection, id: existing.docs[0].id, data, ...(file ? { file } : {}) })
  }
  return payload.create({ collection, data, ...(file ? { file } : {}) })
}

export async function applyCargoImport(plan: CargoImportPlan): Promise<JsonObject> {
  const persistPath = assertLocalApplyAllowed(plan.rootDir)
  // Keep both imports behind the guard: loading payload.config initializes Wrangler bindings.
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('../../src/payload.config.js'),
  ])
  const payload = await getPayload({ config })
  const ids = new Map<string, string | number>()

  for (const media of plan.media) {
    const bytes = await readFile(path.join(plan.sourceDir, media.archiveFile))
    const file = {
      data: bytes,
      name: media.filename,
      mimetype: media.mimeType,
      size: bytes.byteLength,
    }
    const document = await upsert(payload, 'media', {
      alt: media.alt || 'Photograph by Andy J Scott',
      caption: media.caption,
      credit: media.credit,
      migrationMetadata: migrationMetadata(media.entityKey, {
        sha256: media.sha256,
        archiveFile: media.archiveFile,
        filename: media.filename,
        ...media.provenance,
      }),
    }, file)
    ids.set(media.entityKey, document.id)
  }

  for (const category of plan.categories) {
    const document = await upsert(payload, 'categories', {
      name: category.name,
      slug: category.slug,
      description: category.description,
      layout: [],
      migrationMetadata: category.migrationMetadata,
    })
    ids.set(category.entityKey, document.id)
  }

  for (const project of plan.projects) {
    const document = await upsert(payload, 'projects', {
      title: project.title,
      slug: project.slug,
      status: project.status,
      client: project.client,
      year: project.year,
      categories: project.categories.map((key: string) => ids.get(key)).filter((id: unknown) => id != null),
      showOnHomepage: project.showOnHomepage,
      homepageOrder: project.homepageOrder,
      shortDescription: project.shortDescription,
      coverImage: project.coverImage ? ids.get(project.coverImage) : null,
      gallery: project.gallery.map((placement: JsonObject) => ({
        image: ids.get(placement.image),
        altOverride: placement.altOverride,
        captionOverride: placement.captionOverride,
      })),
      homepageImages: project.homepageImages.map((placement: JsonObject) => ({
        image: ids.get(placement.image),
      })),
      credits: project.credits,
      videos: project.videos.map((video: JsonObject) => ({
        provider: video.provider,
        embedUrl: video.embedUrl,
        videoId: video.videoId,
        title: video.title,
        ...(video.posterImage ? { posterImage: ids.get(video.posterImage) } : {}),
        autoplay: video.autoplay,
        loop: video.loop,
        mute: video.mute,
        aspectRatio: video.aspectRatio,
        captionOrCredit: video.captionOrCredit,
      })),
      migrationMetadata: project.migrationMetadata,
    })
    ids.set(project.entityKey, document.id)
  }

  for (const category of plan.categories) {
    const layout = category.layout
      .map((placement: JsonObject) => ({ project: ids.get(placement.project) }))
      .filter((placement: JsonObject) => placement.project != null)
    const document = await upsert(payload, 'categories', {
      name: category.name,
      slug: category.slug,
      description: category.description,
      layout,
      migrationMetadata: category.migrationMetadata,
    })
    ids.set(category.entityKey, document.id)
  }

  for (const page of plan.pages) {
    const document = await upsert(payload, 'pages', {
      title: page.title,
      slug: page.slug,
      status: page.status,
      showInNavigation: page.showInNavigation,
      body: page.body,
      gallery: page.gallery.map((placement: JsonObject) => ({
        image: ids.get(placement.image),
        alt: placement.alt ?? '',
        caption: placement.caption ?? '',
      })),
      seo: { ...page.seo, socialImage: page.seo.socialImage ? ids.get(page.seo.socialImage) : undefined },
      ...(page.contactExtras ? {
        contactExtras: {
          ...page.contactExtras,
          portrait: page.contactExtras.portrait ? ids.get(page.contactExtras.portrait) : undefined,
        },
      } : {}),
      migrationMetadata: page.migrationMetadata,
    })
    ids.set(page.entityKey, document.id)
  }

  if (typeof payload.destroy === 'function') await payload.destroy()
  return {
    applied: true,
    mode: 'apply-local',
    persistPath: path.relative(plan.rootDir, persistPath).split(path.sep).join('/'),
    counts: plan.counts,
  }
}

export async function writeDryRunReport(plan: CargoImportPlan, outputDir?: string): Promise<string> {
  const targetDir = path.resolve(outputDir ?? path.join(plan.rootDir, 'migration', 'cargo-import'))
  await mkdir(targetDir, { recursive: true })
  const filename = path.join(targetDir, 'dry-run.json')
  const report = { ...plan }
  delete (report as any).rootDir
  delete (report as any).sourceDir
  await writeFile(filename, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  return filename
}

export async function runCargoImport(options: CargoImportOptions = {}): Promise<CargoImportPlan> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd())
  if (options.applyLocal) assertLocalApplyAllowed(rootDir)
  const plan = await buildCargoImportPlan({ ...options, rootDir })
  await writeDryRunReport(plan, options.outputDir)
  if (options.applyLocal) await applyCargoImport(plan)
  return plan
}

export function parseCargoImportArgs(argv: string[]): CargoImportOptions & { help?: boolean } {
  const options: CargoImportOptions & { help?: boolean } = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--apply-local') options.applyLocal = true
    else if (arg === '--source') options.sourceDir = argv[++index]
    else if (arg === '--output') options.outputDir = argv[++index]
    else if (arg === '--help' || arg === '-h') options.help = true
    else throw new Error(`Unknown option: ${arg}`)
  }
  return options
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const options = parseCargoImportArgs(argv)
  if (options.help) {
    console.log('Usage: pnpm run import:cargo [--apply-local] [--source <archive>] [--output <directory>]')
    console.log('Default mode validates and writes a deterministic dry-run report; apply requires all local-only guards.')
    return
  }
  const plan = await runCargoImport(options)
  console.log(JSON.stringify({ mode: plan.mode, counts: plan.counts, report: 'migration/cargo-import/dry-run.json' }))
}

const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invokedFile && invokedFile === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
