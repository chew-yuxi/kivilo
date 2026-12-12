import type { MetadataRoute } from 'next'
import { comparisons } from '../content/comparisons'
import { guides } from '../content/guides'
import { AGENT_TOOLS } from '../content/tools'

export const dynamic = 'force-static'

const SITE_LAST_MODIFIED = '2026-12-12'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: 'https://kivilo.app/', lastModified: SITE_LAST_MODIFIED },
    { url: 'https://kivilo.app/app', lastModified: SITE_LAST_MODIFIED },
    { url: 'https://kivilo.app/virtual-staging', lastModified: SITE_LAST_MODIFIED },
    { url: 'https://kivilo.app/product', lastModified: SITE_LAST_MODIFIED },
    { url: 'https://kivilo.app/compare', lastModified: SITE_LAST_MODIFIED },
    { url: 'https://kivilo.app/guides', lastModified: SITE_LAST_MODIFIED },
    { url: 'https://kivilo.app/tools', lastModified: SITE_LAST_MODIFIED },
    ...AGENT_TOOLS.map(tool => ({ url: `https://kivilo.app${tool.href}`, lastModified: SITE_LAST_MODIFIED })),
    ...comparisons.map(article => ({ url: `https://kivilo.app/compare/${article.slug}`, lastModified: SITE_LAST_MODIFIED })),
    ...guides.map(article => ({ url: `https://kivilo.app/guides/${article.slug}`, lastModified: SITE_LAST_MODIFIED })),
  ]
}
