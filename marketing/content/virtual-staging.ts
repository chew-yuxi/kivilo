import {
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  FREE_DAILY_LISTING_COPIES,
  FREE_MARKETING_ORIGINALS_PER_PROPERTY,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MARKETING_ORIGINALS_PER_PROPERTY,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_COST,
  STAGING_CREDIT_PACKS,
} from '../../src/lib/plan-limits'
import type { ResourceArticle } from './types'

const proRatePerCredit = (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)
const proRate2k = ((PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS) * STAGING_CREDIT_COST.STUDIO_HD).toFixed(2)
const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
const unitPack = STAGING_CREDIT_PACKS.CREDITS_25

export const STAGING_STYLES = [
  {
    id: 'modern-condo',
    name: 'Modern Condo',
    tag: 'Interiors',
    summary: 'Clean neutral upholstery, warm timber accents, and measured floor clearance tailored to Singapore and Malaysia condominiums.',
    sampleSrc: '/staging/living-after.jpg',
    sampleAlt: 'Modern Condo virtual staging in a Singapore living room preserving the sliding glass balcony doors.',
  },
  {
    id: 'japandi',
    name: 'Japandi',
    tag: 'Bedrooms & living',
    summary: 'Light oak timber, low-profile linen seating, warm off-white textiles, and generous walking paths for compact HDB and condo rooms.',
    sampleSrc: '/staging/bedroom-after.jpg',
    sampleAlt: 'Japandi virtual staging in a Singapore bedroom keeping the HDB window and air-conditioning unit intact.',
  },
  {
    id: 'luxury-landed',
    name: 'Luxury Landed',
    tag: 'GCB & landed',
    summary: 'Tailored hotel-grade linen, walnut and marble finishes, and brass lighting sized honestly to the existing room frame.',
    sampleSrc: '/staging/living-after.jpg',
    sampleAlt: 'Tailored luxury residential styling with clean spatial proportions.',
  },
  {
    id: 'minimalist',
    name: 'Minimalist',
    tag: 'Compact layouts',
    summary: 'Bare essential geometry in calm neutral tones that shows floor area clearly without crowding narrow bedrooms or studies.',
    sampleSrc: '/staging/bedroom-after.jpg',
    sampleAlt: 'Minimalist Singapore bedroom arrangement showing open floor area.',
  },
  {
    id: 'declutter-only',
    name: 'Declutter Only',
    tag: 'Tenanted units',
    summary: 'Clears moving boxes, drying racks, toiletries, bottles, and tangled cords from occupied units without adding synthetic furniture.',
    sampleSrc: '/staging/kitchen-after.jpg',
    sampleAlt: 'Declutter Only render of a Singapore kitchen counter keeping original cabinets, sink, stove, and window unchanged.',
  },
  {
    id: 'day-to-dusk',
    name: 'Blue Sky & Twilight',
    tag: 'Balconies & facades',
    summary: 'Shifts overcast exterior skies to crisp blue sky or warm twilight glow while keeping railings, glass, and unit views untouched.',
    sampleSrc: '/staging/balcony-twilight-after.jpg',
    sampleAlt: 'Singapore condominium balcony rendered in Blue Sky & Twilight with warm ceiling downlights, glass railing, and clear dusk skyline.',
  },
] as const

export const DROP_AND_GO_STEPS = [
  {
    step: '01',
    title: 'Drop up to 30 listing photos',
    detail: 'Drag and drop up to 30 room photos on web or tap Add photos on iPhone and Android. Leave room labels on Auto and Kivilo classifies Living room, Master bedroom, Kitchen, Balcony, and more automatically.',
  },
  {
    step: '02',
    title: 'Confirm Smart defaults',
    detail: 'Interiors adopt your chosen furnishing style, balconies and exteriors switch to Blue Sky & Twilight automatically, and kitchens or bathrooms are skipped by default unless you tap to declutter them.',
  },
  {
    step: '03',
    title: 'Background workers + window lock',
    detail: 'Four parallel workers render in the background so you can leave the screen. Every render runs through an automated architectural verifier that rejects altered windows or openings, retries once, and refunds credits automatically if any issue remains.',
  },
  {
    step: '04',
    title: 'Review splits, export ZIP, or publish',
    detail: 'Scrub interactive Before/After splits photo by photo, export a ZIP bundle with optional CEA "Virtually staged" badges and your watermark, or publish a tracked listing page with nearby MRT and 1 km school copy.',
  },
] as const

