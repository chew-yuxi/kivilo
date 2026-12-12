import type { Metadata } from 'next'
import Link from 'next/link'
import { AGENT_TOOLS, TOOLS_UPDATED } from '../../../../content/tools'
import { CeaDisclosureTool } from '../../../../components/tools/cea-disclosure-tool'
import styles from '../tools.module.css'

const canonical = 'https://kivilo.app/tools/cea-staging-disclosure'
const title = 'CEA Virtual Staging Disclosure & Listing Copy Helper (Singapore) | Kivilo'
const description =
  'Generate CEA-aligned virtual staging disclosure footers and portal listing captions for PropertyGuru, 99.co, and EdgeProp or WhatsApp across virtual furniture, decluttering, and twilight sky enhancements.'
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
        alt: 'CEA Virtual Staging Disclosure and Listing Copy Helper for Singapore portals by Kivilo.',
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
        alt: 'CEA Virtual Staging Disclosure and Listing Copy Helper for Singapore portals by Kivilo.',
      },
    ],
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: 'CEA Virtual Staging Disclosure & Listing Copy Helper',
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
      '@type': 'HowTo',
      name: 'How to write a CEA-aligned virtual staging disclosure for Singapore property portals',
      description: 'Generate an accurate virtual staging disclosure footer and listing caption for PropertyGuru, 99.co, EdgeProp, or WhatsApp in four steps.',
      step: [
        {
          '@type': 'HowToStep',
          position: 1,
          name: 'Select the target portal or channel',
          text: 'Choose PropertyGuru, 99.co, or EdgeProp / WhatsApp so the caption structure matches how buyers and tenants scan that channel.',
        },
        {
          '@type': 'HowToStep',
          position: 2,
          name: 'Choose the exact virtual staging scope',
          text: 'Pick whether the listing uses virtual furniture, declutter and restyle, or twilight sky enhancement so the disclosure states accurately what was edited.',
        },
        {
          '@type': 'HowToStep',
          position: 3,
          name: 'Add unit highlights and CEA registration details',
          text: 'Enter factual unit details, your name, CEA registration number, and agency licence, and confirm that unedited actual-condition photos are available.',
        },
        {
          '@type': 'HowToStep',
          position: 4,
          name: 'Copy or share with labeled and unedited photos',
          text: 'Copy the generated caption or share directly to WhatsApp, pair staged images with clear "Virtually staged" labels, and include unedited originals in the listing gallery.',
        },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://kivilo.app/tools' },
        { '@type': 'ListItem', position: 3, name: 'CEA Virtual Staging Disclosure & Listing Copy Helper', item: canonical },
      ],
    },
  ],
}

export default function CeaStagingDisclosurePage() {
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
        <span aria-current="page">CEA staging disclosure</span>
      </nav>

      <nav aria-label="Agent utility tools" className={styles.toolRail}>
        {AGENT_TOOLS.map((tool) => {
          const active = tool.slug === 'cea-staging-disclosure'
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
        <p className={styles.eyebrow}>Tool 03: CEA virtual staging compliance</p>
        <h1>CEA Virtual Staging Disclosure &amp; Listing Copy Helper</h1>
        <p className={styles.lead}>
          Choose your portal and staging scope to generate a clean, CEA-aligned virtual staging disclosure footer and listing caption ready to paste into PropertyGuru, 99.co, EdgeProp, or WhatsApp.
        </p>
      </header>

      <CeaDisclosureTool />
    </div>
  )
}
