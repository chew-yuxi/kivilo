import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { LandingHeader } from '../../components/landing-header'
import { ScrollScene } from '../../components/scroll-scene'
import { KiviloMark } from '../../components/kivilo-mark'
import { ArrowRightIcon, PlusIcon } from '../../components/icons'
import { StagingShowcase } from '../../components/staging-showcase'
import { StoreButtons } from '../../components/app-downloads'
import { AppInstallTrigger } from '../../components/app-install-drawer'
import {
  DROP_AND_GO_STEPS,
  STAGING_COST_COMPARISON,
  STAGING_STYLES,
  virtualStagingArticle,
} from '../../content/virtual-staging'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_COST,
  STAGING_CREDIT_PACKS,
} from '../../../src/lib/plan-limits'
import landing from '../landing.module.css'
import styles from './virtual-staging.module.css'

const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
const unitPack = STAGING_CREDIT_PACKS.CREDITS_25
const proCreditRate = (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)

const title = 'Virtual Staging for Singapore Agents | Batch 30 Photos | Kivilo'
const description = `Stage up to 30 property photos at once with pixel-locked windows, unlimited free HDR, CEA labels, and tracked listing links. ${FREE_MONTHLY_STAGINGS} one-time trial staging credits, pay-as-you-go packs from S$${starterPack.priceSgd}, or ${PRO_MONTHLY_STAGINGS} credits/mo on Pro (S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly).`
const socialImage = '/opengraph-image.png?v=20261212-pricing'

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: 'https://kivilo.app/virtual-staging',
    types: { 'text/markdown': '/virtual-staging/index.md' },
  },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: 'https://kivilo.app/virtual-staging',
    siteName: 'Kivilo',
    locale: 'en_SG',
    title: 'Virtual staging that respects every wall and window. | Kivilo',
    description,
    images: [{ url: socialImage, width: 1200, height: 630, alt: 'Kivilo virtual staging and signed handovers.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Virtual staging that respects every wall and window. | Kivilo',
    description,
    images: [socialImage],
  },
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'Kivilo Marketing Studio & Virtual Staging',
      url: 'https://kivilo.app/virtual-staging',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android',
      description,
      featureList: [
        'Drop & Go batch virtual staging up to 30 photos at once',
        'Auto room detection for Living room, Master bedroom, Bedroom, Kitchen, Bathroom, Balcony, Study, and Exterior',
        'Six residential styles: Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, Blue Sky & Twilight',
        'Unlimited free HDR lighting polish (0 credits)',
        'Pixel-locked windows, curtains, aircon units, and true Singapore proportions with automated architectural verifier and automatic credit refund',
        'Optional CEA Virtually staged badge and custom agency watermark',
        'AI listing copy with nearby MRT stations and 1 km primary schools',
        'Trackable property listing microsite and portal blast analytics',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Kivilo Free',
          price: '0',
          priceCurrency: 'SGD',
          description: `${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} one-time trial virtual staging credits, unlimited free HDR.`,
        },
        {
          '@type': 'Offer',
          name: 'Kivilo Starter Pack',
          price: String(starterPack.priceSgd),
          priceCurrency: 'SGD',
          description: `${starterPack.credits} pay-as-you-go virtual staging credits (S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo), never expire.`,
        },
        {
          '@type': 'Offer',
          name: 'Kivilo Unit Pack',
          price: String(unitPack.priceSgd),
          priceCurrency: 'SGD',
          description: `${unitPack.credits} pay-as-you-go virtual staging credits (S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo), never expire.`,
        },
        {
          '@type': 'Offer',
          name: 'Kivilo Pro',
          price: String(PRO_PRICE_SGD_PER_SEAT),
          priceCurrency: 'SGD',
          description: `${PRO_MONTHLY_STAGINGS} monthly AI virtual staging credits, unlimited active properties, 50 GB storage per seat, and signed rental handovers (S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly).`,
        },
      ],
      publisher: { '@id': 'https://kivilo.app/#organization' },
    },
    {
      '@type': 'HowTo',
      name: 'How to batch virtual stage an entire property listing in Kivilo',
      description: 'Stage up to 30 property photos in minutes using Drop & Go, Auto room detection, Smart defaults, and automated window verification.',
      step: DROP_AND_GO_STEPS.map((item, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: item.title,
        text: item.detail,
      })),
    },
    {
      '@type': 'FAQPage',
      mainEntity: virtualStagingArticle.questions.map((q) => ({
        '@type': 'Question',
        name: q.question,
        acceptedAnswer: { '@type': 'Answer', text: q.answer },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://kivilo.app/' },
        { '@type': 'ListItem', position: 2, name: 'Virtual staging', item: 'https://kivilo.app/virtual-staging' },
      ],
    },
  ],
}