export const STAGING_COST_COMPARISON = [
  {
    provider: 'Kivilo Pro',
    model: `S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo billed yearly)`,
    effectiveRate: `S$${proRatePerCredit}/photo (${PRO_MONTHLY_STAGINGS} credits/mo)`,
    turnaround: 'Seconds (batch of 30 in parallel)',
    includedExtras: 'Unlimited free HDR, batch Smart defaults, auto window verifier + refund, AI MRT/school listing copy, tracked listing links, 60-second room walkthrough videos, plus unlimited signed handovers and 50 GB storage',
    sourceLabel: 'Kivilo product facts',
    sourceUrl: '/product',
  },
  {
    provider: 'Kivilo Credit Packs',
    model: `One-time pack (S$${starterPack.priceSgd} or S$${unitPack.priceSgd}, no subscription)`,
    effectiveRate: `S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo (${starterPack.credits} credits) or S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo (${unitPack.credits} credits)`,
    turnaround: 'Seconds (credits never expire)',
    includedExtras: 'Pay-as-you-go staging credits on web with unlimited free HDR, window verification + refund, and CEA disclosure badges',
    sourceLabel: 'Kivilo product facts',
    sourceUrl: '/product',
  },
  {
    provider: 'Kivilo Free',
    model: 'S$0, no credit card',
    effectiveRate: `${FREE_MONTHLY_STAGINGS} one-time trial staging credits + unlimited HDR`,
    turnaround: 'Seconds',
    includedExtras: `Up to ${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_DAILY_LISTING_COPIES} verified listing copies/day, ${FREE_CLIENT_CHECKS} CEA client checks, full handover tools, up to ${FREE_MARKETING_ORIGINALS_PER_PROPERTY} marketing photos per property`,
    sourceLabel: 'Kivilo product facts',
    sourceUrl: '/product',
  },
  {
    provider: 'Virtual Staging AI',
    model: 'Subscription (US$16 to US$79/mo billed yearly)',
    effectiveRate: 'US$0.53 to US$2.67/photo (Professional 60/mo = US$39/mo yearly)',
    turnaround: 'About 10 seconds',
    includedExtras: 'Furniture removal, 50+ styles, unlimited regenerations; standalone staging only with no SG listing copy or tenancy handover',
    sourceLabel: 'Virtual Staging AI pricing',
    sourceUrl: 'https://www.virtualstagingai.app/prices',
  },
  {
    provider: 'Apply Design',
    model: 'Prepaid Apply Coins (US$7 to US$10/coin)',
    effectiveRate: 'US$10.50 to US$15/photo Auto (1.5 coins) or US$7 to US$10 DIY (1 coin)',
    turnaround: '10 to 15 minutes',
    includedExtras: 'Manual drag-and-drop catalog, 360 support, multi-angle consistency, first image free',
    sourceLabel: 'Apply Design pricing',
    sourceUrl: 'https://www.applydesign.io/pricing',
  },
  {
    provider: 'BoxBrownie',
    model: 'Pay per image (human editors)',
    effectiveRate: 'US$30/photo staging (plus US$5 to US$10 item removal, US$5 day-to-dusk, US$2 HDR)',
    turnaround: 'Up to 48 hours',
    includedExtras: 'Human editors and revisions; floor plan redraws US$30 to US$40 extra',
    sourceLabel: 'BoxBrownie pricing',
    sourceUrl: 'https://www.boxbrownie.com/pricing',
  },
  {
    provider: 'Styldod',
    model: 'Pay per image (designer staging)',
    effectiveRate: 'US$16/photo (8+ images) or US$23/photo (under 8 images)',
    turnaround: '24 to 48 hours',
    includedExtras: 'Unlimited revisions; item removal and day-to-dusk billed separately',
    sourceLabel: 'Styldod virtual staging',
    sourceUrl: 'https://www.styldod.com/virtual-staging',
  },
] as const

