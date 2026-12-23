import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowRightIcon } from '../../../components/icons'
import { guides } from '../../../content/guides'
import styles from '../resources.module.css'

const title = 'Singapore CEA compliance, virtual staging & rental handover guides | Kivilo'
const description = 'Practical Singapore guides covering CEA Forms 3/4/7/8, June 2025 PMLPFTF CDD & UCPDD, Annex A foreign pass checks, virtual staging for HDB and condo listings, handover checklists, and inspection software selection.'
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/guides' },
  openGraph: { title, description, type: 'website', url: '/guides', siteName: 'Kivilo', images: [socialImage] },
  twitter: { card: 'summary_large_image', title, description, images: [socialImage] },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Kivilo guides for property agents',
  itemListElement: guides.map((article, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: article.title,
    url: `https://kivilo.app/guides/${article.slug}`,
  })),
}

export default function GuidesPage() {
  const ceaGuides = guides.filter((article) => article.category === 'cea')
  const stagingGuides = guides.filter((article) => article.category === 'staging')
  const handoverGuides = guides.filter((article) => article.category !== 'staging' && article.category !== 'cea')

  return (
    <div className={styles.hub}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
      <h1>Better listings, CEA compliance and rental handovers start before the keys change hands.</h1>
      <p>Practical Singapore playbooks for real estate agents: CEA Prescribed Forms 3/4/7/8, June 2025 PMLPFTF CDD and UCPDD, Annex A pass verification, honest virtual staging, room inventories, and check-out comparisons.</p>

      <h2 className={styles.groupHeading}>Singapore CEA compliance, forms &amp; CDD</h2>
      <p className={styles.groupLead}>Prescribed rental agreements, June 2025 PMLPFTF due diligence (Forms A1 to D and U1 to U6), and Annex A foreign pass checks.</p>
      <div className={styles.cards}>
        {ceaGuides.map((article) => (
          <article className={styles.card} key={article.slug}>
            <h3><Link href={`/guides/${article.slug}`}>{article.title}</Link></h3>
            <p>{article.description}</p>
            <Link href={`/guides/${article.slug}`}>Read the guide <ArrowRightIcon size={16} /></Link>
          </article>
        ))}
      </div>

      <h2 className={styles.groupHeading}>Virtual staging &amp; listing marketing</h2>
      <p className={styles.groupLead}>Prepare listing photos that preserve every HDB and condo window while respecting CEA advertising standards.</p>
      <div className={styles.cards}>
        {stagingGuides.map((article) => {
          const thumb = article.cardThumb ?? article.heroFigure
          return (
            <article className={styles.card} key={article.slug}>
              {thumb && (
                <Link href={`/guides/${article.slug}`}>
                  <Image
                    src={thumb.src}
                    alt={thumb.alt}
                    width={thumb.width ?? 1200}
                    height={thumb.height ?? 900}
                    sizes="(max-width: 700px) 92vw, 440px"
                    unoptimized
                    className={styles.cardThumbLandscape}
                  />
                </Link>
              )}
              <h3><Link href={`/guides/${article.slug}`}>{article.title}</Link></h3>
              <p>{article.description}</p>
              <Link href={`/guides/${article.slug}`}>Read the guide <ArrowRightIcon size={16} /></Link>
            </article>
          )
        })}
      </div>

      <h2 className={styles.groupHeading}>Rental handovers &amp; inspections</h2>
      <p className={styles.groupLead}>Walk each room cleanly, record item-linked photo evidence, and leave a baseline ready for check-out.</p>
      <div className={styles.cards}>
        {handoverGuides.map((article) => {
          const thumb = article.cardThumb ?? article.heroFigure
          return (
            <article className={styles.card} key={article.slug}>
              {thumb && (
                <Link href={`/guides/${article.slug}`}>
                  <Image
                    src={thumb.src}
                    alt={thumb.alt}
                    width={thumb.width ?? 600}
                    height={thumb.height ?? 800}
                    sizes="(max-width: 700px) 92vw, 440px"
                    unoptimized
                    className={styles.cardThumb}
                  />
                </Link>
              )}
              <h3><Link href={`/guides/${article.slug}`}>{article.title}</Link></h3>
              <p>{article.description}</p>
              <Link href={`/guides/${article.slug}`}>Read the guide <ArrowRightIcon size={16} /></Link>
            </article>
          )
        })}
      </div>

      <p className={styles.hubNote}>
        Shortlisting tools? Explore <Link href="/virtual-staging">Kivilo Virtual Staging</Link>, read our <Link href="/compare">comparisons</Link>, or see the <a href="/reports/property-condition-report.pdf">Kivilo condition report format (PDF)</a>.
      </p>
    </div>
  )
}
