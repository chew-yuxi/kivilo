import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../../../../content/tools'
import { SingaporeStampDutyTool } from '../../../../components/tools/singapore-stamp-duty-tool'
import styles from '../tools.module.css'

const canonical = 'https://kivilo.app/tools/singapore-rental-stamp-duty-calculator'
const title = 'Singapore IRAS Rental Stamp Duty & Prorated Rent Calculator (2026) | Kivilo'
const description =
  'Calculate exact Singapore IRAS tenancy stamp duty (0.4% rounded down to nearest dollar, AAR <= S$1,000 exemption, >4-year cap), prorated mid-month rent, 1-year or 2-year security deposit move-in cash, and late penalties.'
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
        alt: 'Singapore IRAS Rental Stamp Duty, Prorated Rent and Move-In Cash Calculator by Kivilo.',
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
      name: 'Singapore IRAS Rental Stamp Duty & Prorated Rent Calculator',
      url: canonical,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Any (Web browser)',
      isAccessibleForFree: true,
      dateModified: TOOLS_UPDATED,
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'SGD' },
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
          name: 'Singapore IRAS Rental Stamp Duty Calculator',
          item: canonical,
        },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How is Singapore tenancy stamp duty calculated by IRAS?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'For residential leases of 4 years or less, IRAS charges 0.4% of total rent for the entire lease period, rounded down to the nearest dollar (minimum S$1). Leases exceeding 4 years are taxed at 0.4% of 4 times the Average Annual Rent (AAR). Leases with an AAR of S$1,000 or less are exempt.',
          },
        },
        {
          '@type': 'Question',
          name: 'What is the deadline to stamp a Singapore Tenancy Agreement?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'You must stamp the Tenancy Agreement on IRAS myTax Portal within 14 days of signing if executed in Singapore, or within 30 days of receiving it in Singapore if signed overseas. Late stamping triggers a penalty of S$10 or 1x duty (up to 3 months late) or S$25 or 4x duty (over 3 months late).',
          },
        },
      ],
    },
  ],
}

export default function SingaporeRentalStampDutyCalculatorPage() {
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
        <span aria-current="page">Singapore stamp duty</span>
      </nav>

      <nav aria-label="Agent utility tools" className={styles.toolRail}>
        {AGENT_TOOLS.map((tool) => {
          const active = tool.slug === 'singapore-rental-stamp-duty-calculator'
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
        <p className={styles.eyebrow}>Tool 06: Singapore rentals &amp; IRAS e-Stamping</p>
        <h1>Singapore IRAS Rental Stamp Duty &amp; Prorated Rent Calculator</h1>
        <p className={styles.lead}>
          Calculate exact IRAS lease stamp duty (0.4% rounded down to the nearest dollar), mid-month prorated rent, 1-year or 2-year move-in cash, and late penalty exposure, then send the breakdown straight to WhatsApp.
        </p>
      </header>

      <SingaporeStampDutyTool />
    </div>
  )
}