export const virtualStagingArticle: ResourceArticle = {
  slug: 'virtual-staging',
  category: 'staging',
  title: 'Virtual staging for Singapore and Malaysia property listings',
  description: `Stage up to 30 listing photos at once with window-locked AI, free HDR lighting polish, CEA disclosure badges, and tracked listing links. ${FREE_MONTHLY_STAGINGS} one-time trial staging credits, pay-as-you-go packs from S$${starterPack.priceSgd}, or ${PRO_MONTHLY_STAGINGS} credits monthly on Pro (S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly).`,
  published: '2026-12-06',
  updated: '2026-12-12',
  summary: `Kivilo Marketing Studio combines Drop & Go batch virtual staging (up to 30 photos per batch), unlimited free HDR photo polish, automated window-and-opening architectural verification, CEA "Virtually staged" labeling, Singapore MRT and 1 km school listing copy, and tracked listing links inside the same app that runs your signed rental handovers. Free includes ${FREE_MONTHLY_STAGINGS} one-time trial staging credits and unlimited HDR; pay-as-you-go packs start at S$${starterPack.priceSgd} (${starterPack.credits} credits) or S$${unitPack.priceSgd} (${unitPack.credits} credits, never expire); Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year) for ${PRO_MONTHLY_STAGINGS} monthly credits (S$${proRatePerCredit} per Standard photo).`,
  summarySources: [
    { label: 'Kivilo product facts and plan limits', url: 'https://kivilo.app/product' },
    { label: 'CEA virtual staging guidelines in Singapore', url: 'https://kivilo.app/guides/cea-virtual-staging-rules-singapore' },
  ],
  heroFigure: {
    src: '/staging/living-after.jpg',
    alt: 'Virtually staged Singapore condominium living room keeping the original sliding balcony doors and cove ceiling intact.',
    caption: 'True-scale Modern Condo staging in Kivilo preserves every balcony window, wall corner, and floor grid line.',
    width: 1200,
    height: 900,
  },
  introduction: [
    'Most AI virtual staging apps distort compact HDB bedrooms with toy-sized beds, plaster over sheer-curtained windows with fake wall art, or force agents to juggle three separate subscriptions for staging, copywriting, and check-in reports. Kivilo builds virtual staging specifically for Singapore and Malaysia residential workflows, calibrated against real doorway widths (85 to 90 cm), 80 to 90 cm walking clearance, air-conditioning units, and strict window preservation.',
    'Start marketing any property even before a tenancy agreement is signed. Upload originals straight from your phone camera roll, run Drop & Go staging across the whole unit, export CEA-compliant portal photos in a ZIP archive, or publish a tracked listing page for PropertyGuru, 99.co, EdgeProp, SRX, Instagram, Facebook, and WhatsApp.',
  ],
  sections: [
    {
      id: 'six-styles-and-hdr',
      title: 'Six residential styles plus unlimited free HDR enhancement',
      paragraphs: [
        'Every original listing photo gets unlimited instant HDR lighting polish for 0 credits. It lifts dark indoor shadows and sharpens architectural lines without altering pixels with generative AI.',
        'When you want to furnish a vacant unit or declutter a tenanted flat, pick from six purpose-built presets: Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only (clears boxes, laundry, and cords without adding furniture), and Blue Sky & Twilight for balconies and facades.',
      ],
      bullets: [
        `Standard quality (1K): ${STAGING_CREDIT_COST.STANDARD} credit per photo for fast portal previews and drafts.`,
        `Studio HD quality (2K): ${STAGING_CREDIT_COST.STUDIO_HD} credits per photo for sharp hero listing visuals.`,
        'HDR lighting polish: 0 credits, unlimited across both Free and Pro plans.',
      ],
      figure: {
        src: '/staging/bedroom-after.jpg',
        alt: 'Virtually staged Japandi bedroom keeping the original HDB window, wall aircon unit, and wardrobe unchanged.',
        caption: 'Bedroom staged in Japandi style while locking the HDB window span, aircon trunking, and built-in wardrobe.',
        width: 1200,
        height: 900,
      },
    },
    {
      id: 'drop-and-go-batch',
      title: 'Drop & Go batch staging for up to 30 photos at once',
      paragraphs: [
        'Instead of uploading and tuning rooms one by one, agents can drop up to 30 photos into one batch on web or mobile. Auto room detection identifies Living room, Master bedroom, Bedroom, Kitchen, Bathroom, Balcony, Study, Foyer, or Exterior automatically.',
        'Smart defaults stage living rooms and bedrooms in your chosen look, switch balconies and facades to Blue Sky & Twilight, and skip kitchens and bathrooms by default unless you tap to run Declutter Only. Four parallel background workers process the batch even if you leave the screen, refunding credits automatically for any item that cannot pass architectural checks.',
      ],
      bullets: DROP_AND_GO_STEPS.map((item) => `${item.step} ${item.title}: ${item.detail}`),
    },
    {
      id: 'window-and-scale-lock',
      title: 'Pixel-locked windows, true Singapore proportions, and automatic verification',
      paragraphs: [
        'Altering windows, hiding built-in fixtures, or shrinking beds to make a room look larger can violate portal rules and mislead buyers or tenants. Kivilo locks camera focal length, wall seams, aircon units, built-in wardrobes, and every window or sheer-curtained opening in its original pixel span.',
        'After generating a render, an automated architectural verifier compares the staged image side-by-side with your original photo. If any window, balcony glass, or structural opening was covered, narrowed, or invented, Kivilo automatically triggers a stricter correction retry. If the retry still fails, Kivilo deletes the flawed output and refunds your credits automatically.',
      ],
      figure: {
        src: '/staging/kitchen-after.jpg',
        alt: 'Declutter Only kitchen render removing countertop bottles and appliances while keeping original cabinetry, stove, sink, and window view.',
        caption: 'Declutter Only clears lived-in countertop items while leaving every built-in cabinet, sink, and window view intact.',
        width: 1200,
        height: 900,
      },
    },
    {
      id: 'cea-copy-and-portal-blast',
      title: 'CEA-ready disclosure, AI MRT/school copy, and tracked portal links',
      paragraphs: [
        'Exported and published staged photos can carry Kivilo’s crisp "Virtually staged" disclosure badge and your custom agency branding watermark, while original untouched photographs stay grouped right beside every staged variant so clients always see the real condition.',
        'Generate Singapore/Malaysia listing headlines, property descriptions, nearby MRT stations, 1 km primary schools, and shopping conveniences in one tap, then share channel-tracked links for PropertyGuru, 99.co, EdgeProp, SRX, WhatsApp, Instagram, and Facebook to prove real enquiry and view counts to landlords.',
      ],
    },
    {
      id: 'pricing-and-competitors',
      title: 'Transparent SGD pricing that replaces standalone staging subscriptions',
      paragraphs: [
        `Free accounts include ${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} one-time trial staging credits (enough for a 2K Studio HD hero plus a Standard render, or a 3-room batch), unlimited instant HDR lighting polish, ${FREE_DAILY_LISTING_COPIES} verified listing copies/day, ${FREE_CLIENT_CHECKS} CEA client checks, and up to ${FREE_MARKETING_ORIGINALS_PER_PROPERTY} marketing originals per property with no credit card.`,
        `Agents who prefer pay-as-you-go staging without a subscription can buy non-expiring Credit Packs on web: ${starterPack.name} (${starterPack.credits} credits for S$${starterPack.priceSgd}, S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo) or ${unitPack.name} (${unitPack.credits} credits for S$${unitPack.priceSgd}, S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo).`,
        `Pro costs S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year) and unlocks ${PRO_MONTHLY_STAGINGS} monthly AI staging credits (S$${proRatePerCredit} per Standard photo, S$${proRate2k} per 2K Studio HD photo), unlimited active properties, up to ${PRO_MARKETING_ORIGINALS_PER_PROPERTY} marketing originals per property, 60-second room walkthrough videos, unlimited verified listing copy and CEA client checks, 50 GB storage per seat, Teams billed on web, and the complete signed check-in to check-out handover suite.`,
      ],
    },
  ],
  questions: [
    {
      question: 'How much does Kivilo virtual staging cost compared to other tools?',
      answer: `Free includes ${FREE_MONTHLY_STAGINGS} one-time trial staging credits and unlimited free HDR lighting polish. Pay-as-you-go Credit Packs on web cost S$${starterPack.priceSgd} for ${starterPack.credits} credits (S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo) or S$${unitPack.priceSgd} for ${unitPack.credits} credits (S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo) and never expire. Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly) for ${PRO_MONTHLY_STAGINGS} monthly staging credits (S$${proRatePerCredit} per Standard credit, 2 credits for 2K Studio HD), plus unlimited active properties, 50 GB storage, and full signed handover reports.`,
    },
    {
      question: 'Does Kivilo alter windows, room dimensions, or permanent fixtures?',
      answer: 'No. Kivilo locks camera geometry, wall corners, air-conditioning units, wardrobes, doors, and every window or sheer-curtained opening. Every render is checked by an automated architectural verifier against the original photo, retried once if a window or opening shifted, and refunded automatically if both attempts fail.',
    },
    {
      question: 'Can I stage an entire property listing in one batch?',
      answer: 'Yes. Drop & Go batch staging lets you queue up to 30 photos at once with mixed room styles. Smart defaults apply your chosen interior style, switch balconies and exteriors to Blue Sky & Twilight, and skip kitchens and bathrooms unless you choose Declutter Only.',
    },
    {
      question: 'Is virtually staged photography compliant with Singapore CEA guidelines?',
      answer: 'Virtually staged photos in Singapore should clearly disclose digital enhancement, preserve true room proportions and permanent structures, avoid hiding defects, and appear alongside unedited actual photos with accurate agent and agency particulars. Kivilo applies an optional "Virtually staged" badge and keeps originals linked beside staged views; agents remain responsible for owner consent and accurate listing details.',
    },
    {
      question: 'What is the difference between Standard (1 credit) and Studio HD (2 credits)?',
      answer: 'Standard uses 1 credit to generate fast 1K staged renders suited for drafts and quick previews. Studio HD uses 2 credits for crisp 2K renders suited for primary hero photos on PropertyGuru, 99.co, or landlord presentations.',
    },
    {
      question: 'Can I declutter a tenanted room without adding fake furniture?',
      answer: 'Yes. Select Declutter Only to clear loose boxes, drying racks, laundry baskets, toiletries, bottles, and visible cables while preserving existing fixtures and keeping the room clean and honest.',
    },
    {
      question: 'What happens to original photos after staging?',
      answer: 'Every staged photo stays grouped with its untouched original photo in Marketing Studio and in ZIP exports. You never overwrite your evidence originals, and condition reports remain strictly human-written from real unedited photographs.',
    },
    {
      question: 'Do I have to run an active rental handover to use Marketing Studio?',
      answer: 'No. You can create a pre-lease or sale property purely for Marketing & listing, upload photos, stage rooms, generate nearby MRT and 1 km school copy, and publish a tracked listing microsite without starting a check-in inspection.',
    },
  ],
  related: [
    { label: 'Kivilo vs Virtual Staging AI', href: '/compare/kivilo-vs-virtual-staging-ai' },
    { label: 'Kivilo vs Apply Design', href: '/compare/kivilo-vs-apply-design' },
    { label: 'Kivilo vs BoxBrownie', href: '/compare/kivilo-vs-boxbrownie' },
    { label: 'Kivilo vs Styldod', href: '/compare/kivilo-vs-styldod' },
    { label: 'Virtual staging for Singapore HDB, condo and landed listings', href: '/guides/virtual-staging-singapore-guide' },
    { label: 'CEA ethical advertising rules for virtual staging in Singapore', href: '/guides/cea-virtual-staging-rules-singapore' },
    { label: 'How to virtually stage an entire property listing in minutes', href: '/guides/batch-virtual-staging-property-listings' },
  ],
}
