import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowRightIcon } from '../../../components/icons'
import { comparisons } from '../../../content/comparisons'
import {
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
} from '../../../../src/lib/plan-limits'
import styles from '../resources.module.css'

const title = 'Compare virtual staging, CEA & rental inspection apps | Kivilo'
const description = 'Compare Kivilo with PropWiz, ElumiHome, Virtual Staging AI, Apply Design, BoxBrownie, Styldod, Report and Run, InventoryBase, Inventory Hive, Chapps, SnapInspect, RentCheck, zInspector, and Property Inspect.'
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/compare' },
  openGraph: { title, description, type: 'website', url: '/compare', siteName: 'Kivilo', images: [socialImage] },
  twitter: { card: 'summary_large_image', title, description, images: [socialImage] },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Kivilo software comparisons',
  itemListElement: comparisons.map((article, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: article.title,
    url: `https://kivilo.app/compare/${article.slug}`,
  })),
}

export default function ComparePage() {
  const stagingComparisons = comparisons.filter((article) => article.category === 'staging')
  const inspectionComparisons = comparisons.filter((article) => article.category !== 'staging')

  return (
    <div className={styles.hub}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
      <h1>Compare virtual staging and rental handover software.</h1>
      <p>Evaluate staging cost per photo, turnaround time, window preservation, and full check-in to check-out workflows side by side.</p>
      <p>These comparisons are published by Kivilo. Each cites official vendor documentation, explains where the alternative fits, and gives you a practical test to run.</p>

      <h2 className={styles.groupHeading}>Virtual staging comparisons</h2>
      <p className={styles.groupLead}>
        Compare Kivilo Pro ({PRO_MONTHLY_STAGINGS} monthly credits at S${PRO_PRICE_SGD_PER_SEAT}/mo,
        or S${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) and pay-as-you-go Credit Packs from S$
        {STAGING_CREDIT_PACKS.CREDITS_10.priceSgd} against standalone AI staging subscriptions and
        pay-per-image studio services.
      </p>
      <div className={styles.cards}>
        {stagingComparisons.map((article) => (
          <article className={styles.card} key={article.slug}>
            <h3><Link href={`/compare/${article.slug}`}>{article.title}</Link></h3>
            <p>{article.description}</p>
            <Link href={`/compare/${article.slug}`}>Read the comparison <ArrowRightIcon size={16} /></Link>
          </article>
        ))}
      </div>

      <h2 className={styles.groupHeading}>Rental inspection and handover comparisons</h2>
      <p className={styles.groupLead}>Compare agent-led vs tenant-led check-ins, photo evidence, party signatures, and check-out assessments.</p>
      <div className={styles.cards}>
        {inspectionComparisons.map((article) => (
          <article className={styles.card} key={article.slug}>
            <h3><Link href={`/compare/${article.slug}`}>{article.title}</Link></h3>
            <p>{article.description}</p>
            <Link href={`/compare/${article.slug}`}>Read the comparison <ArrowRightIcon size={16} /></Link>
          </article>
        ))}
      </div>

      <p className={styles.hubNote}>
        Evaluating virtual staging directly? Explore <Link href="/virtual-staging">Kivilo Virtual Staging</Link>, our <Link href="/guides/rental-inspection-app-singapore">inspection app guide</Link>, or <Link href="/product">Kivilo’s product facts</Link>.
      </p>
    </div>
  )
}
