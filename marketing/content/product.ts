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

const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
const unitPack = STAGING_CREDIT_PACKS.CREDITS_25
const proRatePerCredit = (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)

export const product: ResourceArticle = {
  slug: 'product',
  title: 'Kivilo product facts: virtual staging, CEA compliance and rental handovers',
  description: `What Kivilo does, platforms, pricing (Free, Pay-as-you-go Credit Packs from S$${starterPack.priceSgd}, and S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly Pro with ${PRO_MONTHLY_STAGINGS} AI staging credits), Drop & Go virtual staging, CEA Forms 3/4/7/8, PMLPFTF CDD/UCPDD, Annex A, Share to Kivilo, offline capture and signed check-in to check-out handovers.`,
  published: '2026-10-25',
  updated: '2026-12-23',
  summary: `Kivilo is a real estate virtual staging, Singapore CEA compliance, and rental handover platform built in Singapore by NotTooSweetLabs Pte. Ltd. It unites Marketing Studio (Drop & Go batch virtual staging, free HDR, AI MRT/school listing copy, and tracked listing links), Singapore CEA workflows (Prescribed Forms 3/4/7/8, Annex A foreign pass checklists, June 2025 PMLPFTF CDD/UCPDD screening, and Share to Kivilo PDF intake), and human-written check-in and check-out condition reports with signed deposit statements.`,
  introduction: [
    'This is Kivilo’s first-party product reference, maintained by NotTooSweetLabs Pte. Ltd. in Singapore. It documents live capabilities, pricing, plan allowances, and explicit boundaries across web (my.kivilo.app), iOS, and Android.',
  ],
  sections: [
    {
      id: 'availability',
      title: `Platforms, Free plan, Credit Packs and S$${PRO_PRICE_SGD_PER_SEAT} Pro plan`,
      paragraphs: [
        'Kivilo runs in a browser as an installable web app at my.kivilo.app, on iPhone through the Singapore App Store, and on Android through Google Play. Download links live at kivilo.app/app. Support inquiries go to support@kivilo.app.',
        `The Free plan includes ${FREE_ACTIVE_PROPERTIES} active properties, ${FREE_MONTHLY_STAGINGS} one-time trial virtual staging credits, unlimited free instant HDR lighting polish, ${FREE_DAILY_LISTING_COPIES} verified listing copies/day, ${FREE_CLIENT_CHECKS} CEA client checks, 1 GB storage, and up to ${FREE_MARKETING_ORIGINALS_PER_PROPERTY} marketing originals per property, with no credit card required.`,
        `Pay-as-you-go Credit Packs on web require no subscription and never expire: ${starterPack.name} (${starterPack.credits} credits for S$${starterPack.priceSgd}, S$${starterPack.pricePerCreditSgd.toFixed(2)}/photo) and ${unitPack.name} (${unitPack.credits} credits for S$${unitPack.priceSgd}, S$${unitPack.pricePerCreditSgd.toFixed(2)}/photo).`,
        `The Pro plan costs S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year) and includes unlimited active properties and renewals, ${PRO_MONTHLY_STAGINGS} monthly AI staging credits (S$${proRatePerCredit} per Standard credit), 30-photo Drop & Go batches, 60-second room walkthrough videos, unlimited free HDR, unlimited verified listing copy and CEA client checks, up to ${PRO_MARKETING_ORIGINALS_PER_PROPERTY} marketing originals per property, 50 GB storage per seat, and Teams billed on web.`,
      ],
      sources: [
        { label: 'Android app on Google Play', url: 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo' },
        { label: 'iPhone app on the App Store', url: 'https://apps.apple.com/sg/app/kivilo/id6821514302' },
        { label: 'Kivilo support', url: 'https://my.kivilo.app/support' },
      ],
    },
    {
      id: 'virtual-staging',
      title: 'Virtual staging, Drop & Go batching and listing marketing',
      paragraphs: [
        `Marketing Studio supports pre-lease, rental, and sale properties. Agents upload room photos (with optional Auto room detection) and apply unlimited free HDR lighting polish or AI virtual staging across six styles: Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, and Blue Sky & Twilight. Standard 1K renders cost ${STAGING_CREDIT_COST.STANDARD} credit and Studio HD 2K renders cost ${STAGING_CREDIT_COST.STUDIO_HD} credits.`,
        'Drop & Go batch staging lets agents queue up to 30 photos at once with mixed room styles and Smart defaults (interiors staged, balconies set to Blue Sky & Twilight, kitchens and bathrooms skipped unless chosen). Four parallel background workers render safely while the user leaves the screen. Every render is checked by an automated architectural verifier that protects original windows, glass doors, curtains, and room openings, retries once on any shift, and refunds credits automatically if both attempts fail.',
        'Staged exports support optional CEA "Virtually staged" labels and custom agent branding watermarks, plus ZIP download. Agents can also generate Singapore/Malaysia listing copy (headlines, summary, nearby MRT stations, and 1 km primary schools) and publish tracked listing links with enquiry capture and PropertyGuru, 99.co, EdgeProp, SRX, WhatsApp, Instagram, and Facebook blast tracking.',
      ],
      sources: [{ label: 'Kivilo Virtual Staging', url: 'https://kivilo.app/virtual-staging' }],
    },
    {
      id: 'cea-compliance',
      title: 'Singapore CEA Forms 3/4/7/8, Annex A, PMLPFTF CDD/UCPDD and renewals',
      paragraphs: [
        'For Singapore residential leases and renewals, Kivilo supports CEA Prescribed Estate Agency Agreements (Forms 3, 4, 7, and 8) with 3-calendar-month exclusive caps, continuation / pink overflow sheets, immediate client signed copies, and CEA Annex A foreign tenant and occupier pass verification checklists (linking ICA iEnquiry, FileSG Verify for Digital LTPs, and MOM SGWorkPass).',
        'Kivilo’s Customer Due Diligence suite follows CEA’s 30 June 2025 PMLPFTF Regulations across Client CDD (Forms A1, A2, B, C, D) and Unrepresented Counterparty Due Diligence (Forms U1, U2, U5, U6), including Beneficial Owner records, acting-on-behalf checks, automated PEP and sanctions screening, and 5-year Regulation 14 PDF archiving. Sensitive NRIC, FIN, passport, and UEN values are encrypted at rest, masked across UI, API, and email previews, and decrypted strictly onto official CEA submission PDFs.',
        'On iOS and Android (version 1.0.4+), agents can use Share to Kivilo directly from OneDrive, Files, or WhatsApp to send a Tenancy Agreement PDF into Kivilo, auto-scan key renewal dates and party details, and launch CEA forms and handover records with minimal retyping.',
      ],
      sources: [
        { label: 'Singapore CEA Forms & PMLPFTF CDD Readiness Checker', url: 'https://kivilo.app/tools/cea-cdd-pmlpftf-checklist' },
        { label: 'CEA PMLPFTF 2025 CDD & UCPDD guide', url: 'https://kivilo.app/guides/cea-pmlpftf-2025-cdd-ucpdd-guide-singapore' },
      ],
    },
    {
      id: 'check-in',
      title: 'Check-in: human-written inventory, floor plans and signatures',
      paragraphs: [
        'Kivilo strictly separates AI listing tools from condition reporting: AI is never used to draft room inventories, interpret defects, or decide damage versus fair wear. The inspector writes every inventory line (starting from editable Fully furnished, Partially furnished, or Unfurnished rows) and reviews every room against real photographs.',
        'Inspectors can upload multi-level floor plans (images or PDF pages), pin inspected rooms directly onto the layout, and mark photos with non-destructive circles, arrows, and freehand strokes while keeping original photos intact (with Save to phone library available on mobile).',
        'Sending a report for signature freezes its inventory and agreed photos. Landlord and tenant sign on the agent’s device or through their own account via emailed 6-digit verification codes. Completed reports deliver a signed PDF (or authenticated download link for large reports) and can share via a private, revocable link. Unsigned signature requests can be recalled to resume editing, immediately invalidating earlier links.',
      ],
    },
    {
      id: 'poor-signal',
      title: 'What works with poor signal',
      paragraphs: [
        'Inspection media is written to the device queue (IndexedDB on web, local storage on native apps) the instant it is captured and only clears after object storage confirms receipt. Failed uploads increment attempts and retry automatically when connectivity returns. Keep the app and local site data intact until uploads drain.',
        'This is durable offline media capture rather than an offline-everything guarantee: sending reports for signature, running AI virtual staging, and collecting signatures require an active network connection.',
      ],
    },
    {
      id: 'tenancy',
      title: 'During the tenancy: repairs, documents, teams and 30-day restore',
      paragraphs: [
        'During an active tenancy, parties can log move-in defects, track repairs with contractor photos and minor-repair caps, upload tenancy agreements and supporting documents into an encrypted vault separate from condition reports, and record acknowledged mid-tenancy appliance or fixture addenda.',
        'Teams and agencies manage Personal vs Team workspaces cleanly with role-based permissions (Owners, Managers, and Agents), email collaborator sharing per tenancy, an append-only Property History audit log, and a 30-day restore Bin for draft deletions.',
      ],
    },
    {
      id: 'check-out',
      title: 'Check-out, dated updates and deposit statements',
      paragraphs: [
        'A check-out starts from the frozen signed check-in and any mutually acknowledged addenda, keeping each original line and linked check-in photograph beside today’s observations. Completed check-outs support dated, photo-backed updates without changing the original visit’s inventory or signatures.',
        'Agents can publish a dated check-out assessment and deposit statement showing proposed deductions, which the landlord and tenant can agree to or dispute with reasons on web, mobile app, and PDF. Kivilo records the assessment and party responses; it does not hold or transfer deposit funds or adjudicate legal outcomes.',
      ],
    },
    {
      id: 'privacy-verification',
      title: 'Private records and SHA-256 PDF verification',
      paragraphs: [
        'Working property records, supporting documents, and signing portals are private and protected in the data layer. Public pages on kivilo.app contain zero customer data.',
        'The public PDF verifier at my.kivilo.app/verify checks a PDF file’s SHA-256 fingerprint locally in the browser against issued Kivilo reports without uploading the document. A match confirms document authenticity against what was issued, not the accuracy of an inspection or a legal ruling.',
      ],
      sources: [
        { label: 'Check an issued report PDF', url: 'https://my.kivilo.app/verify' },
        { label: 'Privacy policy', url: 'https://my.kivilo.app/privacy' },
      ],
    },
  ],
  questions: [
    {
      question: 'Where does Kivilo use AI, and where does a human always write the record?',
      answer: 'Kivilo uses AI strictly for Marketing Studio (virtual staging, auto room detection, architectural verification, and MRT/school listing copy) and optional Support chat. Condition inventories, photo annotations, and check-out damage-versus-fair-wear assessments are always written by the human inspector.',
    },
    {
      question: `What is included in Kivilo Pro at S$${PRO_PRICE_SGD_PER_SEAT}/month?`,
      answer: `Pro (S$${PRO_PRICE_SGD_PER_SEAT}/month per seat, or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year) includes unlimited active properties, ${PRO_MONTHLY_STAGINGS} monthly AI virtual staging credits, 30-photo Drop & Go batches, 60-second room walkthrough videos, unlimited free HDR lighting polish, unlimited verified listing copy and CEA client checks, up to ${PRO_MARKETING_ORIGINALS_PER_PROPERTY} marketing originals per property, 50 GB storage per seat, Teams billed on web, and unlimited rental check-in, maintenance, and check-out workflows.`,
    },
    {
      question: 'Where can I see the condition report format and virtual staging before signing up?',
      answer: 'Visit kivilo.app/virtual-staging for interactive Before/After room comparisons, and open the illustrative property condition report PDF on kivilo.app to see the exact report layout with fictional data and signatures.',
    },
  ],
  related: [
    { label: 'Singapore CEA Forms & PMLPFTF CDD Readiness Checker', href: '/tools/cea-cdd-pmlpftf-checklist' },
    { label: 'CEA PMLPFTF 2025 CDD & UCPDD guide', href: '/guides/cea-pmlpftf-2025-cdd-ucpdd-guide-singapore' },
    { label: 'Explore Kivilo Virtual Staging', href: '/virtual-staging' },
    { label: 'Kivilo vs PropWiz', href: '/compare/kivilo-vs-propwiz' },
    { label: 'Kivilo vs ElumiHome', href: '/compare/kivilo-vs-elumi-home' },
    { label: 'Compare Kivilo with other platforms', href: '/compare' },
  ],
}
