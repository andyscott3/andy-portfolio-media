import fs from 'fs'
import path from 'path'
import { sqliteD1Adapter } from '@payloadcms/db-d1-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { CloudflareContext, getCloudflareContext } from '@opennextjs/cloudflare'
import { GetPlatformProxyOptions } from 'wrangler'
import { r2Storage } from '@payloadcms/storage-r2'

import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Projects } from './collections/Projects'
import { Users } from './collections/Users'
import { HomepageLayout } from './globals/HomepageLayout'
import { ProjectsIndexLayout } from './globals/ProjectsIndexLayout'
import { SiteSettings } from './globals/SiteSettings'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const realpath = (value: string) => {
  try {
    return fs.existsSync(value) ? fs.realpathSync(value) : undefined
  } catch {
    return undefined
  }
}

const isCLI = process.argv.some((value) => {
  const resolved = realpath(value)
  if (!resolved) return false
  return (
    resolved.endsWith(path.join('payload', 'bin.js')) ||
    resolved.endsWith(path.join('next', 'dist', 'bin', 'next'))
  )
})
const isProduction = process.env.NODE_ENV === 'production'
const isLocalCloudflare = process.env.CLOUDFLARE_LOCAL_ONLY === 'true'
const useRemoteBindings =
  isProduction && !isLocalCloudflare
const shouldPushLocalSchema =
  process.env.PAYLOAD_DB_PUSH === 'true' ||
  (process.env.PAYLOAD_DB_PUSH !== 'false' && !isLocalCloudflare)

const createLog =
  (level: string, fn: typeof console.log) => (objOrMsg: object | string, msg?: string) => {
    if (typeof objOrMsg === 'string') {
      fn(JSON.stringify({ level, msg: objOrMsg }))
    } else {
      fn(JSON.stringify({ level, ...objOrMsg, msg: msg ?? (objOrMsg as { msg?: string }).msg }))
    }
  }

const cloudflareLogger = {
  level: process.env.PAYLOAD_LOG_LEVEL || 'info',
  trace: createLog('trace', console.debug),
  debug: createLog('debug', console.debug),
  info: createLog('info', console.log),
  warn: createLog('warn', console.warn),
  error: createLog('error', console.error),
  fatal: createLog('fatal', console.error),
  silent: () => { },
} as any // Use PayloadLogger type when it's exported

const cloudflare =
  isCLI || !isProduction || isLocalCloudflare
    ? await getCloudflareContextFromWrangler()
    : await getCloudflareContext({ async: true })

export default buildConfig({
  admin: {
    user: Users.slug,
    meta: {
      titleSuffix: '- Andy J. Scott Portfolio',
    },
    // Keep the admin focused on editing the portfolio rather than exposing
    // implementation details. Payload still owns the familiar account and
    // settings routes, while the content groups below provide the primary
    // navigation a site editor needs.
    dateFormat: 'MMM d, yyyy',
    theme: 'all',
    components: {
      views: {
        design: {
          path: '/design',
          Component: '@/components/admin/design-hub-view#DesignHubView',
        },
        visual: {
          path: '/visual/projects/:id',
          Component: '@/components/admin/visual-editor/index#VisualEditorView',
        },
        homepageLayout: {
          path: '/visual/homepage',
          Component: '@/components/admin/card-layout-view#HomepageLayoutView',
        },
        projectsIndexLayout: {
          path: '/visual/projects-index',
          Component: '@/components/admin/card-layout-view#ProjectsIndexLayoutView',
        },
        categoryLayout: {
          path: '/visual/category/:id',
          Component: '@/components/admin/card-layout-view#CategoryLayoutView',
        },
      },
      beforeNavLinks: ['@/components/admin/design-nav-links#DesignNavLinks'],
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  i18n: {
    translations: {
      en: {
        general: {
          searchBy: 'Search projects',
        },
      },
    },
  },
  collections: [Projects, Pages, Categories, Media, Users],
  globals: [HomepageLayout, ProjectsIndexLayout, SiteSettings],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: sqliteD1Adapter({ binding: cloudflare.env.D1, push: shouldPushLocalSchema }),
  logger: isProduction ? cloudflareLogger : undefined,
  plugins: [
    r2Storage({
      bucket: cloudflare.env.R2,
      collections: { media: true },
    }),
  ],
})

// Adapted from https://github.com/opennextjs/opennextjs-cloudflare/blob/d00b3a13e42e65aad76fba41774815726422cc39/packages/cloudflare/src/api/cloudflare-context.ts#L328C36-L328C46
function getCloudflareContextFromWrangler(): Promise<CloudflareContext> {
  const localPersistPath =
    !useRemoteBindings && process.env.CLOUDFLARE_LOCAL_PERSIST_PATH
      ? { path: path.resolve(process.env.CLOUDFLARE_LOCAL_PERSIST_PATH) }
      : undefined

  return import(/* webpackIgnore: true */ `${'__wrangler'.replaceAll('_', '')}`).then(
    ({ getPlatformProxy }) =>
      getPlatformProxy({
        environment: process.env.CLOUDFLARE_ENV,
        remoteBindings: useRemoteBindings,
        ...(localPersistPath ? { persist: localPersistPath } : {}),
      } satisfies GetPlatformProxyOptions),
  )
}
