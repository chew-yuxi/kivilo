import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { LandingHeader } from '../../components/landing-header'
import { StoreButtons } from '../../components/app-downloads'
import { KiviloMark } from '../../components/kivilo-mark'
import { FREE_ACTIVE_PROPERTIES, FREE_MONTHLY_STAGINGS } from '../../../src/lib/plan-limits'
import landing from '../landing.module.css'
import styles from './app-page.module.css'

// The link to share. A store URL previews as Apple's or Google's own card, which is only
// the app icon; this page previews as Kivilo's card and sends each phone to its store.
const title = 'Get Kivilo for iPhone and Android'
const description = `Rental handovers and virtual staging on your phone. ${FREE_ACTIVE_PROPERTIES} active properties free, unlimited HDR, and ${FREE_MONTHLY_STAGINGS} free staging credit.`
const socialImage = '/opengraph-image.png?v=20261206-staging'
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
    images: [{ url: socialImage, width: 1200, height: 630, alt: 'Kivilo rental handovers and virtual staging.' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: [socialImage] },
}

export default function AppPage() {
  return (
    <div className={landing.page}>
      <LandingHeader>
        <Link className={landing.wordmark} href="/" aria-label="Kivilo home">
          <KiviloMark size={30} />kivilo
        </Link>
        <nav className={landing.navPill} aria-label="Main navigation">
          <Link href="/#how-it-works">Handovers</Link>
          <Link href="/virtual-staging">Virtual staging</Link>
          <Link href="/compare">Compare</Link>
          <Link href="/guides">Guides</Link>
        </nav>
        <div className={landing.headerActions}>
          <Link className={landing.loginPill} href="https://my.kivilo.app/login">Log in</Link>
          <Link className={landing.startPill} href="https://my.kivilo.app/inspections" prefetch={false}>Start free</Link>
        </div>
      </LandingHeader>

      <main className={styles.main}>
        <section className={styles.heroCard} aria-labelledby="get-kivilo-title">
          <span className={styles.badgeMark} aria-hidden="true">
            <KiviloMark size={48} />
          </span>
          <h1 id="get-kivilo-title" className={styles.title}>Get Kivilo</h1>
          <p className={styles.lead}>
            Rental handovers and virtual staging on your phone.<br />
            {FREE_ACTIVE_PROPERTIES} active properties free, unlimited HDR, {FREE_MONTHLY_STAGINGS} free staging credit.
          </p>
          <StoreButtons dark />
          <div className={styles.previewDuo}>
            <figure className={styles.previewTile}>
              <Image
                src="/art/sideboard-inspect.jpg"
                alt="Singapore condo sideboard photographed for condition inspection."
                width={1500}
                height={1000}
                sizes="(max-width: 700px) 92vw, 420px"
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
                src="/staging/living-after.jpg"
                alt="Virtually staged Singapore condominium living room."
                width={960}
                height={720}
                sizes="(max-width: 700px) 92vw, 420px"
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
            No app? <Link href="https://my.kivilo.app/inspections" prefetch={false}>Start free in your browser</Link>
          </p>
        </section>
      </main>
    </div>
  )
}
