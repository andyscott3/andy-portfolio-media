import type { MetadataRoute } from 'next'

function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://andyjscott.com').replace(/\/$/, '')
}

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin()

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api', '/health'],
    },
    sitemap: `${origin}/sitemap.xml`,
  }
}
