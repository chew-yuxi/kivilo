import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { LandingHeader } from '../components/landing-header'
import { ScrollScene } from '../components/scroll-scene'
import { AnimatedDoorMark } from '../components/animated-door'
import { FeatureCarousel } from '../components/feature-carousel'
import { MotionCard } from '../components/motion-card'
import { LandingWalkthrough } from '../components/landing-walkthrough'
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  StoreButtons,
} from '../components/app-downloads'
import { HeroStoreActions } from '../components/hero-store-actions'
import { AppInstallTrigger } from '../components/app-install-drawer'
import { AppQr } from '../components/app-qr'
import { AppShowcase } from '../components/app-showcase'
import { KiviloMark } from '../components/kivilo-mark'
import { ArrowRightIcon, PlusIcon } from '../components/icons'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  FREE_DAILY_LISTING_COPIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
} from '../../src/lib/plan-limits'
import styles from './landing.module.css'

const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
const unitPack = STAGING_CREDIT_PACKS.CREDITS_25
const proCreditRate = (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)

const title = 'Rental Handovers, Repairs & Virtual Staging for Agents | Kivilo'
const description = `Close the lease and let Kivilo handle the rest. Virtual staging, signed check-in and check-out reports, and mediated tenant repairs for Singapore rental agents. Free for up to ${FREE_ACTIVE_PROPERTIES} active properties.`
const socialTitle = 'Close the lease. Let Kivilo run the rest. | Kivilo'
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: 'https://kivilo.app' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: 'https://kivilo.app',
    siteName: 'Kivilo',
    locale: 'en_SG',
    title: socialTitle,
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'Kivilo virtual staging, signed handovers, and tenant repairs for Singapore rental agents.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: socialTitle,
    description,
    images: [socialImage],
  },
}

type LandingFaq = {
  question: string
  answer: string
  figure?: {
    src: string
    alt: string
    caption: string
    width?: number
    height?: number
  }
}

