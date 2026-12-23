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
import { MALAYSIA_STAMP_DUTY_TIERS } from '../../../src/lib/malaysia-stamp-duty'
import { virtualStagingArticle } from '../../content/virtual-staging'
import { articleMarkdown } from '../../lib/article-markdown'

export const dynamic = 'force-static'

export function GET() {
  const toolsSection = [
    '# Free Singapore & Malaysia property agent tools',
    '',
    'Canonical URL: https://kivilo.app/tools',
    `Updated: ${TOOLS_UPDATED}`,
    '',
    'Browser utilities for Singapore and Malaysia property agents with no sign-in required:',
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
    '## Malaysia tenancy stamp duty & 2 + 1 + 0.5 deposit rules (LHDN Item 49(a), Finance Act 2024)',
    'Canonical URL: https://kivilo.app/tools/malaysia-stamp-duty-calculator',
    '',
    'Effective 1 January 2025 under Finance Act 2024, the old exemption on the first RM 2,400 of annual rent was abolished. Stamp duty applies on full annual rent (monthly rent x 12) divided into ceiling RM 250 units, subject to an RM 10 minimum principal duty plus RM 10 per duplicate copy:',
    '',
    ...MALAYSIA_STAMP_DUTY_TIERS.map(
      (tier) => `- ${tier.label}: RM ${tier.ratePer250Rm.toFixed(2)} per RM 250 (or part) of annual rent`,
    ),
    '- Late stamping penalties (over 30 days): RM 50 or 10% (whichever is higher) within 3 months late; RM 100 or 20% after 3 months.',
    '',
    '## Singapore CEA Forms, PMLPFTF 2025 CDD/UCPDD & Annex A Readiness Checker',
    'Canonical URL: https://kivilo.app/tools/cea-cdd-pmlpftf-checklist',
    '',
    'Interactive readiness tool mapping Singapore residential leases and sales to exact CEA Prescribed Estate Agency Agreements (Forms 1 to 8), June 2025 PMLPFTF Client CDD forms (A1, A2, B, C, D) and Unrepresented Counterparty UCPDD forms (U1, U2, U5, U6), Beneficial Owner checks, SPF STRO SONAR STR rules, 5-year Regulation 14 retention, and CEA Annex A foreign pass checks (ICA iEnquiry, FileSG Verify, MOM SGWorkPass).',
    '',
    '## Singapore IRAS Rental Stamp Duty & Prorated Rent Calculator',
    'Canonical URL: https://kivilo.app/tools/singapore-rental-stamp-duty-calculator',
    '',
    'Calculates Singapore IRAS residential lease stamp duty (0.4% of total rent for leases up to 4 years, or 0.4% of 4 x Average Annual Rent for leases over 4 years, rounded down to the nearest dollar with a S$1 minimum; exempt when AAR <= S$1,000), optional prorated mid-month rent, 1-year or 2-year deposit move-in cash, and late stamping penalties (14-day deadline in Singapore; max(S$10, 1x duty) up to 3 months late or max(S$25, 4x duty) over 3 months late).',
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
