import type { MetadataRoute } from 'next'
import { comparisons } from '../content/comparisons'
import { guides } from '../content/guides'
import { product } from '../content/product'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../content/tools'
import { virtualStagingArticle } from '../content/virtual-staging'

export const dynamic = 'force-static'

const UPDATED_TODAY = '2026-12-12'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: 'https://kivilo.app/', lastModified: UPDATED_TODAY },
    { url: 'https://kivilo.app/app', lastModified: UPDATED_TODAY },
    { url: 'https://kivilo.app/virtual-staging', lastModified: virtualStagingArticle.updated },
    { url: 'https://kivilo.app/product', lastModified: product.updated },
    { url: 'https://kivilo.app/compare', lastModified: UPDATED_TODAY },
    { url: 'https://kivilo.app/guides', lastModified: UPDATED_TODAY },
    { url: 'https://kivilo.app/tools', lastModified: TOOLS_UPDATED },
    ...AGENT_TOOLS.map(tool => ({ url: `https://kivilo.app${tool.href}`, lastModified: tool.updated })),
    ...comparisons.map(article => ({ url: `https://kivilo.app/compare/${article.slug}`, lastModified: article.updated })),
    ...guides.map(article => ({ url: `https://kivilo.app/guides/${article.slug}`, lastModified: article.updated })),
  ]
}