const faqs: LandingFaq[] = [
  {
    question: 'How does Kivilo cut post-TA admin?',
    answer:
      'Defect logs, repair photos, agreed minor-repair caps, and landlord or tenant cost approvals stay in one shared record with you as mediator.',
    figure: {
      src: '/guides/repairs-deposits.jpg',
      alt: 'Kivilo Maintenance log and minor repair cap settings inside a property record.',
      caption: 'Documented repair requests, appliance fault counts, and agreed minor-repair caps.',
    },
  },
  {
    question: 'Do landlords or tenants pay or install an app?',
    answer:
      'No. Landlords and tenants join free forever and sign on your phone or from any browser with a 6-digit email code.',
  },
  {
    question: 'How does virtual staging work?',
    answer: `Instant HDR lighting polish is free and unlimited. Free accounts include ${FREE_MONTHLY_STAGINGS} one-time trial staging credits, pay-as-you-go Credit Packs start at S$${starterPack.priceSgd} (${starterPack.credits} credits, never expire), and Pro (S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) includes ${PRO_MONTHLY_STAGINGS} credits a month across 6 styles with 30-photo Drop & Go batches.`,
    figure: {
      src: '/guides/marketing-virtual-staging.jpg',
      alt: 'Before and staged bedroom comparison beside Kivilo Marketing campaign metrics.',
      caption: 'True-scale virtual staging and listing campaign tracking inside the Marketing tab.',
    },
  },
  {
    question: 'Are windows and room proportions kept accurate for CEA?',
    answer:
      'Yes. Windows, walls, and aircon units stay locked in position, an automated check retries or refunds moved openings, and originals stay grouped beside optional labeled exports.',
  },
  {
    question: 'What happens if the unit has poor reception?',
    answer:
      'Photos save straight to your phone queue first and upload automatically when reception returns.',
    figure: {
      src: '/guides/offline-uploads.jpg',
      alt: 'Kivilo room capture screen showing queued offline photo and signal retry status.',
      caption: 'Captures saved offline remain queued on your phone until reception returns.',
    },
  },
  {
    question: 'Who can view working records and reports?',
    answer:
      'Working tenancies stay private to the lead agent, invited collaborators, and active team managers. Public report links can be revoked anytime.',
    figure: {
      src: '/guides/teams-sharing-bin.jpg',
      alt: 'Kivilo account team switcher and property change log.',
      caption: 'Workspace sharing, property audit history, and 30-day draft restore keep records controlled.',
    },
  },
]

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://kivilo.app/#organization',
      name: 'Kivilo',
      url: 'https://kivilo.app',
      logo: 'https://kivilo.app/icon-512.png',
      sameAs: [
        'https://apps.apple.com/sg/app/kivilo/id6821514302',
        'https://play.google.com/store/apps/details?id=one.kivilo.kivilo',
      ],
      parentOrganization: { '@type': 'Organization', name: 'NotTooSweetLabs Pte. Ltd.' },
    },
    {
      '@type': 'WebSite',
      '@id': 'https://kivilo.app/#website',
      name: 'Kivilo',
      url: 'https://kivilo.app',
      inLanguage: 'en-SG',
      publisher: { '@id': 'https://kivilo.app/#organization' },
    },
    {
      '@type': 'SoftwareApplication',
      name: 'Kivilo',
      url: 'https://kivilo.app',
      downloadUrl: 'https://kivilo.app/app',
      installUrl: [APP_STORE_URL, GOOGLE_PLAY_URL],
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'iOS, Android, Web',
      description,
      featureList: [
        'Documented tenancy maintenance tracking and contractor repair logs with before and after photos',
        'Structured landlord and tenant cost-sharing proposals with the agent as mediator and agreed minor-repair caps',
        'Move-in defect notices, tenancy document vault, and check-out deposit statements',
        'Human-written room-by-room property inventories with photo markup and offline-first capture queue',
        'Multi-level floor plan upload and iPhone LiDAR scanning',
        'Landlord and tenant signatures with SHA-256 PDF verification',
        'Drop & Go batch virtual staging up to 30 photos at once with automated window lock verification',
        'Unlimited free HDR lighting polish and verified nearby landmark listing copy',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Free',
          price: '0',
          priceCurrency: 'SGD',
          description: `${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} one-time trial virtual staging credits, unlimited free HDR, ${FREE_DAILY_LISTING_COPIES} verified listing copies/day, ${FREE_CLIENT_CHECKS} CEA client checks, 1 GB storage.`,
        },
        {
          '@type': 'Offer',
          name: 'Starter Pack',
          price: String(starterPack.priceSgd),
          priceCurrency: 'SGD',
          description: `${starterPack.credits} pay-as-you-go virtual staging credits (S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo), no subscription, never expire.`,
        },
        {
          '@type': 'Offer',
          name: 'Unit Pack',
          price: String(unitPack.priceSgd),
          priceCurrency: 'SGD',
          description: `${unitPack.credits} pay-as-you-go virtual staging credits (S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo), no subscription, never expire.`,
        },
        {
          '@type': 'Offer',
          name: 'Pro',
          price: String(PRO_PRICE_SGD_PER_SEAT),
          priceCurrency: 'SGD',
          description: `S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/yr): unlimited active properties, ${PRO_MONTHLY_STAGINGS} monthly AI staging credits, 60-second room videos, unlimited verified listing copy and CEA client checks, 50 GB storage per seat, Teams billed on web.`,
        },
      ],
      publisher: { '@id': 'https://kivilo.app/#organization' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    },
  ],
}

