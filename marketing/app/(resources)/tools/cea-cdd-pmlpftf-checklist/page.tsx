import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../../../../content/tools'
import { CeaCddChecklistTool } from '../../../../components/tools/cea-cdd-checklist-tool'
import styles from '../tools.module.css'

const canonical = 'https://kivilo.app/tools/cea-cdd-pmlpftf-checklist'
const title = 'Singapore CEA Forms, PMLPFTF CDD & Annex A Readiness Checker (2025/2026) | Kivilo'
const description =
  'Free interactive Singapore CEA compliance checker: find the exact Prescribed Estate Agency Agreement (Forms 1 to 8), June 2025 PMLPFTF CDD or UCPDD forms (A1 to D, U1 to U6), and Annex A foreign pass checks for your property deal.'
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
        alt: 'Singapore CEA Forms, June 2025 PMLPFTF CDD and Annex A Readiness Checker by Kivilo.',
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
      name: 'Singapore CEA Forms, PMLPFTF CDD & Annex A Readiness Checker',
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
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://kivilo.app/tools' },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'CEA Forms & PMLPFTF CDD Checker',
          item: canonical,
        },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Which CEA PMLPFTF forms do Singapore agents need for clients vs unrepresented counterparties?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Under CEA PMLPFTF rules effective 30 June 2025, agents use Form A1 (Individual) or Form A2 (Entity) plus Form B (Screening & Risk Assessment) and Form C (Enhanced CDD, where triggered) for clients. For unrepresented counterparties, agents use Form U1 (Individual) or Form U2 (Entity) plus Form U5 (Screening & Risk Assessment) and Form U6 (Enhanced UCPDD, where triggered).',
          },
        },
        {
          '@type': 'Question',
          name: 'How long must Singapore estate agents keep signed CEA CDD and UCPDD records?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Under Regulation 14 of the Estate Agents (Prevention of Money Laundering, Proliferation Financing and Terrorism Financing) Regulations 2021, estate agents must retain CDD and UCPDD records, particulars forms, and screening evidence for at least 5 years.',
          },
        },
        {
          '@type': 'Question',
          name: 'When is CEA Annex A required for a Singapore rental?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'CEA Annex A (Checklist for Rental of Residential Property to Foreigners) is used when renting residential premises to foreign tenants or occupiers so landlords and agents verify original passports and valid immigration or work passes via ICA iEnquiry, FileSG Verify, and MOM SGWorkPass under the Immigration Act 1959 and Women’s Charter 1961.',
          },
        },
      ],
    },
  ],
}

export default function CeaCddChecklistPage() {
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
        <span aria-current="page">CEA &amp; CDD checker</span>
      </nav>

      <nav aria-label="Agent utility tools" className={styles.toolRail}>
        {AGENT_TOOLS.map((tool) => {
          const active = tool.slug === 'cea-cdd-pmlpftf-checklist'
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
        <p className={styles.eyebrow}>Tool 05: Singapore CEA Compliance &amp; PMLPFTF</p>
        <h1>Singapore CEA Forms, PMLPFTF CDD &amp; Annex A Readiness Checker</h1>
        <p className={styles.lead}>
          Select your deal type, party relationship, and risk triggers to see the exact CEA Prescribed Estate Agency Agreement (Forms 1 to 8), June 2025 PMLPFTF CDD or UCPDD forms (A1 to D, U1 to U6), and Annex A pass verification steps, then copy straight into WhatsApp.
        </p>
      </header>

      <CeaCddChecklistTool />
    </div>
  )
}
