import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  env: {
    CLOUDFLARE_LOCAL_ONLY: process.env.CLOUDFLARE_LOCAL_ONLY ?? '',
  },
  images: {
    ...(process.env.NODE_ENV === 'production'
      ? {
          loader: 'custom' as const,
          loaderFile: './src/lib/cloudflare-image-loader.ts',
        }
      : {
          // In development, Next can fetch Payload's local media route and
          // cache resized files. The deployed Worker uses the custom R2 →
          // Cloudflare Images loader above because OpenNext cannot fetch this
          // dynamic route through its static ASSETS binding.
          localPatterns: [
            {
              pathname: '/api/media/file/**',
              search: '',
            },
          ],
        }),
    // Keep the generated srcset bounded to the widths used by the public
    // layouts. OpenNext passes these values to Cloudflare Images, where every
    // width/quality is an independently cacheable transformation.
    deviceSizes: [480, 768, 1280, 1920, 2560],
    imageSizes: [256],
    qualities: [75],
    formats: ['image/webp'],
    minimumCacheTTL: 3600,
  },
  // Keep the public site and same-origin admin preview safe when served from
  // the same Worker. Avoid a restrictive cross-origin policy here because
  // Payload's preview iframe intentionally stays on this origin.
  async headers() {
    return [
      {
        source: '/api/media/file/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self'",
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), geolocation=(), microphone=(), payment=()',
          },
        ],
      },
    ]
  },
  // Packages with Cloudflare Workers (workerd) specific code
  // Read more: https://opennext.js.org/cloudflare/howtos/workerd
  serverExternalPackages: ['jose', 'pg-cloudflare'],

  // Keep bookmarks and links from the first collection UI working while the
  // board-first experience uses its public, descriptive /moodboard URL.
  async redirects() {
    return [
      {
        source: '/collection',
        destination: '/moodboard',
        permanent: true,
      },
      {
        source: '/collection/moodboard',
        destination: '/moodboard',
        permanent: true,
      },
    ]
  },

  // Your Next.js config here
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
