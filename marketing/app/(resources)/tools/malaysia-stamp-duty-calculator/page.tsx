import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../../../../content/tools'
import { MalaysiaStampDutyTool } from '../../../../components/tools/malaysia-stamp-duty-tool'
import styles from '../tools.module.css'

const canonical = 'https://kivilo.app/tools/malaysia-stamp-duty-calculator'
const title = 'Malaysia Tenancy Stamp Duty & 2+1+0.5 Deposit Calculator (2026) | Kivilo'
const description =
  'Calculate exact Malaysia LHDN tenancy stamp duty under Finance Act 2024 Item 49(a) (effective 1 Jan 2025, no RM 2,400 exemption, RM 10 minimum), duplicate copy fees, late penalties, and 2 + 1 + 0.5 move-in cash.'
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
    locale: 'en_MY',
    title,
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'Malaysia LHDN Tenancy Stamp Duty and 2 + 1 + 0.5 Deposit Calculator by Kivilo.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [socialImage],
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: 'Malaysia Tenancy Stamp Duty & Deposit Calculator',
      url: canonical,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Any (Web browser)',
      isAccessibleForFree: true,
      dateModified: TOOLS_UPDATED,
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'MYR' },
      publisher: { '@id': 'https://kivilo.app/#organization' },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://kivilo.app/tools' },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Malaysia Tenancy Stamp Duty & Deposit Calculator',
          item: canonical,
        },
      ],
    },
  ],
}

export default function MalaysiaStampDutyCalculatorPage() {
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
        <span aria-current="page">Malaysia stamp duty</span>
      </nav>

      <nav aria-label="Agent utility tools" className={styles.toolRail}>
        {AGENT_TOOLS.map((tool) => {
          const active = tool.slug === 'malaysia-stamp-duty-calculator'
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
        <p className={styles.eyebrow}>Tool 04: Malaysia rentals &amp; LHDN STAMPS</p>
        <h1>Malaysia Tenancy Stamp Duty &amp; Deposit Calculator</h1>
        <p className={styles.lead}>
          Calculate updated 2025/2026 LHDN Item 49(a) stamp duty (with the abolished RM 2,400 exemption accounted for), duplicate copy fees, 2 + 1 + 0.5 move-in cash, and late penalty exposure, then copy straight into WhatsApp.
        </p>
      </header>

      <MalaysiaStampDutyTool />
    </div>
  )
}