// Public, static and session-free. All examples are illustrative, never tenancy data.
export default function LandingPage() {
  return (
    <ScrollScene className={styles.page}>
      <link
        rel="preload"
        as="image"
        href="/videos/hero-tenancy-poster.webp?v=20261207-opt"
        fetchPriority="high"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <a href="#main" className={styles.skipLink}>
        Skip to content
      </a>

      <LandingHeader>
        <Link className={styles.wordmark} href="/" aria-label="Kivilo home">
          <KiviloMark size={30} />
          <span>kivilo</span>
        </Link>
        <nav className={styles.navPill} aria-label="Main navigation">
          <a href="#whole-tenancy">Repairs</a>
          <a href="#how-it-works">Handovers &amp; staging</a>
          <a href="#pricing">Pricing</a>
          <Link href="/tools">Tools</Link>
          <Link href="/guides">Guides</Link>
          <Link href="/virtual-staging">Virtual staging</Link>
        </nav>
        <div className={styles.headerActions}>
          <Link className={styles.loginPill} href="https://my.kivilo.app/login">
            Log in
          </Link>
          <AppInstallTrigger className={styles.startPill}>
            Get the app
          </AppInstallTrigger>
        </div>
      </LandingHeader>

      <nav className={styles.mobileNavBar} aria-label="Quick sections">
        <a href="#pricing">Pricing</a>
        <Link href="/virtual-staging">Virtual staging</Link>
        <Link href="/tools">Tools</Link>
        <a href="#how-it-works">Handovers</a>
        <a href="#whole-tenancy">Repairs</a>
        <Link href="/guides">Guides</Link>
      </nav>

      <main id="main">
        <section className={styles.heroOuter} aria-labelledby="hero-title">
          <div className={styles.heroCanvas}>
            <div className={styles.heroMedia} data-hero-surface="true" data-dark-surface="true">
              <video
                className={styles.heroVideo}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                poster="/videos/hero-tenancy-poster.webp?v=20261207-opt"
                aria-hidden="true"
              >
                <source
                  src="/videos/hero-tenancy-av1.mp4?v=20261207-opt"
                  type='video/mp4; codecs="av01.0.08M.08"'
                />
                <source src="/videos/hero-tenancy.webm?v=20261207-opt" type="video/webm" />
                <source src="/videos/hero-tenancy.mp4?v=20261207-opt" type="video/mp4" />
              </video>
              <div className={styles.heroScrim} aria-hidden="true" />
            </div>
            <div className={styles.heroContent}>
              <h1 id="hero-title">
                Close the lease.
                <br />
                Let Kivilo run the rest.
              </h1>
              <p className={styles.heroLead}>
                Virtual staging, signed handovers, and tenant repairs in one calm record.
              </p>
              <HeroStoreActions />
              <p className={styles.heroPlatformNote}>
                Free for {FREE_ACTIVE_PROPERTIES} properties and {FREE_MONTHLY_STAGINGS} one-time trial staging credits
                <span className={styles.heroPlatformDesktop}>
                  {' '}on web, iPhone, and Android. <AppInstallTrigger>Scan QR code</AppInstallTrigger>
                </span>
                <span className={styles.heroPlatformMobile}>.</span>
              </p>
            </div>
          </div>
        </section>

        <section id="whole-tenancy" className={styles.chapter} aria-labelledby="tenancy-title">
          <div className={styles.chapterStage} data-chapter-stage="repairs">
            <div className={styles.chapterHeader}>
              <h2 id="tenancy-title">
                Repairs that
                <br />
                <AnimatedDoorMark size={74} mode="swing" /> settle themselves.
              </h2>
            </div>
          </div>

          <FeatureCarousel
            tag="Repairs"
            ariaLabel="Documented maintenance and mediated landlord tenant communication"
            icon={
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
            }
          >
            <MotionCard
              title="Tenant logs it. Landlord approves."
              slug="repairs-mediation"
              bg="#16141C"
              ink="light"
            />
            <MotionCard
              title="S$200 repair cap, split cleanly."
              slug="repairs-cap"
              bg="#ECEAE3"
              ink="dark"
            />
            <MotionCard
              title="Every unit's repair history, logged."
              slug="repairs-log"
              bg="#F9DCEB"
              ink="dark"
            />
            <MotionCard
              title="Spot repeat appliance breakdowns fast."
              slug="repairs-appliances"
              bg="#261729"
              ink="light"
            />
          </FeatureCarousel>
        </section>

        <section id="how-it-works" className={styles.chapter} aria-labelledby="how-title">
          <div className={styles.chapterStage} data-chapter-stage="handovers">
            <div className={styles.chapterHeader}>
              <h2 id="how-title">
                Stage the unit.
                <br />
                <AnimatedDoorMark size={74} mode="unlock" /> Sign the handover.
              </h2>
              <div className={styles.chapterActionRow}>
                <Link href="/virtual-staging" className={styles.seeMorePill}>
                  Explore virtual staging
                </Link>
              </div>
            </div>
          </div>

          <FeatureCarousel
            tag="Handovers & staging"
            ariaLabel="Handover photo markup, multi-level floor plans, and batch virtual staging"
            icon={
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="4" y="4" width="16" height="16" rx="4" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            }
          >
            <MotionCard
              title="Mark the scuff. Keep the original."
              slug="handover-markup"
              bg="#16141C"
              ink="light"
            />
            <MotionCard
              title="Clean floor plans. PDF or LiDAR."
              slug="handover-floorplan"
              bg="#FADCEB"
              ink="dark"
              version="20261207-floorplan"
            />
            <MotionCard
              id="virtual-staging"
              title="Stage messy rooms. Windows locked."
              slug="staging-wipe"
              bg="#16141C"
              ink="light"
            />
            <MotionCard
              title="Drop 30 photos. Free HDR included."
              slug="staging-batch"
              bg="#18141E"
              ink="light"
            />
          </FeatureCarousel>

          <div className={styles.walkthroughIntro}>
            <h3>Try live photo markup.</h3>
          </div>

          <LandingWalkthrough />
        </section>

        <section
          id="trust"
          className={styles.chapterDark}
          data-dark-surface="true"
          aria-labelledby="trust-title"
        >
          <div className={styles.chapterStage} data-chapter-stage="trust">
            <div className={styles.chapterHeader}>
              <h2 id="trust-title">
                Check-out proof.
                <br />
                <AnimatedDoorMark size={74} mode="seal" /> Zero arguments.
              </h2>
              <a
                href="https://my.kivilo.app/verify"
                className={`${styles.seeMorePill} ${styles.seeMorePillDark}`}
              >
                Verify any PDF
              </a>
            </div>
          </div>

          <FeatureCarousel
            dark
            tag="Check-out & proof"
            ariaLabel="Check-out comparison, SHA-256 verification, offline capture, and renewal continuity"
            icon={
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="4" y="11" width="16" height="9" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            }
          >
            <MotionCard
              id="check-out"
              title="Move-in vs check-out, side by side."
              slug="handover-baseline"
              bg="#F3F0E8"
              ink="dark"
            />
            <MotionCard
              title="Frozen at send. SHA-256 verified."
              slug="trust-sha256"
              bg="#FFFDF7"
              ink="dark"
              version="20261207-sha256"
            />
            <MotionCard
              title="No lift signal? Nothing gets lost."
              slug="trust-offline"
              bg="#FCF9BE"
              ink="dark"
            />
            <MotionCard
              title="Every renewal stays on one record."
              slug="trust-timeline"
              bg="#2A192D"
              ink="light"
            />
          </FeatureCarousel>
        </section>

        <section id="mobile-app" className={styles.appShowcaseBand} aria-labelledby="app-showcase-title">
          <div className={styles.appShowcaseGrid}>
            <div className={styles.appShowcaseCopy}>
              <span className={styles.appEyebrow}>iPhone &amp; Android app</span>
              <h2 id="app-showcase-title">Built for the unit walk-through.</h2>
              <p className={styles.appShowcaseLead}>
                Capture rooms offline in lift lobbies, scan multi-level floor plans with iPhone LiDAR, batch-stage 30 photos, and collect signatures on your phone.
              </p>
              <div className={styles.appShowcaseStores}>
                <StoreButtons campaign="kivilo_web_showcase" />
              </div>
              <div className={styles.appQrCard}>
                <AppQr size={88} />
                <div>
                  <strong>Scan to install</strong>
                  <span>Point your phone camera to open the right store.</span>
                </div>
              </div>
            </div>

            <div className={styles.appShowcaseVisual}>
              <AppShowcase />
            </div>
          </div>
        </section>

        <section id="pricing" className={styles.pricingBand} aria-labelledby="pricing-title">
          <div className={styles.pricingIntro}>
            <h2 id="pricing-title">Simple pricing in SGD.</h2>
            <p>Start free. Landlords and tenants never pay.</p>
          </div>

          <div className={styles.pricingGrid}>
            <article className={styles.planCard}>
              <h3 className={styles.planName}>Free</h3>
              <p className={styles.planPrice}>
                S$0 <span>forever</span>
              </p>
              <p className={styles.planTagline}>Real tenancies, signed PDFs, no card needed.</p>
              <ul className={styles.planFeatures}>
                <li>{FREE_ACTIVE_PROPERTIES} active properties</li>
                <li>{FREE_MONTHLY_STAGINGS} one-time trial staging credits (try 2K HD or a 3-room batch)</li>
                <li>Unlimited free HDR lighting polish</li>
                <li>{FREE_DAILY_LISTING_COPIES} verified listing copies/day &amp; {FREE_CLIENT_CHECKS} CEA client checks</li>
                <li>1 GB storage &amp; offline photo queue</li>
              </ul>
              <a href="https://my.kivilo.app/login" className={styles.secondaryButton}>
                Start free on web
              </a>
              <p className={styles.planSubLink}>
                Also on iPhone &amp; Android. <AppInstallTrigger>Get the mobile app</AppInstallTrigger>
              </p>
            </article>

            <article className={`${styles.planCard} ${styles.planPro}`}>
              <div className={styles.planHeadRow}>
                <h3 className={styles.planName}>Pro</h3>
                <span className={styles.proBadge}>Most popular</span>
              </div>
              <p className={styles.planPrice}>
                S${PRO_PRICE_SGD_PER_SEAT} <span>/ month per seat</span>
              </p>
              <p className={styles.planAnnualNote}>
                Or S${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo billed yearly (S${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/seat/year)
              </p>
              <p className={styles.planTagline}>Everything for an active rental and staging portfolio.</p>
              <ul className={styles.planFeatures}>
                <li>Unlimited active properties &amp; renewals</li>
                <li>
                  <strong>{PRO_MONTHLY_STAGINGS} monthly staging credits</strong> (S${proCreditRate}{' '}
                  each; 1 credit Standard, 2 credits 2K HD)
                </li>
                <li>30-photo Drop &amp; Go batches &amp; 60-second room walkthrough videos</li>
                <li>Unlimited verified listing copy &amp; CEA client checks</li>
                <li>50 GB storage per seat &amp; Teams billed on web</li>
              </ul>
              <a href="https://my.kivilo.app/account" className={styles.primaryButton}>
                Start Pro on web
              </a>
              <p className={`${styles.planSubLink} ${styles.planSubLinkDark}`}>
                Works on web, iPhone &amp; Android. <AppInstallTrigger>Get the mobile app</AppInstallTrigger>
              </p>
            </article>
          </div>

          <aside className={styles.creditPackStrip} aria-label="Pay-as-you-go staging credit packs">
            <div className={styles.creditPackCopy}>
              <h3>Need virtual staging without a subscription?</h3>
              <p>
                {starterPack.name}: {starterPack.credits} credits for S${starterPack.priceSgd} (S$
                {starterPack.pricePerCreditSgd.toFixed(2)}/photo) or {unitPack.name}:{' '}
                {unitPack.credits} credits for S${unitPack.priceSgd} (S$
                {unitPack.pricePerCreditSgd.toFixed(2)}/photo), never expire. Pro gives{' '}
                {PRO_MONTHLY_STAGINGS} credits/mo plus unlimited properties for the same S$
                {PRO_PRICE_SGD_PER_SEAT}.
              </p>
            </div>
            <a href="https://my.kivilo.app/account" className={styles.creditPackBtn}>
              Buy credit pack on web
            </a>
          </aside>

          <p className={styles.pricingCompareNote}>
            Comparing per-photo staging cost? Read{' '}
            <Link href="/virtual-staging#pricing">the full pricing breakdown</Link> or{' '}
            <Link href="/compare/kivilo-vs-boxbrownie">Kivilo vs BoxBrownie</Link>.
          </p>
          <p className={styles.pricingTaxNote}>
            All prices in SGD, GST included. PayNow and Card for credit packs; Card, Apple Pay, and Google Pay for Pro subscriptions.
          </p>
        </section>

        <section id="questions" className={styles.faq} aria-labelledby="faq-title">
          <div>
            <h2 id="faq-title">Good questions.</h2>
            <p>
              Still have one? <Link href="https://my.kivilo.app/support">Let’s talk</Link>
            </p>
          </div>
          <div className={styles.faqList}>
            {faqs.map(({ question, answer, figure }) => (
              <details key={question} name="landing-faq">
                <summary>
                  {question}
                  <span aria-hidden="true">
                    <PlusIcon size={20} />
                  </span>
                </summary>
                <p>{answer}</p>
                {figure && (
                  <figure className={styles.faqFigure}>
                    <Image
                      src={figure.src}
                      alt={figure.alt}
                      width={figure.width ?? 1200}
                      height={figure.height ?? 760}
                      sizes="(max-width: 700px) 92vw, 620px"
                      unoptimized
                    />
                    <figcaption>{figure.caption}</figcaption>
                  </figure>
                )}
              </details>
            ))}
          </div>
        </section>

        <section className={styles.resources} aria-labelledby="resources-title">
          <div>
            <h2 id="resources-title">Guides &amp; comparisons.</h2>
          </div>
          <nav aria-label="Staging and inspection guides">
            <Link href="/guides/rental-handover-checklist-singapore">
              Singapore rental handover checklist <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
            <Link href="/virtual-staging">
              Kivilo Virtual Staging &amp; Drop &amp; Go <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
            <Link href="/compare/kivilo-vs-virtual-staging-ai">
              Kivilo vs Virtual Staging AI <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
            <Link href="/compare/kivilo-vs-boxbrownie">
              Kivilo vs BoxBrownie <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
            <Link href="/guides/cea-virtual-staging-rules-singapore">
              CEA virtual staging rules in Singapore <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
            <Link href="/tools">
              Free Singapore agent tools (checklist, fair wear &amp; CEA copy) <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
            <Link href="/compare">
              Compare all staging &amp; inspection apps <span aria-hidden="true"><ArrowRightIcon /></span>
            </Link>
          </nav>
        </section>

        <section
          id="get-started"
          className={styles.closingRose}
          data-rose-surface="true"
          aria-labelledby="start-title"
        >
          <div className={styles.closingInner}>
            <h2 id="start-title">
              Your rentals,
              <br />
              finally <AnimatedDoorMark size={74} variant="white" mode="swing" /> calm.
            </h2>
            <div className={styles.closingActions}>
              <a href="https://my.kivilo.app/login" className={styles.closingWhiteBtn}>
                Start free on web
              </a>
              <StoreButtons campaign="kivilo_web_closing" />
            </div>
          </div>

          <footer className={styles.footerShell}>
            <div className={styles.footerTop}>
              <div>
                <Link className={styles.footerWordmark} href="/" aria-label="Kivilo home">
                  <KiviloMark size={30} />
                  <span>kivilo</span>
                </Link>
                <p>
                  Property condition records and virtual staging for Singapore agents.
                </p>
                <p className={styles.footerEmail}>
                  <a href="mailto:support@kivilo.app">support@kivilo.app</a>
                </p>
              </div>
              <nav aria-label="Footer navigation">
                <Link href="/virtual-staging">Virtual staging</Link>
                <Link href="/tools">Tools</Link>
                <Link href="/compare">Compare</Link>
                <Link href="/guides">Guides</Link>
                <Link href="/product">Product facts</Link>
                <AppInstallTrigger>Get the app</AppInstallTrigger>
                <Link href="https://my.kivilo.app/support">Support</Link>
                <Link href="https://my.kivilo.app/verify">Verify a report</Link>
                <Link href="https://my.kivilo.app/privacy">Privacy</Link>
                <Link href="https://my.kivilo.app/terms">Terms</Link>
                <Link href="https://my.kivilo.app/delete-account">Delete account</Link>
              </nav>
            </div>
            <div className={styles.footerBottom}>
              <span>© {new Date().getFullYear()} Kivilo</span>
              <span>Made in Singapore. Built for property agents.</span>
            </div>
          </footer>
        </section>
      </main>
    </ScrollScene>
  )
}
