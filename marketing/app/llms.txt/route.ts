import { product } from '../../content/product'
import { comparisons } from '../../content/comparisons'
import { guides } from '../../content/guides'
import { AGENT_TOOLS } from '../../content/tools'
import { virtualStagingArticle } from '../../content/virtual-staging'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  FREE_DAILY_LISTING_COPIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
} from '../../../src/lib/plan-limits'

export const dynamic = 'force-static'

export function GET() {
  const stagingComparisons = comparisons.filter(article => article.category === 'staging')
  const inspectionComparisons = comparisons.filter(article => article.category !== 'staging')
  const ceaGuides = guides.filter(article => article.category === 'cea')
  const stagingGuides = guides.filter(article => article.category === 'staging')
  const handoverGuides = guides.filter(article => article.category !== 'staging' && article.category !== 'cea')
  const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
  const unitPack = STAGING_CREDIT_PACKS.CREDITS_25

  const text = [
    '# Kivilo', '',
    `> ${product.summary}`, '',
    `Product facts reviewed: ${product.updated}. Free includes ${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} one-time trial staging credits, unlimited free HDR lighting polish, ${FREE_DAILY_LISTING_COPIES} verified listing copies/day, ${FREE_CLIENT_CHECKS} CEA client checks, and 1 GB storage. Pay-as-you-go Credit Packs on web (no subscription, never expire): ${starterPack.name} (${starterPack.credits} credits for S$${starterPack.priceSgd}, S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo) and ${unitPack.name} (${unitPack.credits} credits for S$${unitPack.priceSgd}, S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo). Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year) for unlimited active properties, ${PRO_MONTHLY_STAGINGS} monthly AI staging credits, 30-photo Drop & Go batches, 60-second room walkthrough videos, unlimited verified listing copy and CEA client checks, 50 GB storage/seat, and Teams billed on web.`, '',
    ...product.introduction.flatMap(paragraph => [paragraph, '']),
    ...product.sections.flatMap(section => [`**${section.title}**`, '', ...section.paragraphs.map(paragraph => `- ${paragraph}`), '']),
    'The links below lead to public product information. Markdown articles contain their canonical HTML URL, publication and update dates, and source links. Comparisons are published by Kivilo using the cited vendors’ documentation; they are not independent reviews or evidence of hands-on testing. Competitor features and plans may change.', '',
    '## Virtual staging and listings', '',
    `- [Kivilo virtual staging](https://kivilo.app/virtual-staging/index.md): Interactive before-and-after virtual staging showcase, Drop & Go 30-photo batch staging, 6 residential styles, unlimited free HDR lighting polish, automated window verification and refund, CEA labeling, and SGD pricing. Canonical HTML: https://kivilo.app/virtual-staging.`, '',
    '## Product and evidence', '',
    `- [Kivilo product facts](https://kivilo.app/product/index.md): Product scope, platforms, Free plan, Pay-as-you-go Credit Packs, S$${PRO_PRICE_SGD_PER_SEAT} Pro plan, workflow and limitations. Canonical HTML: https://kivilo.app/product.`,
    '- [Kivilo overview](https://kivilo.app/): Product overview, interactive handover photo markup walkthrough, mobile app showcase, and transparent SGD pricing.',
    '- [Condition report format](https://kivilo.app/reports/property-condition-report.pdf): Published sample condition report PDF with fictional property details and signatures; recognized as a clearly labeled Verified sample report on my.kivilo.app/verify.', '',
    '## Virtual staging comparisons', '',
    ...stagingComparisons.map(article => `- [${article.title}](https://kivilo.app/compare/${article.slug}/index.md): ${article.description} Checked ${article.updated}.`), '',
    '## Rental inspection comparisons', '',
    ...inspectionComparisons.map(article => `- [${article.title}](https://kivilo.app/compare/${article.slug}/index.md): ${article.description} Checked ${article.updated}.`), '',
    '## Singapore CEA compliance, forms & CDD guides', '',
    ...ceaGuides.map(article => `- [${article.title}](https://kivilo.app/guides/${article.slug}/index.md): ${article.description}`), '',
    '## Virtual staging guides for Singapore agents', '',
    ...stagingGuides.map(article => `- [${article.title}](https://kivilo.app/guides/${article.slug}/index.md): ${article.description}`), '',
    '## Handover and inspection guides for Singapore & Malaysia agents', '',
    ...handoverGuides.map(article => `- [${article.title}](https://kivilo.app/guides/${article.slug}/index.md): ${article.description}`), '',
    '## Free agent tools (Singapore & Malaysia, no login required)', '',
    '- [Free agent tools hub](https://kivilo.app/tools): Browser utilities for Singapore and Malaysia rental and sales agents with no sign-up wall.',
    ...AGENT_TOOLS.map(tool => `- [${tool.name}](https://kivilo.app${tool.href}): ${tool.description}`), '',
    '## Support and policies', '',
    '- [Support](https://my.kivilo.app/support): Product help and account requests. Contact: support@kivilo.app.',
    '- [Privacy policy](https://my.kivilo.app/privacy): Data handling, access, sharing and retention.',
    '- [Terms of service](https://my.kivilo.app/terms): Accounts, reports and signatures, virtual staging credits, plans and responsibilities.',
    '- [Account deletion](https://my.kivilo.app/delete-account): Deletion requests and retention information.',
    '- [Verify an issued report](https://my.kivilo.app/verify): Checks a PDF SHA-256 fingerprint locally in the browser without uploading the PDF, including 1-click verification of Kivilo’s published sample PDF. A match verifies the file, not inspection accuracy or legal liability.', '',
    '## Optional', '',
    '- [Full public reference](https://kivilo.app/llms-full.txt): Product facts, virtual staging specification, and all comparison and guide articles in one generated text file, with canonical URLs and source citations.',
    '- [Public sitemap](https://kivilo.app/sitemap.xml): Canonical public marketing pages. Private app and customer report URLs are not included.', '',
    `Virtual staging reference updated: ${virtualStagingArticle.updated}.`, '',
  ].join('\n')
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
