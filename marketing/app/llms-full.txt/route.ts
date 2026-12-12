import { product } from '../../content/product'
import { comparisons } from '../../content/comparisons'
import { guides } from '../../content/guides'
import {
  AGENT_TOOLS,
  CEA_DISCLOSURE_CHECKLIST,
  CEA_STAGING_SCOPES,
  FAIR_WEAR_DISPUTES,
  TOOLS_UPDATED,
} from '../../content/tools'
import { virtualStagingArticle } from '../../content/virtual-staging'
import { articleMarkdown } from '../../lib/article-markdown'

export const dynamic = 'force-static'

export function GET() {
  const toolsSection = [
    '# Free Singapore property agent tools',
    '',
    'Canonical URL: https://kivilo.app/tools',
    `Updated: ${TOOLS_UPDATED}`,
    '',
    'Browser utilities for Singapore HDB and condo property agents with no sign-in required:',
    '',
    ...AGENT_TOOLS.flatMap((tool) => [
      `## ${tool.name}`,
      `Canonical URL: https://kivilo.app${tool.href}`,
      '',
      tool.description,
      '',
      ...tool.highlights.map((item) => `- ${item}`),
      '',
    ]),
    '## Singapore fair wear vs tenant damage reference (20 check-out disputes)',
    'Canonical URL: https://kivilo.app/tools/fair-wear-vs-damage',
    '',
    'Reference guide based on common Singapore residential tenancy agreement practice (not legal advice). Always verify the signed tenancy agreement wording, itemized contractor invoices, and dated check-in evidence.',
    '',
    ...FAIR_WEAR_DISPUTES.flatMap((item, idx) => [
      `### ${idx + 1}. ${item.title}`,
      `- Area: ${item.area}`,
      `- Typical verdict: ${item.verdict}`,
      `- Clause reference: ${item.clauseRef}`,
      `- Typical Singapore tenancy norm: ${item.sgNorm}`,
      `- Decisive check-in proof: ${item.checkInProof}`,
      '',
    ]),
    '## CEA virtual staging disclosure rules and standard wording (Singapore)',
    'Canonical URL: https://kivilo.app/tools/cea-staging-disclosure',
    '',
    'Pre-publication compliance checklist for Singapore portal listings (PropertyGuru, 99.co, EdgeProp, WhatsApp):',
    '',
    ...CEA_DISCLOSURE_CHECKLIST.map((rule) => `- ${rule}`),
    '',
    'Standard disclosure scopes and recommended photo badges:',
    '',
    ...CEA_STAGING_SCOPES.map(
      (scope) => `- ${scope.label} (Suggested label: "${scope.badgeText}"): ${scope.scopeSentence}`,
    ),
    '',
  ].join('\n')

  const text = [
    '# Kivilo public reference\n\n> First-party product facts, virtual staging specification, free Singapore agent utilities (including 20 Singapore fair wear vs damage rulings and CEA disclosure rules), and guides published by Kivilo, operated by NotTooSweetLabs Pte. Ltd. in Singapore. Comparisons cite vendor documentation and are not independent reviews. Each article carries its own date and canonical URL.\n\nDirectory: https://kivilo.app/llms.txt\n',
    articleMarkdown(product, '/product'),
    articleMarkdown(virtualStagingArticle, '/virtual-staging'),
    toolsSection,
    ...comparisons.map(article => articleMarkdown(article, `/compare/${article.slug}`)),
    ...guides.map(article => articleMarkdown(article, `/guides/${article.slug}`)),
  ].join('\n---\n\n')
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
