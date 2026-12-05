import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { LandingHeader } from '../components/landing-header'
import { LandingWalkthrough } from '../components/landing-walkthrough'
import { StagingShowcase } from '../components/staging-showcase'
import { AppDownloads } from '../components/app-downloads'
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

const title = 'Virtual Staging & Rental Inspection App for Singapore Agents | Kivilo'
const description = `Virtually stage up to 30 property photos with window-locked AI, publish tracked listings, map floor plans, and run signed check-in to check-out handovers. Free for up to ${FREE_ACTIVE_PROPERTIES} active properties.`
const socialTitle = 'Stage every room. Sign every handover. | Kivilo'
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
    images: [{ url: socialImage, width: 1200, height: 630, alt: 'Kivilo virtual staging and signed property handovers.' }],
  },
  twitter: { card: 'summary_large_image', title: socialTitle, description, images: [socialImage] },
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

const lifecycleStages = [
  {
    step: '01',
    title: 'Stage & market',
    detail: 'Drop up to 30 listing photos, lock windows and room scale, generate MRT and 1 km school copy, and share tracked portal links.',
  },
  {
    step: '02',
    title: 'Map & check in',
    detail: 'Pin rooms to your floor plan, write human-checked inventories against marked photos, and sign on-site or by 6-digit email code.',
  },
  {
    step: '03',
    title: 'Maintain & store',
    detail: 'Log move-in defects, contractor repairs, repair caps, and tenancy agreements inside one private property timeline.',
  },
  {
    step: '04',
    title: 'Check out & renew',
    detail: 'Compare against the frozen check-in record, publish dated deposit assessments, and carry continuity into the next lease.',
  },
] as const

const faqs: LandingFaq[] = [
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
    answer: 'Prompts lock camera framing, walls, aircon units, and every window or sheer-curtained opening in pixel position at realistic Singapore scale. An automated architectural verifier compares each render against your original photo, triggers a stricter retry if any opening moved, and refunds credits automatically if both fail. Exports include optional "Virtually staged" labels and keep untouched originals grouped beside staged photos.',
  },
  {
    question: 'Can I stage an entire property shoot in one batch?',
    answer: 'Yes. Drop & Go lets you queue up to 30 photos at once with mixed room styles. Auto room detection classifies each photo, Smart defaults stage living rooms and bedrooms, switch balconies to Blue Sky & Twilight, and skip kitchens or baths unless you pick Declutter Only.',
  },
  {
    question: 'What is Kivilo for rental handovers?',
    answer: 'Kivilo connects room-by-room check-in inventories, marked photo evidence, interactive floor plans, landlord and tenant signatures, repair logs, supporting documents, and check-out deposit statements in one property record. Inspectors write every condition line themselves; AI is never used to invent inventories or judge damage.',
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
    answer: 'Yes. Circle damage, draw freehand, or point with an arrow while keeping the original photograph separate and uncropped. Annotations stay beside the inventory line in the app and exported PDF.',
    figure: {
      src: '/reports/report-inventory.webp',
      alt: 'Kivilo condition report page pairing written Living room notes with a marked close-up photo.',
      caption: 'Circles, arrows, and close-up notes sit right beside the matching line in the finished report.',
      width: 1191,
      height: 1684,
    },
  },
  {
    question: 'How do the landlord and tenant sign?',
    answer: 'Both parties can sign on the agent’s phone at the handover or through their own account via an emailed 6-digit code. Sending freezes the report content; once signed, PDFs deliver by email or signed-in download link, verifiable anytime at my.kivilo.app/verify.',
  },
  {
    question: 'What happens if the unit has poor reception?',
    answer: 'Inspection photos save to your device queue first and retry uploading automatically when signal returns. Keep the app and local data installed until queued uploads clear; sending reports, signatures, and virtual staging require connectivity.',
    figure: {
      src: '/guides/offline-uploads.jpg',
      alt: 'Kivilo room capture screen showing queued offline photo and signal retry status.',
      caption: 'Captures saved offline remain queued on your phone until reception returns.',
    },
  },
  {
    question: 'Who can see working records, floor plans, and deposit assessments?',
    answer: 'Working tenancies stay private to the lead agent, explicit collaborators, and active team managers. Landlords and tenants view their own tenancy records and deposit statements. Public report links can be revoked anytime, and property pages are never indexed in public search.',
    figure: {
      src: '/guides/teams-sharing-bin.jpg',
      alt: 'Kivilo account team switcher and property change log.',
      caption: 'Workspace sharing, property audit history, and 30-day draft restore keep records controlled.',
    },
  },
]

