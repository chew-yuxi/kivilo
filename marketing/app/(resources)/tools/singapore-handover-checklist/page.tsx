import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../../../../content/tools'
import { HandoverChecklistTool } from '../../../../components/tools/handover-checklist-tool'
import styles from '../tools.module.css'

const canonical = 'https://kivilo.app/tools/singapore-handover-checklist'
const title = 'Singapore Rental Inventory Checklist Builder (HDB & Condo) | Kivilo'
const description =
  'Free interactive Singapore rental handover checklist builder for HDB 3-Room to 5-Room and Condo 1-Bed to 3-Bed+ units. Edit room items, track keys, aircon servicing stickers, and SP Group meters, then copy or print to PDF.'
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
        alt: 'Singapore Rental Inventory Checklist Builder for HDB and Condo handovers by Kivilo.',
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
        alt: 'Singapore Rental Inventory Checklist Builder for HDB and Condo handovers by Kivilo.',
      },
    ],
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: 'Singapore Rental Inventory Checklist Builder',
      url: canonical,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Any (Web browser)',
      isAccessibleForFree: true,
      dateModified: TOOLS_UPDATED,
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'SGD' },
      publisher: { '@type': 'Organization', name: 'Kivilo', url: 'https://kivilo.app' },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://kivilo.app/tools' },
        { '@type': 'ListItem', position: 3, name: 'Singapore Rental Inventory Checklist Builder', item: canonical },
      ],
    },
  ],
}

export default function SingaporeHandoverChecklistPage() {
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
        <span aria-current="page">Handover checklist</span>
      </nav>

      <nav aria-label="Agent utility tools" className={styles.toolRail}>
        {AGENT_TOOLS.map((tool) => {
          const active = tool.slug === 'singapore-handover-checklist'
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
        <p className={styles.eyebrow}>Tool 01: Check-in &amp; check-out</p>
        <h1>Singapore Rental Inventory Checklist Builder</h1>
        <p className={styles.lead}>
          Pick your HDB or condo layout and furnishing level to generate a ready-to-walk Singapore inventory list covering rooms, keys, condo access cards, aircon servicing stickers, and SP Group meters. Edit inline, copy for WhatsApp, or print to PDF.
        </p>
      </header>

      <HandoverChecklistTool />
    </div>
  )
}
