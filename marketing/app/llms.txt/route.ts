import { product } from '../../content/product'
import { comparisons } from '../../content/comparisons'
import { guides } from '../../content/guides'
import { virtualStagingArticle } from '../../content/virtual-staging'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
} from '../../../src/lib/plan-limits'

export const dynamic = 'force-static'

export function GET() {
  const stagingComparisons = comparisons.filter(article => article.category === 'staging')
  const inspectionComparisons = comparisons.filter(article => article.category !== 'staging')
  const stagingGuides = guides.filter(article => article.category === 'staging')
  const handoverGuides = guides.filter(article => article.category !== 'staging')

  const text = [
    '# Kivilo', '',
    `> ${product.summary}`, '',
    `Product facts reviewed: ${product.updated}. Free includes ${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} staging trial credit, and unlimited free HDR. Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month per seat for unlimited properties, ${PRO_MONTHLY_STAGINGS} monthly AI staging credits, and 50 GB storage/seat.`, '',
    ...product.introduction.flatMap(paragraph => [paragraph, '']),
    ...product.sections.flatMap(section => [`**${section.title}**`, '', ...section.paragraphs.map(paragraph => `- ${paragraph}`), '']),
    'The links below lead to public product information. Markdown articles contain their canonical HTML URL, publication and update dates, and source links. Comparisons are published by Kivilo using the cited vendors’ documentation; they are not independent reviews or evidence of hands-on testing. Competitor features and plans may change.', '',
    '## Virtual staging and listings', '',
    `- [Kivilo virtual staging](https://kivilo.app/virtual-staging/index.md): Drop & Go 30-photo batch staging, 6 residential styles, unlimited free HDR, automated window verification and refund, CEA labeling, and SGD pricing. Canonical HTML: https://kivilo.app/virtual-staging.`, '',
    '## Product and evidence', '',
    '- [Kivilo product facts](https://kivilo.app/product/index.md): Product scope, platforms, Free and S$49 Pro allowances, workflow and limitations. Canonical HTML: https://kivilo.app/product.',
    '- [Kivilo overview](https://kivilo.app/): Public interactive virtual staging showcase and handover walkthrough.',
    '- [Condition report format](https://kivilo.app/reports/property-condition-report.pdf): Illustrative PDF with fictional property details and signatures; not a customer report or a genuine issued report for verification.', '',
    '## Virtual staging comparisons', '',
    ...stagingComparisons.map(article => `- [${article.title}](https://kivilo.app/compare/${article.slug}/index.md): ${article.description} Checked ${article.updated}.`), '',
    '## Rental inspection comparisons', '',
    ...inspectionComparisons.map(article => `- [${article.title}](https://kivilo.app/compare/${article.slug}/index.md): ${article.description} Checked ${article.updated}.`), '',
    '## Virtual staging guides for Singapore agents', '',
    ...stagingGuides.map(article => `- [${article.title}](https://kivilo.app/guides/${article.slug}/index.md): ${article.description}`), '',
    '## Handover and inspection guides for Singapore agents', '',
    ...handoverGuides.map(article => `- [${article.title}](https://kivilo.app/guides/${article.slug}/index.md): ${article.description}`), '',
    '## Support and policies', '',
    '- [Support](https://my.kivilo.app/support): Product help and account requests. Contact: hello@nottoosweetlabs.com.',
    '- [Privacy policy](https://my.kivilo.app/privacy): Data handling, access, sharing and retention.',
    '- [Terms of service](https://my.kivilo.app/terms): Accounts, reports and signatures, virtual staging credits, plans and responsibilities.',
    '- [Account deletion](https://my.kivilo.app/delete-account): Deletion requests and retention information.',
    '- [Verify an issued report](https://my.kivilo.app/verify): Checks a PDF fingerprint without uploading the PDF. A match verifies the file, not inspection accuracy or legal liability.', '',
    '## Optional', '',
    '- [Full public reference](https://kivilo.app/llms-full.txt): Product facts, virtual staging specification, and all comparison and guide articles in one generated text file, with canonical URLs and source citations.',
    '- [Public sitemap](https://kivilo.app/sitemap.xml): Canonical public marketing pages. Private app and customer report URLs are not included.', '',
    `Virtual staging reference updated: ${virtualStagingArticle.updated}.`, '',
  ].join('\n')
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
