import { virtualStagingArticle } from '../../../content/virtual-staging'
import { articleMarkdown } from '../../../lib/article-markdown'

export const dynamic = 'force-static'

export function GET() {
  return new Response(articleMarkdown(virtualStagingArticle, '/virtual-staging'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
