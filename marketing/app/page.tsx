import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { LandingHeader } from '../components/landing-header'
import { ScrollScene } from '../components/scroll-scene'
import { AnimatedDoorMark } from '../components/animated-door'
import { FeatureCarousel } from '../components/feature-carousel'
import { MotionCard } from '../components/motion-card'
import { LandingWalkthrough } from '../components/landing-walkthrough'
import { StoreButtons } from '../components/app-downloads'
import { KiviloMark } from '../components/kivilo-mark'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MARKETING_ORIGINALS_PER_PROPERTY,
  FREE_MONTHLY_STAGINGS,
  PRO_MARKETING_ORIGINALS_PER_PROPERTY,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
} from '../../src/lib/plan-limits'
import styles from './landing.module.css'

const title = 'Post-TA Repairs, Mediated Comms & Rental Handovers for Agents | Kivilo'
const description = `The TA is just day one. Kivilo helps Singapore rental agents cut post-handover WhatsApp relay with documented repairs, S$200 minor-repair caps, signed check-in and check-out reports, and 30-photo virtual staging. Free for up to ${FREE_ACTIVE_PROPERTIES} active properties.`
const socialTitle = 'The TA is just day one. Stop playing WhatsApp relay. | Kivilo'
const socialImage = '/opengraph-image.png?v=20261206-staging'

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
        alt: 'Kivilo documented tenancy maintenance, mediated comms, and signed handovers.',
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
    question: 'How does Kivilo reduce agent admin after the TA is signed?',
    answer:
      'Most tools stop after check-in, leaving agents stuck relaying WhatsApp photos and chasing quotes across 12 to 24 months of repairs. Kivilo keeps defect logs, repair photos, agreed minor-repair caps, and landlord or tenant cost approvals in one shared record with the agent as mediator.',
    figure: {
      src: '/guides/repairs-deposits.jpg',
      alt: 'Kivilo Maintenance log and minor repair cap settings inside a property record.',
      caption: 'Documented repair requests, appliance fault counts, and agreed minor-repair caps.',
    },
  },
  {
    question: 'Do my landlords or tenants have to pay or download an app?',
    answer:
      'No. Landlords and tenants join free forever. They can inspect and sign right on your phone at the handover, or sign from any browser using a 6-digit email code.',
  },
  {
    question: 'Does Kivilo include virtual staging for property listings?',
    answer: `Yes. HDR lighting polish is unlimited and free (0 credits). Free accounts include ${FREE_MONTHLY_STAGINGS} trial staging credit, and Pro (S$${PRO_PRICE_SGD_PER_SEAT}/mo) includes ${PRO_MONTHLY_STAGINGS} monthly credits across Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, and Blue Sky & Twilight.`,
    figure: {
      src: '/guides/marketing-virtual-staging.jpg',
      alt: 'Before and staged bedroom comparison beside Kivilo Marketing campaign metrics.',
      caption: 'True-scale virtual staging and listing campaign tracking inside the Marketing tab.',
    },
  },
  {
    question: 'How does Kivilo protect windows, room proportions, and CEA rules?',
    answer:
      'Prompts lock camera framing, walls, aircon units, and every window or sheer-curtained opening in pixel position at realistic Singapore scale. An automated architectural verifier compares each render against your original photo, triggers a stricter retry if any opening moved, and refunds credits automatically if both fail. Exports include optional "Virtually staged" labels and keep untouched originals grouped beside staged photos.',
  },
  {
    question: 'Can I stage an entire property shoot in one batch?',
    answer:
      'Yes. Drop & Go lets you queue up to 30 photos at once with mixed room styles. Auto room detection classifies each photo, Smart defaults stage living rooms and bedrooms, switch balconies to Blue Sky & Twilight, and skip kitchens or baths unless you pick Declutter Only.',
  },
  {
    question: 'What is Kivilo for rental handovers?',
    answer:
      'Kivilo connects room-by-room check-in inventories, marked photo evidence, interactive floor plans, landlord and tenant signatures, repair logs, supporting documents, and check-out deposit statements in one property record. Inspectors write every condition line themselves; AI is never used to invent inventories or judge damage.',
    figure: {
      src: '/guides/handover-check-in-out.jpg',
      alt: 'Kivilo check-in room inventory screen and check-out baseline comparison screen side by side.',
      caption: 'Room-by-room check-in inventory and check-out comparison inside the Kivilo app.',
    },
  },
  {
    question: 'Can I start for free?',
    answer: `Yes. The Free plan covers ${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} virtual staging trial credit, unlimited free HDR lighting polish, and 1 GB storage with no credit card required.`,
  },
  {
    question: 'Can I mark a photo as soon as I take it?',
    answer:
      'Yes. Circle damage, draw freehand, or point with an arrow while keeping the original photograph separate and uncropped. Annotations stay beside the inventory line in the app and exported PDF.',
    figure: {
      src: '/reports/report-inventory.webp',
      alt: 'Kivilo condition report page pairing written Living room notes with a marked close-up photo.',
      caption: 'Circles, arrows, and close-up notes sit right beside the matching line in the finished report.',
      width: 1191,
      height: 1684,
    },
  },
  {
    question: 'What happens if the unit has poor reception?',
    answer:
      'Inspection photos save to your device queue first and retry uploading automatically when signal returns. Keep the app and local data installed until queued uploads clear; sending reports, signatures, and virtual staging require connectivity.',
    figure: {
      src: '/guides/offline-uploads.jpg',
      alt: 'Kivilo room capture screen showing queued offline photo and signal retry status.',
      caption: 'Captures saved offline remain queued on your phone until reception returns.',
    },
  },
  {
    question: 'Who can see working records, floor plans, and deposit assessments?',
    answer:
      'Working tenancies stay private to the lead agent, explicit collaborators, and active team managers. Landlords and tenants view their own tenancy records and deposit statements. Public report links can be revoked anytime, and property pages are never indexed in public search.',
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
      inLanguage: 'en_SG',
      publisher: { '@id': 'https://kivilo.app/#organization' },
    },
    {
      '@type': 'SoftwareApplication',
      name: 'Kivilo',
      url: 'https://kivilo.app',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android, iOS',
      description,
      featureList: [
        'Documented tenancy maintenance tracking and contractor repair logs with before and after photos',
        'Structured landlord and tenant cost-sharing proposals with the agent as mediator and agreed minor-repair caps',
        'Move-in defect notices, tenancy document vault, and check-out deposit statements',
        'Human-written room-by-room property inventories with photo markup and offline-first capture queue',
        'Interactive floor plan upload and room pinning',
        'Landlord and tenant signatures with SHA-256 PDF verification',
        'Drop & Go batch virtual staging up to 30 photos at once with automated window lock verification',
        'Unlimited free HDR lighting polish and tracked portal listing links',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Free',
          price: '0',
          priceCurrency: 'SGD',
          description: `${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} free staging trial credit, unlimited free HDR, 1 GB storage.`,
        },
        {
          '@type': 'Offer',
          name: 'Pro',
          price: String(PRO_PRICE_SGD_PER_SEAT),
          priceCurrency: 'SGD',
          description: `S$${PRO_PRICE_SGD_PER_SEAT}/month per seat: unlimited active properties, ${PRO_MONTHLY_STAGINGS} monthly AI staging credits, unlimited free HDR, 50 GB storage per seat.`,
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
          <a href="#trust">Trust</a>
          <a href="#pricing">Pricing</a>
          <Link href="/guides">Guides</Link>
          <Link href="/virtual-staging">Virtual staging</Link>
        </nav>
        <div className={styles.headerActions}>
          <Link className={styles.loginPill} href="https://my.kivilo.app/login">
            Log in
          </Link>
          <Link
            className={styles.startPill}
            href="https://my.kivilo.app/inspections"
            prefetch={false}
          >
            Start free
          </Link>
        </div>
      </LandingHeader>

      <nav className={styles.mobileNavBar} aria-label="Quick sections">
        <a href="#whole-tenancy">Repairs</a>
        <a href="#how-it-works">Handovers</a>
        <a href="#virtual-staging">Staging</a>
        <a href="#trust">Trust</a>
        <a href="#pricing">Pricing</a>
        <Link href="/guides">Guides</Link>
      </nav>

      <main id="main">
        {/* Hero: Immediate gut-punch pain + 3-step roadmap */}
        <section className={styles.heroOuter} aria-labelledby="hero-title">
          <div className={styles.heroCanvas} data-hero-surface="true" data-dark-surface="true">
            <video
              className={styles.heroVideo}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              poster="/videos/hero-tenancy-poster.webp"
              aria-hidden="true"
            >
              <source src="/videos/hero-tenancy.webm" type="video/webm" />
              <source src="/videos/hero-tenancy.mp4" type="video/mp4" />
            </video>
            <div className={styles.heroScrim} aria-hidden="true" />
            <div className={styles.heroContent}>
              <p className={styles.heroEyebrow}>Built for Singapore rental agents</p>
              <h1 id="hero-title">
                The TA is just day one.
                <br />
                Stop playing WhatsApp relay.
              </h1>
              <p className={styles.heroLead}>
                Kivilo keeps landlord and tenant repairs, S$200 minor-repair caps, signed handovers,
                and 30-photo staging in one property record. Landlords and tenants join free, no app
                download required.
              </p>
              <div className={styles.heroActions}>
                <Link
                  href="https://my.kivilo.app/inspections"
                  prefetch={false}
                  className={styles.heroWhiteBtn}
                >
                  Start free ({FREE_ACTIVE_PROPERTIES} properties)
                </Link>
                <Link href="/app" className={styles.heroGhostBtn}>
                  Get iOS &amp; Android app
                </Link>
              </div>
              <p className={styles.heroFreeNote}>
                No credit card. Unlimited free HDR. Landlords &amp; tenants free forever.
              </p>
            </div>
            <nav className={styles.heroSteps} aria-label="How Kivilo works in 3 steps">
              <a href="#whole-tenancy">
                <span>01</span>
                <strong>Cut post-TA chasing</strong>
              </a>
              <a href="#how-it-works">
                <span>02</span>
                <strong>Stage &amp; lock Day 1</strong>
              </a>
              <a href="#trust">
                <span>03</span>
                <strong>End with zero deposit fights</strong>
              </a>
            </nav>
          </div>
        </section>

        {/* Reality Check: WhatsApp + Google Drive vs Kivilo */}
        <section id="why-switch" className={styles.whyBand} aria-labelledby="why-title">
          <div className={styles.whyHeader}>
            <p className={styles.whyEyebrow}>Why agents switch from free tools</p>
            <h2 id="why-title">
              WhatsApp and Google Drive feel free until repair chases and missing move-in proof cost
              you a renewal.
            </h2>
          </div>

          <div className={styles.compareGrid}>
            <article className={styles.compareOld}>
              <h3>Today: WhatsApp + Google Drive</h3>
              <ul>
                <li>
                  Tenant sends voice notes at 10pm; you spend Monday screenshotting and forwarding
                  quotes to the landlord.
                </li>
                <li>
                  Everyone argues over the S$200 minor-repair clause while the aircon stays broken.
                </li>
                <li>
                  Two years later, nobody can find the original move-in photo of that scratched
                  cabinet.
                </li>
                <li>Deposit disputes drag for weeks for zero extra commission.</li>
              </ul>
            </article>

            <article className={styles.compareNew}>
              <h3>With Kivilo: One Property Record</h3>
              <ul>
                <li>
                  Tenant logs photos straight to the unit; landlord approves the quote in 1 tap with
                  you mediating.
                </li>
                <li>
                  Agreed S$200 cap sits right beside the request so responsibility settles on sight.
                </li>
                <li>
                  Move-in marked photos sit frozen beside check-out angles in one signed timeline.
                </li>
                <li>
                  Every repair and renewal stays linked so you are first in line for the next lease or
                  sale.
                </li>
              </ul>
            </article>
          </div>
        </section>

        {/* Step 1: Post-TA Repairs & Lazier Agent Mediation */}
        <section id="whole-tenancy" className={styles.chapter} aria-labelledby="tenancy-title">
          <div className={styles.chapterStage} data-chapter-stage="repairs">
            <div className={styles.chapterHeader}>
              <span className={styles.stepTag}>Step 1: After the TA is signed</span>
              <h2 id="tenancy-title">
                Be the lazier
                <br />
                <AnimatedDoorMark size={74} mode="swing" /> agent
              </h2>
              <p>
                Let landlord and tenant settle repairs in one documented thread, with you mediating
                only when needed.
              </p>
              <a href="#how-it-works" className={styles.seeMorePill}>
                See Step 2: How Day 1 sets the proof
              </a>
            </div>
          </div>

          <FeatureCarousel
            tag="01 Repairs & Mediation"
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
              title="Tenant logs the issue. Landlord taps approve."
              slug="repairs-mediation"
              bg="#16141C"
              ink="light"
            />
            <MotionCard
              title="S$200 repair cap? Split automatically."
              slug="repairs-cap"
              bg="#ECEAE3"
              ink="dark"
            />
            <MotionCard
              title="Real repair logs & caps on every unit."
              slug="repairs-log"
              bg="#F9DCEB"
              ink="dark"
            />
            <MotionCard
              title="4th breakdown this year. Landlord sees why."
              slug="repairs-appliances"
              bg="#261729"
              ink="light"
            />
          </FeatureCarousel>
        </section>

        {/* Step 2: List Faster & Lock Day 1 Baseline + Live Photo Markup + Real App Screens */}
        <section id="how-it-works" className={styles.chapter} aria-labelledby="how-title">
          <div className={styles.chapterStage} data-chapter-stage="handovers">
            <div className={styles.chapterHeader}>
              <span className={styles.stepTag}>Step 2: List faster &amp; lock Day 1</span>
              <h2 id="how-title">
                Win the listing.
                <br />
                Lock <AnimatedDoorMark size={74} mode="unlock" /> day one.
              </h2>
              <p>
                Stage messy rooms with windows locked, mark every scuff at check-in, and pin your
                inventory straight to the floor plan.
              </p>
              <div className={styles.chapterActionRow}>
                <a href="#live-markup" className={styles.seeMorePill}>
                  Try live photo markup below
                </a>
                <Link href="/virtual-staging" className={styles.seeMoreOutlinePill}>
                  Explore Virtual Staging
                </Link>
              </div>
            </div>
          </div>

          <FeatureCarousel
            tag="02 Handovers & Staging"
            ariaLabel="Handover photo markup, floor plan pinning, and batch virtual staging"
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
              title="Mark the scuff. Keep the original clean."
              slug="handover-markup"
              bg="#16141C"
              ink="light"
            />
            <MotionCard
              title="Pin every room straight to the floor plan."
              slug="handover-floorplan"
              bg="#FADCEB"
              ink="dark"
            />
            <MotionCard
              id="virtual-staging"
              title="Stage cluttered rooms with windows locked."
              slug="staging-wipe"
              bg="#16141C"
              ink="light"
            />
            <MotionCard
              title="Drop 30 photos. Free HDR on every shot."
              slug="staging-batch"
              bg="#18141E"
              ink="light"
            />
          </FeatureCarousel>

          <div className={styles.walkthroughIntro}>
            <p className={styles.walkthroughEyebrow}>Try the real markup tool</p>
            <h3>Draw on the oak sideboard and watch the synced report update.</h3>
          </div>

          <LandingWalkthrough />

          <div className={styles.appProofBand} aria-labelledby="app-proof-title">
            <div className={styles.appProofHead}>
              <p>Inside the iOS, Android &amp; web app</p>
              <h3 id="app-proof-title">Real screens from a live tenancy workflow.</h3>
            </div>
            <div className={styles.appProofGrid}>
              <figure className={styles.appProofCard}>
                <Image
                  src="/guides/repairs-deposits.jpg"
                  alt="Kivilo mobile Maintenance log showing The Sail #28-02, minor repair cap S$200, and agent cost agreement toggle."
                  width={960}
                  height={608}
                  sizes="(max-width: 900px) 92vw, 480px"
                  loading="eager"
                  unoptimized
                />
                <figcaption>
                  <strong>Repairs &amp; minor-repair caps</strong>
                  <span>Track logged defects, S$200 cap rules, and appliance serial counts.</span>
                </figcaption>
              </figure>
              <figure className={styles.appProofCard}>
                <Image
                  src="/guides/handover-check-in-out.jpg"
                  alt="Kivilo check-in room walkthrough beside check-out baseline photo comparison."
                  width={960}
                  height={608}
                  sizes="(max-width: 900px) 92vw, 480px"
                  loading="eager"
                  unoptimized
                />
                <figcaption>
                  <strong>Check-in vs check-out angles</strong>
                  <span>Stand where the move-in shot was taken so fair wear settles fast.</span>
                </figcaption>
              </figure>
              <figure className={styles.appProofCard}>
                <Image
                  src="/guides/floor-plans.jpg"
                  alt="Kivilo interactive floor plan screen showing checked Living room and Master bedroom pins."
                  width={960}
                  height={608}
                  sizes="(max-width: 900px) 92vw, 480px"
                  loading="eager"
                  unoptimized
                />
                <figcaption>
                  <strong>Floor plans &amp; room status</strong>
                  <span>See reviewed rooms and LiDAR scans right over the unit layout.</span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Step 3: Check-out, SHA-256 Proof & Renewals (Deep Dark Band) */}
        <section
          id="trust"
          className={styles.chapterDark}
          data-dark-surface="true"
          aria-labelledby="trust-title"
        >
          <div className={styles.chapterStage} data-chapter-stage="trust">
            <div className={styles.chapterHeader}>
              <span className={`${styles.stepTag} ${styles.stepTagDark}`}>
                Step 3: Check-out &amp; renewal
              </span>
              <h2 id="trust-title">
                Zero deposit fights.
                <br />
                Proof <AnimatedDoorMark size={74} mode="seal" /> locked.
              </h2>
              <p>
                Compare check-out against frozen move-in photos, verify any signed PDF with SHA-256,
                and carry the record into every renewal.
              </p>
              <a
                href="https://my.kivilo.app/verify"
                className={`${styles.seeMorePill} ${styles.seeMorePillDark}`}
              >
                Verify any PDF report
              </a>
            </div>
          </div>

          <FeatureCarousel
            dark
            tag="03 Check-out & Trust"
            ariaLabel="Deposit comparison, SHA-256 verification, offline capture, and renewal continuity"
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
              title="Check-out vs move-in proof. S$0 argued."
              slug="handover-baseline"
              bg="#F3F0E8"
              ink="dark"
            />
            <MotionCard
              title="Frozen at send. Verified with SHA-256."
              slug="trust-sha256"
              bg="#FFFDF7"
              ink="dark"
            />
            <MotionCard
              title="No signal in the lift lobby? Nothing lost."
              slug="trust-offline"
              bg="#FCF9BE"
              ink="dark"
            />
            <MotionCard
              title="Every fix and renewal stays on the unit."
              slug="trust-timeline"
              bg="#2A192D"
              ink="light"
            />
          </FeatureCarousel>
        </section>

        {/* Guarantees, Pricing, FAQs & Guides (Light Return) */}
        <section id="pricing" className={styles.pricingBand} aria-labelledby="pricing-title">
          <div className={styles.guaranteeGrid} aria-label="Zero-friction guarantees">
            <div className={styles.guaranteeCard}>
              <strong>Landlords &amp; tenants: S$0</strong>
              <span>Both join free forever. Only the lead agent pays for a seat.</span>
            </div>
            <div className={styles.guaranteeCard}>
              <strong>Sign with zero app download</strong>
              <span>Sign on your phone at handover or via 6-digit email code.</span>
            </div>
            <div className={styles.guaranteeCard}>
              <strong>100% human-written lines</strong>
              <span>Agents write every condition note. AI never invents damage.</span>
            </div>
            <div className={styles.guaranteeCard}>
              <strong>PDFs verify anytime</strong>
              <span>SHA-256 fingerprint stays checkable at my.kivilo.app/verify.</span>
            </div>
          </div>

          <div className={styles.pricingIntro}>
            <h2 id="pricing-title">Simple pricing in SGD.</h2>
            <p>
              Start free with zero credit card, or upgrade to Pro for S$
              {(PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)} per staged photo,
              unlimited properties, and full tenancy repair tracking.
            </p>
          </div>

          <div className={styles.pricingGrid}>
            <article className={styles.planCard}>
              <h3 className={styles.planName}>Free</h3>
              <p className={styles.planPrice}>
                S$0 <span>forever</span>
              </p>
              <p className={styles.planTagline}>
                Test on real tenancies with mediated repairs and signed reports.
              </p>
              <ul className={styles.planFeatures}>
                <li>Up to {FREE_ACTIVE_PROPERTIES} active properties</li>
                <li>{FREE_MONTHLY_STAGINGS} virtual staging trial credit</li>
                <li>Unlimited free HDR lighting enhancement</li>
                <li>Up to {FREE_MARKETING_ORIGINALS_PER_PROPERTY} marketing photos per property</li>
                <li>1 GB storage, signed PDFs, and offline queue</li>
              </ul>
              <Link
                href="https://my.kivilo.app/inspections"
                prefetch={false}
                className={styles.secondaryButton}
              >
                Start free
              </Link>
            </article>

            <article className={`${styles.planCard} ${styles.planPro}`}>
              <div className={styles.planHeadRow}>
                <h3 className={styles.planName}>Pro</h3>
                <span className={styles.proBadge}>Most popular</span>
              </div>
              <p className={styles.planPrice}>
                S${PRO_PRICE_SGD_PER_SEAT} <span>/ month per seat</span>
              </p>
              <p className={styles.planTagline}>
                S$0.49 per staged photo, plus unlimited properties and repair logs. Less than 1.5%
                of one rental commission.
              </p>
              <ul className={styles.planFeatures}>
                <li>Unlimited active properties and renewals</li>
                <li>
                  {PRO_MONTHLY_STAGINGS} AI virtual staging credits / month (S$
                  {(PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)} / Standard credit)
                </li>
                <li>Unlimited free HDR + Drop &amp; Go 30-photo batches</li>
                <li>Up to {PRO_MARKETING_ORIGINALS_PER_PROPERTY} marketing photos per property</li>
                <li>50 GB storage per seat, Teams sharing, and 30-day Bin restore</li>
              </ul>
              <Link
                href="https://my.kivilo.app/studio"
                prefetch={false}
                className={styles.primaryButton}
              >
                Start Pro in app or web
              </Link>
            </article>
          </div>

          <p className={styles.pricingCompareNote}>
            Comparing per-photo staging cost? Read{' '}
            <Link href="/virtual-staging#pricing">the full pricing breakdown</Link> or{' '}
            <Link href="/compare/kivilo-vs-boxbrownie">Kivilo vs BoxBrownie</Link>.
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
                  <span aria-hidden="true">+</span>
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
            <h2 id="resources-title">Guides &amp; comparisons for Singapore agents.</h2>
            <p>
              Practical playbooks for calmer tenancy maintenance, clean handovers, CEA virtual
              staging compliance, and tool comparisons.
            </p>
          </div>
          <nav aria-label="Staging and inspection guides">
            <Link href="/guides/rental-handover-checklist-singapore">
              Singapore rental handover checklist <span aria-hidden="true">→</span>
            </Link>
            <Link href="/virtual-staging">
              Kivilo Virtual Staging &amp; Drop &amp; Go <span aria-hidden="true">→</span>
            </Link>
            <Link href="/compare/kivilo-vs-virtual-staging-ai">
              Kivilo vs Virtual Staging AI <span aria-hidden="true">→</span>
            </Link>
            <Link href="/compare/kivilo-vs-boxbrownie">
              Kivilo vs BoxBrownie <span aria-hidden="true">→</span>
            </Link>
            <Link href="/guides/cea-virtual-staging-rules-singapore">
              CEA virtual staging rules in Singapore <span aria-hidden="true">→</span>
            </Link>
            <Link href="/compare">
              Compare all staging &amp; inspection apps <span aria-hidden="true">→</span>
            </Link>
          </nav>
        </section>

        {/* Closing Signature Rose Band + Floating Pure-White Rounded Footer */}
        <section
          id="get-started"
          className={styles.closingRose}
          data-rose-surface="true"
          aria-labelledby="start-title"
        >
          <div className={styles.closingInner}>
            <p className={styles.closingEyebrow}>The tenancy only begins at signing.</p>
            <h2 id="start-title">
              Stop chasing.
              <br />
              Start <AnimatedDoorMark size={74} variant="white" mode="swing" /> Kivilo.
            </h2>
            <div className={styles.closingActions}>
              <Link
                href="https://my.kivilo.app/inspections"
                prefetch={false}
                className={styles.closingWhiteBtn}
              >
                Start free in your browser
              </Link>
              <span className={styles.closingSubNote}>
                {FREE_ACTIVE_PROPERTIES} active properties free, unlimited HDR,{' '}
                {FREE_MONTHLY_STAGINGS} staging credit. Landlords &amp; tenants free.
              </span>
              <StoreButtons />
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
                  A little more clarity.
                  <br />A lot more peace of mind.
                </p>
              </div>
              <nav aria-label="Footer navigation">
                <Link href="/virtual-staging">Virtual staging</Link>
                <Link href="/compare">Compare</Link>
                <Link href="/guides">Guides</Link>
                <Link href="/product">Product facts</Link>
                <Link href="/app">Get the app</Link>
                <Link href="https://my.kivilo.app/support">Support</Link>
                <Link href="https://my.kivilo.app/verify">Verify a report</Link>
                <Link href="https://my.kivilo.app/privacy">Privacy</Link>
                <Link href="https://my.kivilo.app/terms">Terms</Link>
                <Link href="https://my.kivilo.app/delete-account">Delete account</Link>
              </nav>
            </div>
            <div className={styles.footerBottom}>
              <span>© {new Date().getFullYear()} Kivilo, NotTooSweetLabs Pte. Ltd.</span>
              <span>Made in Singapore. Built for property agents.</span>
            </div>
          </footer>
        </section>
      </main>
    </ScrollScene>
  )
}
