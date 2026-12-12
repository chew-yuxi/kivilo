import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, FAIR_WEAR_DISPUTES, TOOLS_UPDATED } from '../../../../content/tools'
import { FairWearTool } from '../../../../components/tools/fair-wear-tool'
import styles from '../tools.module.css'

const canonical = 'https://kivilo.app/tools/fair-wear-vs-damage'
const title = 'Singapore Fair Wear vs Tenant Damage Checker (20 Check-Out Disputes) | Kivilo'
const description =
  'Instant Singapore tenancy fair wear and tear vs tenant damage lookup across 20 real check-out disputes: aircon servicing, parquet floors, wall paint, curtain dry cleaning, silicone mould, glass hobs, and S$150/S$200 minor-repair clauses.'
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: canonical,
    siteName: 'Kivilo',
    locale: 'en_SG',
    title,
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'Singapore Fair Wear vs Tenant Damage Checker across 20 check-out disputes by Kivilo.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'Singapore Fair Wear vs Tenant Damage Checker across 20 check-out disputes by Kivilo.',
      },
    ],
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: 'Singapore Fair Wear vs Tenant Damage Checker',
      url: canonical,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Any (Web browser)',
      isAccessibleForFree: true,
      dateModified: TOOLS_UPDATED,
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'SGD' },
      publisher: { '@id': 'https://kivilo.app/#organization' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAIR_WEAR_DISPUTES.slice(0, 8).map((item) => ({
        '@type': 'Question',
        name: `In Singapore rentals, is ${item.title.toLowerCase()} fair wear or tenant damage?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text: `${item.verdict} (${item.clauseRef}). ${item.sgNorm} Key check-in proof: ${item.checkInProof}`,
        },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://kivilo.app/tools' },
        { '@type': 'ListItem', position: 3, name: 'Singapore Fair Wear vs Tenant Damage Checker', item: canonical },
      ],
    },
  ],
}

export default function FairWearVsDamagePage() {
  return (
    <div className={styles.wrap}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />

      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href="/tools">Tools</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Fair wear vs damage</span>
      </nav>

      <nav aria-label="Agent utility tools" className={styles.toolRail}>
        {AGENT_TOOLS.map((tool) => {
          const active = tool.slug === 'fair-wear-vs-damage'
          return (
            <Link
              key={tool.slug}
              href={tool.href}
              aria-current={active ? 'page' : undefined}
              className={`${styles.railLink} ${active ? styles.railLinkActive : ''}`}
            >
              <span className={styles.railIndex}>{tool.index}</span>
              <span>{tool.shortName}</span>
            </Link>
          )
        })}
      </nav>

      <header className={styles.headerBlock}>
        <p className={styles.eyebrow}>Tool 02: Deposit &amp; check-out mediation</p>
        <h1>Singapore Fair Wear vs Tenant Damage Checker</h1>
        <p className={styles.lead}>
          Filter 20 real Singapore rental check-out disputes to see the typical tenancy norm, the exact check-in proof that settles it, and copy a calm, neutral explanation for landlord or tenant WhatsApp threads.
        </p>
      </header>

      <FairWearTool />
    </div>
  )
}
