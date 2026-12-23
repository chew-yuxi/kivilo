import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../../../content/tools'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
} from '../../../../src/lib/plan-limits'
import styles from './tools.module.css'

const title = 'Free Property Agent Tools for Singapore & Malaysia | CEA, Handover & Stamp Duty | Kivilo'
const description =
  'Free browser tools for Singapore and Malaysia property agents with no login required: IRAS rental stamp duty calculator, CEA Forms & June 2025 PMLPFTF CDD checker, HDB and condo inventory checklist builder, 20-case fair wear checker, CEA staging copy helper, and Malaysia LHDN stamp duty calculator.'
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: 'https://kivilo.app/tools' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: 'https://kivilo.app/tools',
    siteName: 'Kivilo',
    locale: 'en_SG',
    title,
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'Free Singapore property agent tools for handovers, fair wear checks, and CEA staging disclosures by Kivilo.',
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
        alt: 'Free Singapore property agent tools for handovers, fair wear checks, and CEA staging disclosures by Kivilo.',
      },
    ],
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      name: 'Free Singapore & Malaysia Property Agent Tools',
      url: 'https://kivilo.app/tools',
      dateModified: TOOLS_UPDATED,
      description,
      inLanguage: 'en-SG',
      publisher: { '@id': 'https://kivilo.app/#organization' },
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: AGENT_TOOLS.map((tool, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: tool.name,
          url: `https://kivilo.app${tool.href}`,
        })),
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://kivilo.app/tools' },
      ],
    },
  ],
}

export default function ToolsHubPage() {
  return (
    <div className={styles.wrap}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />

      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Tools</span>
      </nav>

      <header className={styles.headerBlock}>
        <p className={styles.eyebrow}>Free property agent utilities</p>
        <h1>Practical handover, stamp duty, and listing tools. Zero sign-in wall.</h1>
        <p className={styles.lead}>
          Built for Singapore and Malaysia property agents handling check-ins, deposit check-outs, LHDN STAMPS math, and portal listings. Use every tool directly in your browser, copy clean text for WhatsApp or portals, or print to PDF.
        </p>
      </header>

      <div className={styles.hubGrid}>
        {AGENT_TOOLS.map((tool) => (
          <article key={tool.slug} className={styles.hubCard}>
            <div className={styles.hubCardTop}>
              <div className={styles.hubIndex} aria-hidden="true">{tool.index}</div>
              <div className={styles.hubMeta}>
                <span>{tool.category}</span>
                <span className={styles.hubStat}>{tool.statLabel}</span>
              </div>
            </div>
            <div className={styles.hubCardBody}>
              <h2>
                <Link href={tool.href}>{tool.name}</Link>
              </h2>
              <p>{tool.description}</p>
              <ul className={styles.hubHighlights}>
                {tool.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className={styles.hubAction}>
              <Link href={tool.href} className={styles.primaryBtn}>
                Open tool
              </Link>
            </div>
          </article>
        ))}
      </div>

      <section className={styles.ctaBanner} aria-labelledby="tools-kivilo-cta">
        <div>
          <h2 id="tools-kivilo-cta">Need timestamped photos, signatures, and window-locked staging?</h2>
          <p>
            Run signed check-in and check-out reports, track tenant repairs, and batch virtual staging in one workspace. Free for up to {FREE_ACTIVE_PROPERTIES} active properties with {FREE_MONTHLY_STAGINGS} one-time trial staging credits.
          </p>
        </div>
        <a href="https://my.kivilo.app/login" className={styles.primaryBtn}>
          Start free on web
        </a>
      </section>
    </div>
  )
}