export default function VirtualStagingPage() {
  return (
    <ScrollScene className={landing.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <a href="#main" className={landing.skipLink}>Skip to content</a>

      <LandingHeader>
        <Link className={landing.wordmark} href="/" aria-label="Kivilo home">
          <KiviloMark size={30} />kivilo
        </Link>
        <nav className={landing.navPill} aria-label="Main navigation">
          <Link href="/virtual-staging" aria-current="page">Virtual staging</Link>
          <Link href="/#how-it-works">Handovers</Link>
          <a href="#pricing">Pricing</a>
          <Link href="/tools">Tools</Link>
          <Link href="/guides">Guides</Link>
        </nav>
        <div className={landing.headerActions}>
          <Link className={landing.loginPill} href="https://my.kivilo.app/login">Log in</Link>
          <AppInstallTrigger className={landing.startPill}>Get the app</AppInstallTrigger>
        </div>
      </LandingHeader>

      <nav className={landing.mobileNavBar} aria-label="Quick sections">
        <a href="#pricing">Pricing</a>
        <a href="#drop-and-go">Batch</a>
        <Link href="/tools">Tools</Link>
        <Link href="/compare">Compare</Link>
        <Link href="/guides">Guides</Link>
      </nav>

      <main id="main">
        <section className={styles.hero} aria-labelledby="staging-hero-title">
          <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Virtual staging</span>
          </nav>

          <div className={styles.heroCopy}>
            <h1 id="staging-hero-title">Virtual staging that respects every wall and window.</h1>
            <p className={styles.heroLead}>
              Built for Singapore and Malaysia listings. Stage up to 30 photos in one Drop &amp; Go batch, lock windows automatically, and publish straight into signed handovers.
            </p>
            <div className={styles.heroCtas}>
              <a href="https://my.kivilo.app/login?next=/studio" className={landing.primaryButton}>
                Stage {FREE_MONTHLY_STAGINGS} rooms free
              </a>
              <a href="#pricing" className={styles.secondaryButton}>Compare pricing</a>
            </div>
            <p className={styles.heroNote}>
              {FREE_MONTHLY_STAGINGS} trial credits + unlimited free HDR. Pro from S${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo (RM 119.90/mo) yearly, or packs from S${starterPack.priceSgd}.
            </p>
          </div>

          <StagingShowcase compact />
        </section>

        <section id="styles" className={styles.section} aria-labelledby="styles-title">
          <div className={styles.sectionIntro}>
            <h2 id="styles-title">Six residential styles.<br />Unlimited free HDR.</h2>
            <p>
              Brighten dark interiors with instant HDR lighting polish for 0 credits, or choose six looks calibrated for real Singapore and Malaysia condos, HDB flats, and landed homes.
            </p>
          </div>

          <dl className={styles.tierRow}>
            <div className={styles.tierCard}>
              <dt>HDR lighting polish</dt>
              <dd>
                <span className={styles.tierCost}>0 credits</span>
                Unlimited across Free and Pro. Lifts interior shadows without altering pixels with AI.
              </dd>
            </div>
            <div className={styles.tierCard}>
              <dt>Standard (1K)</dt>
              <dd>
                <span className={styles.tierCost}>{STAGING_CREDIT_COST.STANDARD} credit / photo</span>
                Fast staging renders ready in seconds for quick listing previews and style tests.
              </dd>
            </div>
            <div className={styles.tierCard}>
              <dt>Studio HD (2K)</dt>
              <dd>
                <span className={styles.tierCost}>{STAGING_CREDIT_COST.STUDIO_HD} credits / photo</span>
                Crisp high-resolution hero images built for PropertyGuru, 99.co, and landlord decks.
              </dd>
            </div>
          </dl>

          <div className={styles.styleGrid}>
            {STAGING_STYLES.filter((s) => ['modern-condo', 'japandi', 'declutter-only', 'day-to-dusk'].includes(s.id)).map((style) => (
              <article key={style.id} className={styles.styleCard}>
                <Image
                  src={style.sampleSrc}
                  alt={style.sampleAlt}
                  width={1200}
                  height={900}
                  sizes="(max-width: 700px) 92vw, 540px"
                  className={styles.styleImage}
                  loading="eager"
                  unoptimized
                />
                <div className={styles.styleBody}>
                  <div className={styles.styleHead}>
                    <h3>{style.name}</h3>
                    <span>{style.tag}</span>
                  </div>
                  <p>{style.summary}</p>
                </div>
              </article>
            ))}
          </div>

          <div className={styles.styleExtraGrid}>
            {STAGING_STYLES.filter((s) => ['luxury-landed', 'minimalist'].includes(s.id)).map((style) => (
              <article key={style.id} className={styles.styleExtraCard}>
                <div className={styles.styleHead}>
                  <h3>{style.name}</h3>
                  <span>{style.tag}</span>
                </div>
                <p>{style.summary}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="drop-and-go" className={styles.bandMuted} aria-labelledby="batch-title">
          <div className={styles.bandInner}>
            <div className={styles.sectionIntro}>
              <h2 id="batch-title">Drop &amp; Go batch staging for the whole unit.</h2>
              <p>
                Stage a 2-bedroom condo or 5-room HDB shoot in one pass without nursing single-photo forms.
              </p>
            </div>

            <ol className={styles.batchGrid}>
              {DROP_AND_GO_STEPS.map((item) => (
                <li key={item.step} className={styles.batchCard}>
                  <span className={styles.stepNum}>Step {item.step}</span>
                  <h3>{item.title}</h3>
                  <p>{item.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="lock-title">
          <div className={styles.lockPanel} data-dark-surface="true">
            <div className={styles.lockCopy}>
              <h2 id="lock-title">Windows and scale stay locked. Automatically verified.</h2>
              <p>
                Generic staging models frequently replace sheer-curtained windows with solid drywall artwork or shrink queen beds to make small bedrooms look cavernous. Kivilo locks camera framing, walls, and openings, then checks every output before you see it.
              </p>
              <ul className={styles.lockChecklist}>
                <li>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span>Windows, balcony glass doors, sheer curtains, blinds, aircon units, and built-in wardrobes remain in exact pixel position.</span>
                </li>
                <li>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span>True Singapore clearance (85 to 90 cm door reference and 80 to 90 cm walking lanes) prevents miniaturized toy beds or crammed benches.</span>
                </li>
                <li>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span>Automated architectural verifier catches altered windows, runs a stricter retry automatically, and refunds credits if both renders fail.</span>
                </li>
              </ul>
            </div>

            <div className={styles.lockVisual}>
              <Image
                src="/staging/yard-after.jpg"
                alt="Clean HDB service yard preserving louvre windows, pipework, and washer alcove without synthetic changes."
                width={1200}
                height={900}
                sizes="(max-width: 960px) 92vw, 500px"
                loading="eager"
                unoptimized
              />
              <p className={styles.lockVisualCaption}>
                Declutter Only cleans hanging laundry, buckets, and floor cartons while keeping HDB louvre windows, pipework, and washer alcoves intact.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.bandMuted} aria-labelledby="portals-title">
          <div className={styles.bandInner}>
            <div className={styles.portalSplit}>
              <div>
                <h2 id="portals-title">CEA disclosure, MRT copy, and tracked portal links.</h2>
                <ul className={styles.portalBullets}>
                  <li><strong>Clear CEA labeling:</strong> Export ZIP bundles or publish links with a crisp &ldquo;Virtually staged&rdquo; badge and your agency watermark while keeping unedited originals grouped beside every render.</li>
                  <li><strong>One-tap SG &amp; MY listing copy:</strong> Generate headlines, unit summaries, nearby MRT/LRT stations, schools, expressways, and local amenities grounded to the property address.</li>
                  <li><strong>Channel-tracked microsites:</strong> Publish a branded listing page and track real views, WhatsApp clicks, and enquiries across PropertyGuru, 99.co, EdgeProp, iProperty, Mudah.my, Instagram, and Facebook.</li>
                  <li><strong>Ready for handover:</strong> When your listing signs a lease, keep floor plans and move straight into human-written check-in reports in the same property record.</li>
                </ul>
              </div>

              <figure className={styles.portalFigure}>
                <Image
                  src="/guides/marketing-virtual-staging.jpg"
                  alt="Before and staged bedroom split alongside Kivilo Marketing campaign analytics and enquiry tracking."
                  width={1200}
                  height={760}
                  sizes="(max-width: 960px) 92vw, 540px"
                  loading="eager"
                  unoptimized
                />
                <figcaption>
                  Live listing campaigns track views, staged assets, and direct landlord-ready enquiry counts inside Marketing Studio.
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section id="pricing" className={styles.section} aria-labelledby="pricing-title">
          <div className={styles.sectionIntro}>
            <h2 id="pricing-title">Pricing that rivals standalone staging tools.</h2>
            <p>
              Pro gives Singapore and Malaysia agents {PRO_MONTHLY_STAGINGS} monthly AI staging credits (S${proCreditRate} per Standard photo) for S${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year), plus unlimited active properties, 50 GB storage, and full handover reports. Prefer pay-as-you-go? Buy non-expiring Credit Packs on web starting at S${starterPack.priceSgd}.
            </p>
          </div>

          <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Virtual staging pricing comparison">
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Pricing model</th>
                  <th scope="col">Cost per staged photo</th>
                  <th scope="col">Turnaround</th>
                  <th scope="col">Included workflow</th>
                </tr>
              </thead>
              <tbody>
                {STAGING_COST_COMPARISON.map((row, idx) => (
                  <tr key={row.provider} className={idx === 0 ? styles.highlightRow : undefined}>
                    <th scope="row">
                      {row.provider}
                      <Link className={styles.sourceLink} href={row.sourceUrl}>Source</Link>
                    </th>
                    <td>{row.model}</td>
                    <td>{row.effectiveRate}</td>
                    <td>{row.turnaround}</td>
                    <td>{row.includedExtras}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <aside className={landing.creditPackStrip} aria-label="Staging credit packs and web checkout">
            <div className={landing.creditPackCopy}>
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
            <a href="https://my.kivilo.app/account" className={landing.creditPackBtn}>
              Buy credit pack on web
            </a>
          </aside>

          <p className={landing.pricingTaxNote}>
            Prices in SGD (GST included) or MYR parity (RM 149.90/mo or RM 119.90/mo yearly; packs RM 74.90 / RM 149.90). PayNow, Card, Apple Pay, and Google Pay on web.
          </p>

          <div className={styles.compareLinks}>
            <Link href="/compare/kivilo-vs-virtual-staging-ai">Kivilo vs Virtual Staging AI</Link>
            <Link href="/compare/kivilo-vs-apply-design">Kivilo vs Apply Design</Link>
            <Link href="/compare/kivilo-vs-boxbrownie">Kivilo vs BoxBrownie</Link>
            <Link href="/compare/kivilo-vs-styldod">Kivilo vs Styldod</Link>
          </div>
        </section>

        <section id="questions" className={landing.faq} aria-labelledby="staging-faq-title">
          <div>
            <h2 id="staging-faq-title">Virtual staging questions.</h2>
            <p>Need help with a listing or credit balance? <Link href="https://my.kivilo.app/support">Chat with us</Link></p>
          </div>
          <div className={landing.faqList}>
            {virtualStagingArticle.questions.map(({ question, answer }) => (
              <details key={question} name="staging-faq">
                <summary>
                  {question}
                  <span aria-hidden="true">
                    <PlusIcon size={20} />
                  </span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={landing.resources} aria-labelledby="staging-guides-title">
          <div>
            <h2 id="staging-guides-title">Singapore staging guides.</h2>
            <p>Practical tips for honest virtual staging, batching 30 photos, and CEA rules.</p>
          </div>
          <nav aria-label="Virtual staging guides">
            {virtualStagingArticle.related.map((link) => (
              <Link key={link.href} href={link.href}>
                {link.label} <span aria-hidden="true"><ArrowRightIcon /></span>
              </Link>
            ))}
          </nav>
        </section>

        <section id="get-started" className={styles.closingDark} data-dark-surface="true" aria-labelledby="staging-start-title">
          <div className={landing.closingInner}>
            <p className={styles.closingEyebrow}>Stage every room. Keep every handover tight.</p>
            <h2 id="staging-start-title">
              Start free.<br />
              Try <span className={styles.inlineMark} aria-hidden="true"><KiviloMark size={52} /></span> Kivilo.
            </h2>
            <div className={landing.closingActions}>
              <a href="https://my.kivilo.app/login?next=/studio" className={landing.closingWhiteBtn}>
                Stage your own room free ({FREE_MONTHLY_STAGINGS} one-time trial credits)
              </a>
              <span className={styles.closingSubNote}>
                {FREE_MONTHLY_STAGINGS} one-time trial staging credits, unlimited instant HDR, and {FREE_ACTIVE_PROPERTIES} active properties free.
              </span>
              <StoreButtons dark campaign="kivilo_web_staging" />
            </div>
          </div>

          <footer className={landing.footerShell}>
            <div className={landing.footerTop}>
              <div>
                <Link className={landing.footerWordmark} href="/" aria-label="Kivilo home">
                  <KiviloMark size={30} />kivilo
                </Link>
                <p>Property condition records and virtual staging for Singapore and Malaysia agents.</p>
                <p className={landing.footerEmail}>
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
            <div className={landing.footerBottom}>
              <span>© {new Date().getFullYear()} Kivilo</span>
              <span>Made in Singapore. Built for property agents.</span>
            </div>
          </footer>
        </section>
      </main>
    </ScrollScene>
  )
}
