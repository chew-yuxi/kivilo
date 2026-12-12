import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { LandingHeader } from '../../components/landing-header'
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  StoreButtons,
} from '../../components/app-downloads'
import { AppQr } from '../../components/app-qr'
import { KiviloMark } from '../../components/kivilo-mark'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
} from '../../../src/lib/plan-limits'
import landing from '../landing.module.css'
import styles from './app-page.module.css'

// The link to share. A store URL previews as Apple's or Google's own card, which is only
// the app icon; this page previews as Kivilo's card and sends each phone to its store.
const title = 'Get Kivilo for iPhone and Android'
const description = `Virtual staging, signed handovers, and tenant repairs on iPhone and Android. ${FREE_ACTIVE_PROPERTIES} active properties free, unlimited HDR, and ${FREE_MONTHLY_STAGINGS} one-time trial staging credits.`
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title: `${title} | Kivilo`,
  description,
  alternates: { canonical: 'https://kivilo.app/app' },
  robots: { index: true, follow: true },
  itunes: { appId: '6821514302' },
  openGraph: {
    type: 'website',
    url: 'https://kivilo.app/app',
    siteName: 'Kivilo',
    locale: 'en_SG',
    title,
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'Kivilo virtual staging, signed handovers, and tenant repairs on iPhone and Android.',
      },
    ],
  },
  twitter: { card: 'summary_large_image', title, description, images: [socialImage] },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'MobileApplication',
  name: 'Kivilo: Handover & AI Staging',
  operatingSystem: 'iOS, Android',
  applicationCategory: 'BusinessApplication',
  downloadUrl: 'https://kivilo.app/app',
  installUrl: [APP_STORE_URL, GOOGLE_PLAY_URL],
  description,
  offers: [
    {
      '@type': 'Offer',
      name: 'Free',
      price: '0',
      priceCurrency: 'SGD',
      description: `${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} one-time trial staging credits, unlimited free HDR.`,
    },
    {
      '@type': 'Offer',
      name: 'Pro',
      price: String(PRO_PRICE_SGD_PER_SEAT),
      priceCurrency: 'SGD',
      description: `Unlimited active properties, ${PRO_MONTHLY_STAGINGS} monthly staging credits, 50 GB storage.`,
    },
  ],
}

export default function AppPage() {
  return (
    <div className={landing.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <LandingHeader>
        <Link className={landing.wordmark} href="/" aria-label="Kivilo home">
          <KiviloMark size={30} />
          <span>kivilo</span>
        </Link>
        <nav className={landing.navPill} aria-label="Main navigation">
          <Link href="/#how-it-works">Handovers</Link>
          <Link href="/virtual-staging">Virtual staging</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/tools">Tools</Link>
          <Link href="/compare">Compare</Link>
          <Link href="/guides">Guides</Link>
        </nav>
        <div className={landing.headerActions}>
          <Link className={landing.loginPill} href="https://my.kivilo.app/login">
            Log in
          </Link>
          <a className={landing.startPill} href="#download">
            Download app
          </a>
        </div>
      </LandingHeader>

      <nav className={landing.mobileNavBar} aria-label="Quick navigation">
        <Link href="/">Home</Link>
        <Link href="/#pricing">Pricing</Link>
        <Link href="/virtual-staging">Virtual staging</Link>
        <Link href="/tools">Tools</Link>
        <Link href="/guides">Guides</Link>
        <Link href="/compare">Compare</Link>
      </nav>

      <main className={styles.main}>
        <section id="download" className={styles.heroCard} aria-labelledby="get-kivilo-title">
          <span className={styles.badgeMark} aria-hidden="true">
            <KiviloMark size={48} />
          </span>
          <h1 id="get-kivilo-title" className={styles.title}>
            Get Kivilo on your phone
          </h1>
          <p className={styles.lead}>
            Virtual staging, signed handovers, and tenant repairs on iPhone and Android.
            <br />
            {FREE_ACTIVE_PROPERTIES} active properties free, unlimited HDR, {FREE_MONTHLY_STAGINGS} one-time trial staging credits.
          </p>

          <div className={styles.storeRow}>
            <StoreButtons dark campaign="kivilo_web_app_page" />
          </div>

          <div className={styles.qrBlock}>
            <AppQr size={108} />
            <div className={styles.qrCopy}>
              <strong>Scan to install on your phone</strong>
              <span>Point your iPhone or Android camera to open Kivilo in your store.</span>
            </div>
          </div>

          <div className={styles.previewGrid}>
            <figure className={styles.previewTile}>
              <Image
                src="/guides/handover-check-in-out.jpg"
                alt="Kivilo mobile app room check-in and check-out walkthrough screen."
                width={1200}
                height={760}
                sizes="(max-width: 900px) 92vw, 340px"
                loading="eager"
                unoptimized
              />
              <figcaption>
                <strong>Signed check-in &amp; check-out</strong>
                <span>Offline queue, SHA-256 PDF</span>
              </figcaption>
            </figure>

            <figure className={styles.previewTile}>
              <Image
                src="/guides/repairs-deposits.jpg"
                alt="Kivilo mobile app unit maintenance log and S$200 minor-repair cap settings."
                width={1200}
                height={760}
                sizes="(max-width: 900px) 92vw, 340px"
                loading="eager"
                unoptimized
              />
              <figcaption>
                <strong>Mediated tenant repairs</strong>
                <span>S$200 cap, full repair log</span>
              </figcaption>
            </figure>

            <figure className={styles.previewTile}>
              <Image
                src="/staging/living-after.jpg"
                alt="Virtually staged Singapore condominium living room."
                width={960}
                height={720}
                sizes="(max-width: 900px) 92vw, 340px"
                loading="eager"
                unoptimized
              />
              <figcaption>
                <strong>Batch virtual staging</strong>
                <span>Windows locked, 30 photos</span>
              </figcaption>
            </figure>
          </div>

          <p className={styles.browser}>
            Landlords and tenants join free in the same app with their invited email, or sign from
            their emailed link without installing. Agent on desktop?{' '}
            <Link href="https://my.kivilo.app/login">Log in on web</Link>
          </p>
        </section>
      </main>
    </div>
  )
}