const homeHistory = [
  { date: '2025-03', month: 'Mar 2025', title: 'Check-in signed', detail: 'Landlord and tenant agree the inventory.' },
  { date: '2025-07', month: 'Jul 2025', title: 'Aircon repaired', detail: '$120, paid by the tenant under the minor-repair clause.' },
  { date: '2025-11', month: 'Nov 2025', title: 'Dishwasher replaced', detail: 'Both parties acknowledge the update.' },
  { date: '2026-02', month: 'Feb 2026', title: 'Washing machine, 4th repair this year', detail: 'The landlord is alerted.', alert: true },
  { date: '2026-03', month: 'Mar 2026', title: 'Check-out signed', detail: 'The deposit statement is agreed.' },
  { date: '2026-04', month: 'Apr 2026', title: 'New tenancy begins', detail: 'The record carries on with the home.' },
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
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android, iOS',
      description,
      featureList: [
        'Drop & Go batch virtual staging up to 30 photos at once with automated window lock verification',
        'Unlimited free HDR lighting polish',
        'AI Singapore listing copy with nearby MRT stations and 1 km primary schools',
        'Trackable listing microsites and PropertyGuru / 99.co / WhatsApp channel analytics',
        'Interactive floor plan upload and room pinning',
        'Photo markup with circles, freehand and arrows',
        'Human-written room-by-room property inventories',
        'Offline-first capture queue',
        'Landlord and tenant signatures with SHA-256 PDF verification',
        'Move-in defect notices, tenancy maintenance log, document vault and check-out deposit statements',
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
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <a href="#main" className={styles.skipLink}>Skip to content</a>

      <LandingHeader>
        <nav className={styles.exploreNavigation} aria-label="Explore Kivilo">
          <Link href="/virtual-staging">Virtual staging</Link>
          <a href="#how-it-works">Handovers</a>
          <Link href="/compare">Compare</Link>
          <Link href="/guides">Guides</Link>
        </nav>
        <Link className={styles.wordmark} href="/" aria-label="Kivilo home">
          <KiviloMark size={34} />kivilo
        </Link>
        <nav className={styles.navigation} aria-label="Main navigation">
          <a className={styles.desktopLink} href="#pricing">Pricing</a>
          <a className={styles.desktopLink} href="#questions">FAQs</a>
          <Link href="https://my.kivilo.app/login">Log in</Link>
          <Link href="https://my.kivilo.app/inspections" prefetch={false} className={styles.smallButton}>Start free</Link>
        </nav>
      </LandingHeader>

      <nav className={styles.mobileNavBar} aria-label="Quick sections">
        <Link href="/virtual-staging">Staging</Link>
        <a href="#how-it-works">Handovers</a>
        <a href="#pricing">Pricing</a>
        <Link href="/compare">Compare</Link>
        <Link href="/guides">Guides</Link>
      </nav>

      <main id="main">
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <h1 id="hero-title">Stage every room.<br />Sign every handover.</h1>
            <p className={styles.heroDescription}>
              Built for Singapore property agents. Virtually stage up to 30 photos with pixel-locked windows, publish tracked portal listings, map floor plans, and collect signed check-in to check-out reports.
            </p>
            <div className={styles.heroActions}>
              <Link href="https://my.kivilo.app/inspections" prefetch={false} className={styles.primaryButton}>
                Start free in your browser
              </Link>
              <Link href="/virtual-staging" className={styles.secondaryButton}>
                Explore virtual staging
              </Link>
            </div>
            <p className={styles.freeNote}>
              {FREE_ACTIVE_PROPERTIES} active properties free, unlimited HDR, {FREE_MONTHLY_STAGINGS} free staging credit. No credit card.
            </p>
          </div>
          <StagingShowcase compact />
        </section>

        <section className={styles.lifecycleBand} aria-label="Full property lifecycle in Kivilo">
          <div className={styles.lifecycleGrid}>
            {lifecycleStages.map((item) => (
              <article key={item.step} className={styles.lifecycleCard}>
                <span className={styles.lifecycleNum}>{item.step}</span>
                <h2>{item.title}</h2>
                <p>{item.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="virtual-staging" className={styles.stagingFeature} aria-labelledby="staging-feature-title">
          <div className={styles.stagingFeatureHeader}>
            <h2 id="staging-feature-title">Virtual staging that rivals dedicated studios.</h2>
            <p>
              Skip pricey US$30-per-photo turnaround queues and window-warping filters. Kivilo pairs true-scale Singapore staging with your listing links and tenancy workflow.
            </p>
          </div>

          <div className={styles.pillarGrid}>
            <article className={styles.pillarCard}>
              <h3>Drop &amp; Go up to 30 photos</h3>
              <p>
                Upload a whole flat in one batch. Auto room detection labels each room, Smart defaults set <strong>Blue Sky &amp; Twilight</strong> on balconies and skip kitchens or baths unless toggled, and 4 workers render in the background.
              </p>
            </article>
            <article className={styles.pillarCard}>
              <h3>Windows locked and verified</h3>
              <p>
                Windows, sheer curtains, glass doors, aircon units, and Singapore room clearance stay true to real dimensions. An automated verifier catches shifted openings, retries once, and <strong>refunds credits automatically</strong> if both fail.
              </p>
            </article>
            <article className={styles.pillarCard}>
              <h3>CEA badges and MRT copy</h3>
              <p>
                Export ZIP bundles with optional <strong>&ldquo;Virtually staged&rdquo;</strong> badges and your agency watermark, generate nearby MRT and 1 km school copy, and share tracked links for PropertyGuru, 99.co, PropNex, and WhatsApp.
              </p>
            </article>
          </div>

          <div className={styles.stagingFeatureCtas}>
            <Link href="/virtual-staging" className={styles.primaryButton}>See styles, batching &amp; pricing</Link>
            <Link href="/compare/kivilo-vs-virtual-staging-ai" className={styles.textButton}>
              Compare Kivilo vs Virtual Staging AI →
            </Link>
          </div>
        </section>

        <section id="how-it-works" className={styles.walkthrough} aria-labelledby="how-title">
          <div className={styles.sectionHeading}>
            <h2 id="how-title">Human-written handovers.<br />Less of the admin.</h2>
            <p>
              AI helps you stage and market listings, never invent condition reports.<br className={styles.desktopBreak} /> Inspectors write every room line themselves against crisp marked photos.
            </p>
          </div>
          <LandingWalkthrough />
          <div className={styles.walkthroughNote}>
            <div>
              <h3>Interactive floor plans</h3>
              <p>Upload floor plan images or PDFs and pin each inspected room onto the layout so multi-bedroom units stay unambiguous at check-out.</p>
            </div>
            <div>
              <h3>Offline photo queue</h3>
              <p>Photos save directly on your device in poor-signal lift lobbies or basements and retry automatically until confirmed in storage.</p>
            </div>
          </div>
        </section>

        <section id="whole-tenancy" className={styles.tenancy} aria-labelledby="tenancy-title">
          <div className={styles.tenancyLayout}>
            <div className={styles.tenancyIntro}>
              <h2 id="tenancy-title">Tenancy maintenance</h2>
              <div className={styles.tenancyRecords}>
                <div>
                  <h3>Defect liability report</h3>
                  <p>Spotted a chipped basin after collecting the keys? During the agreed move-in period, the tenant can add a dated note and photo alongside the signed check-in.</p>
                </div>
                <div>
                  <h3>Ongoing maintenance log</h3>
                  <p>Keep before-and-after photos, visit notes, and agreed minor-repair caps. If there’s a dispute over the work or the bill, both sides can refer to this evidence log.</p>
                </div>
                <div>
                  <h3>Tenancy document vault</h3>
                  <p>Keep the tenancy agreement and supporting receipts in an encrypted vault separate from condition report PDFs, searchable anytime at check-out.</p>
                </div>
              </div>
              <a href="#check-out" className={styles.textButton}>And when it’s time to move out?</a>
              <Image
                src="/art/repair-record.webp"
                alt="A technician services the aircon while the tenant photographs the repair."
                width={1500}
                height={1000}
                sizes="(max-width: 700px) 90vw, 520px"
                className={styles.repairArt}
                loading="eager"
                unoptimized
              />
            </div>
            <div className={styles.homeRecord}>
              <div className={styles.homeHeading}>
                <h3>Unit #08-14</h3>
                <span className={styles.tenancyCount}>2 tenancies</span>
              </div>
              <ol className={styles.homeTimeline} aria-label="One property’s history across two tenancies">
                {homeHistory.map(({ date, month, title: itemTitle, detail, alert }) => (
                  <li key={date} className={alert ? styles.timelineAlert : undefined}>
                    <span className={styles.timelineDot} aria-hidden="true" />
                    <div>
                      <time dateTime={date}>{month}</time>
                      <h4>{itemTitle}</h4>
                      <p>{detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section id="check-out" className={styles.checkout} aria-labelledby="checkout-title">
          <div className={styles.comparison}>
            <div className={styles.comparisonHeader}>
              <span className={styles.miniWordmark}><KiviloMark size={24} />kivilo</span>
              <span>CHECK-OUT ASSESSMENT</span>
            </div>
            <p className={styles.comparisonRoom}>Living room <span>/ Sideboard</span></p>
            <div className={styles.comparisonColumns}>
              <div>
                <span className={styles.comparisonLabel}>AT CHECK-IN</span>
                <p>Scuff on the lower-right sideboard door.</p>
                <span className={styles.photoLabel}>Marked in the agreed photo</span>
              </div>
              <div>
                <span className={styles.comparisonLabel}>AT CHECK-OUT</span>
                <p>Same scuff. Same place.<br />No further change.</p>
                <span className={styles.photoLabel}>Compared with the original</span>
              </div>
            </div>
            <div className={styles.assessment}>
              <span className={styles.assessmentCheck} aria-hidden="true">✓</span>
              <div>
                <strong>Already there at move-in.</strong>
                <p>A clear record makes the difference.</p>
              </div>
              <span className={styles.zeroCharge}>$0<span>proposed charge</span></span>
            </div>
          </div>
          <div className={styles.checkoutCopy}>
            <h2 id="checkout-title">Less back-and-forth.<br />More there-it-is.</h2>
            <p>
              At check-out, the original condition and agreed photos stay frozen right beside your new visit. Record what changed, explain damage or fair wear, add dated post-completion updates when needed, and verify every issued PDF at my.kivilo.app/verify.
            </p>
            <p className={styles.checkoutEmphasis}>A clearer conversation starts with a better record.</p>
          </div>
        </section>

        <section id="pricing" className={styles.pricingBand} aria-labelledby="pricing-title">
          <div className={styles.pricingInner}>
            <div className={styles.pricingIntro}>
              <h2 id="pricing-title">Simple pricing in SGD.</h2>
              <p>
                Start free with zero credit card, or upgrade to Pro for {PRO_MONTHLY_STAGINGS} monthly staging credits (S${(PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)} per Standard photo) and unlimited active properties.
              </p>
            </div>

            <div className={styles.pricingGrid}>
              <article className={styles.planCard}>
                <h3 className={styles.planName}>Free</h3>
                <p className={styles.planPrice}>S$0 <span>forever</span></p>
                <p className={styles.planTagline}>Built to test virtual staging and run real rental handovers on your first listings.</p>
                <ul className={styles.planFeatures}>
                  <li>Up to {FREE_ACTIVE_PROPERTIES} active properties</li>
                  <li>{FREE_MONTHLY_STAGINGS} virtual staging trial credit</li>
                  <li>Unlimited free HDR lighting enhancement</li>
                  <li>Up to {FREE_MARKETING_ORIGINALS_PER_PROPERTY} marketing photos per property</li>
                  <li>1 GB storage, signed PDF reports, and offline queue</li>
                </ul>
                <Link href="https://my.kivilo.app/inspections" prefetch={false} className={styles.secondaryButton}>
                  Start free
                </Link>
              </article>

              <article className={`${styles.planCard} ${styles.planPro}`}>
                <h3 className={styles.planName}>Pro</h3>
                <p className={styles.planPrice}>S${PRO_PRICE_SGD_PER_SEAT} <span>/ month per seat</span></p>
                <p className={styles.planTagline}>Replaces standalone staging subscriptions while uniting listings, teams, and tenancy reports.</p>
                <ul className={styles.planFeatures}>
                  <li>Unlimited active properties</li>
                  <li>{PRO_MONTHLY_STAGINGS} AI virtual staging credits / month (S${(PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)} / Standard credit)</li>
                  <li>Unlimited free HDR + Drop &amp; Go 30-photo batches</li>
                  <li>Up to {PRO_MARKETING_ORIGINALS_PER_PROPERTY} marketing photos per property</li>
                  <li>50 GB storage per seat, Teams sharing, and 30-day Bin restore</li>
                </ul>
                <Link href="https://my.kivilo.app/studio" prefetch={false} className={styles.primaryButton}>
                  Start Pro in app or web
                </Link>
              </article>
            </div>

            <p className={styles.pricingCompareNote}>
              Comparing per-photo cost against standalone staging? Read <Link href="/virtual-staging#pricing">the full pricing breakdown</Link> or <Link href="/compare/kivilo-vs-boxbrownie">Kivilo vs BoxBrownie</Link>.
            </p>
          </div>
        </section>

        <section className={styles.people} aria-label="Better for everyone in the tenancy">
          <div className={styles.peopleGrid}>
            <article><h3>Agents</h3><p>Stage listings fast.<br />Prove every handover.</p></article>
            <article><h3>Landlords</h3><p>See listing results.<br />Track every asset.</p></article>
            <article><h3>Tenants</h3><p>Know what’s agreed.<br />And what happens next.</p></article>
          </div>
        </section>

        <section id="questions" className={styles.faq} aria-labelledby="faq-title">
          <div>
            <h2 id="faq-title">Good questions.</h2>
            <p>Still have one? <Link href="https://my.kivilo.app/support">Let’s talk</Link></p>
          </div>
          <div className={styles.faqList}>
            {faqs.map(({ question, answer, figure }) => (
              <details key={question} name="landing-faq">
                <summary>{question}<span aria-hidden="true">+</span></summary>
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
            <p>Practical playbooks for honest virtual staging, CEA advertising compliance, and clean handovers.</p>
          </div>
          <nav aria-label="Staging and inspection guides">
            <Link href="/virtual-staging">Kivilo Virtual Staging &amp; Drop &amp; Go <span aria-hidden="true">→</span></Link>
            <Link href="/compare/kivilo-vs-virtual-staging-ai">Kivilo vs Virtual Staging AI <span aria-hidden="true">→</span></Link>
            <Link href="/compare/kivilo-vs-boxbrownie">Kivilo vs BoxBrownie <span aria-hidden="true">→</span></Link>
            <Link href="/guides/cea-virtual-staging-rules-singapore">CEA virtual staging rules in Singapore <span aria-hidden="true">→</span></Link>
            <Link href="/guides/rental-handover-checklist-singapore">Singapore rental handover checklist <span aria-hidden="true">→</span></Link>
            <Link href="/compare">Compare all staging &amp; inspection apps <span aria-hidden="true">→</span></Link>
          </nav>
        </section>

        <section id="get-started" className={styles.finalCta} aria-labelledby="start-title">
          <div className={styles.happyScene}>
            <Image
              src="/art/tenancy-scenes.webp"
              alt="An agent and a happy resident exchanging keys at their new home."
              width={2172}
              height={724}
              sizes="900px"
              loading="eager"
              unoptimized
            />
          </div>
          <h2 id="start-title">New listings.<br />Better handovers.</h2>
          <p>Start free with {FREE_ACTIVE_PROPERTIES} active properties, unlimited HDR, and {FREE_MONTHLY_STAGINGS} staging credit.</p>
          <Link href="https://my.kivilo.app/inspections" prefetch={false} className={styles.primaryButton}>
            Start free in your browser
          </Link>
          <span className={styles.freeNote}>No credit card. Just your email.</span>
          <AppDownloads />
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerTop}>
          <div>
            <Link className={styles.wordmark} href="/" aria-label="Kivilo home"><KiviloMark size={34} />kivilo</Link>
            <p>A little more clarity.<br />A lot more peace of mind.</p>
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
    </div>
  )
}
