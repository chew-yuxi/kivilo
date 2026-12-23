import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_COST,
  STAGING_CREDIT_PACKS,
} from "../../src/lib/plan-limits"
import type { ResourceArticle } from "./types"

const proRatePerCredit = (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)
const proRate2k = (
  (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS) *
  STAGING_CREDIT_COST.STUDIO_HD
).toFixed(2)
const proFiveCreditCost = ((PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS) * 10).toFixed(2)
const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
const unitPack = STAGING_CREDIT_PACKS.CREDITS_25
const kiviloPublishedPricingSummary = `Kivilo publishes transparent SGD pricing upfront: Free covers up to ${FREE_ACTIVE_PROPERTIES} active properties and ${FREE_MONTHLY_STAGINGS} free staging credits; Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/year) for unlimited active properties, ${PRO_MONTHLY_STAGINGS} monthly staging credits, 60-second room videos, and 50 GB storage, with Teams billed on web and pay-as-you-go credit packs from S$${starterPack.priceSgd}.`

const reportAndRunProduct = {
  label: "Report and Run: photo reporting",
  url: "https://www.reportandrun.com/",
}
const propWizHome = {
  label: "PropWiz Singapore: property AI and agent platform",
  url: "https://www.propwiz.sg/",
}
const propWizPricing = {
  label: "PropWiz: pricing and subscription tiers",
  url: "https://www.propwiz.sg/pricing",
}
const elumiHomeMain = {
  label: "ElumiHome: AI interior design and virtual staging for Singapore homes",
  url: "https://www.elumihome.com/",
}
const elumiHomePricing = {
  label: "ElumiHome: Singapore pricing plans",
  url: "https://www.elumihome.com/pricing",
}
const reportAndRunManual = {
  label: "Report and Run: report structure",
  url: "https://docs.reportandrun.com/manual/report-and-run/content/reports",
}
const reportAndRunFollowUp = {
  label: "Report and Run guide to follow-up photos and before-and-after images",
  url: "https://docs.reportandrun.com/manual/report-and-run-integrate/content/images/add-follow-up-image",
}
const reportAndRunCloud = {
  label: "Report and Run Cloud: sharing and collaboration",
  url: "https://www.reportandrun.com/cloud/send.html",
}
const inventoryBaseFeatures = {
  label: "InventoryBase: features",
  url: "https://inventorybase.co.uk/features/",
}
const inventoryBaseResidential = {
  label: "InventoryBase: residential inspections",
  url: "https://inventorybase.co.uk/residential/",
}
const kapturProduct = {
  label: "Kaptur’s reporting software and Konnect service",
  url: "https://kaptursoftware.co.uk/",
}
const inventoryHiveTenantGuide = {
  label: "Inventory Hive’s tenant guide to receiving and reviewing an inventory",
  url: "https://app.inventoryhive.co.uk/documents/guides/paperless-process-tenant-guide.pdf",
}
const inventoryHiveProduct = {
  label: "Inventory Hive: inventory and inspection software",
  url: "https://www.inventoryhive.co.uk/",
}
const inventoryHiveApp = {
  label: "Inventory Hive: property inventory app",
  url: "https://www.inventoryhive.co.uk/property-inventory-app",
}
const chappsProduct = {
  label: "Chapps: Rental Inspector",
  url: "https://www.rentalinspectionapp.com/",
}
const chappsCheckOut = {
  label: "Chapps: starting a check-out from a check-in",
  url: "https://support.chapps.com/en/knowledgecenter/how-do-i-schedule-a-move-out-based-on-a-previous-move-in",
}
const chappsDelivery = {
  label: "Chapps: report delivery",
  url: "https://support.chapps.com/en/knowledgecenter/how-are-the-rental-reports-sent",
}
const chappsCorrections = {
  label: "Chapps guide to revising a finished inspection",
  url: "https://support.chapps.com/en/knowledgecenter/how-can-i-post-process-an-inspection-report",
}
const zInspectorMoveIn = {
  label: "zInspector guide to tenant move-in inspections",
  url: "https://support.zinspector.com/article/13-4-tenant-completed-move-in/",
}
const zInspectorComparison = {
  label: "zInspector guide to side-by-side comparison reports",
  url: "https://support.zinspector.com/article/move-out-comparison/",
}
const propertyInspectPhotos = {
  label: "Property Inspect guide to comparison photos",
  url: "https://support.propertyinspect.com/en/articles/9117626-comparison-photos-on-move-out-reports",
}
const propertyInspectClose = {
  label: "Property Inspect guide to closing reports",
  url: "https://support.propertyinspect.com/en/articles/5667408-how-to-close-inspection-reports",
}
const chappsRoles = {
  label: "Chapps: user roles",
  url: "https://support.chapps.com/en/knowledgecenter/what-do-the-different-user-roles-mean",
}
const snapInspectApp = {
  label: "SnapInspect: inspection app",
  url: "https://www.snapinspect.com/property-inspection-app",
}
const snapInspectWorkflow = {
  label: "SnapInspect: how it works",
  url: "https://www.snapinspect.com/howitworks",
}
const snapInspectPlans = {
  label: "SnapInspect: plans and feature comparison",
  url: "https://www.snapinspect.com/pricing",
}
const rentCheckTenant = {
  label: "RentCheck: tenant-guided inspections",
  url: "https://www.getrentcheck.com/tenant-guided-inspections",
}
const rentCheckAutomation = {
  label: "RentCheck: automation and workflows",
  url: "https://www.getrentcheck.com/automation-and-workflows",
}
const rentCheckReporting = {
  label: "RentCheck: reporting and property data",
  url: "https://www.getrentcheck.com/reporting-data",
}
const vsaiHome = {
  label: "Virtual Staging AI: features and turnaround",
  url: "https://www.virtualstagingai.app/",
}
const vsaiPrices = {
  label: "Virtual Staging AI: pricing plans",
  url: "https://www.virtualstagingai.app/prices",
}
const applyDesignHome = {
  label: "Apply Design: AI virtual staging",
  url: "https://www.applydesign.io/",
}
const applyDesignPricing = {
  label: "Apply Design: coin pricing and turnaround",
  url: "https://www.applydesign.io/pricing",
}
const boxBrownieStaging = {
  label: "BoxBrownie: virtual staging",
  url: "https://www.boxbrownie.com/virtual-staging",
}
const boxBrowniePricing = {
  label: "BoxBrownie: photo editing pricing",
  url: "https://www.boxbrownie.com/pricing",
}
const styldodStaging = {
  label: "Styldod: virtual staging pricing and turnaround",
  url: "https://www.styldod.com/virtual-staging",
}

export const comparisons: ResourceArticle[] = [
  {
    slug: "kivilo-vs-virtual-staging-ai",
    category: "staging",
    title: "Kivilo vs Virtual Staging AI for Singapore property agents",
    description:
      "Compare Kivilo and Virtual Staging AI: monthly cost per photo, batch workflow, window preservation, CEA disclosure badges, listing copy and handover tools.",
    published: "2026-12-06",
    updated: "2026-12-12",
    summary:
      `Virtual Staging AI offers a standalone staging subscription starting from US$16 to US$79 per month (billed yearly) with 10-second turnaround, 50+ styles, furniture removal, and unlimited regenerations. Kivilo pairs Singapore-calibrated virtual staging (${PRO_MONTHLY_STAGINGS} credits/month for S$${PRO_PRICE_SGD_PER_SEAT} on Pro, or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly, plus pay-as-you-go credit packs from S$${starterPack.priceSgd}, batch Drop & Go for 30 photos, automated window verification, CEA labeling, and AI MRT/1 km school listing copy) with full signed rental check-in to check-out handovers.`,
    summarySources: [vsaiHome, vsaiPrices],
    heroFigure: {
      src: "/staging/living-after.jpg",
      alt: "Modern Condo living room virtually staged in Kivilo with original sliding balcony glass and ceiling cove preserved.",
      caption: "Kivilo enforces window preservation and true Singapore proportions across every staged image.",
      width: 1200,
      height: 900,
    },
    introduction: [
      "Agents comparing AI virtual staging often start by checking price per image and render speed. Once you list actual Singapore HDB flats, compact condominiums, or tenanted bedrooms, two other details determine whether a tool saves time: does it keep windows, curtains, and built-in aircon units intact, and does it cover the rest of your listing and tenancy workflow?",
      "This comparison uses Virtual Staging AI's published product and pricing pages alongside Kivilo's live feature set. Run the same Singapore condo or HDB room set through both free trials before picking a subscription.",
    ],
    comparison: {
      competitor: "Virtual Staging AI",
      rows: [
        {
          topic: "Entry and Pro pricing",
          kivilo: `Free plan includes ${FREE_MONTHLY_STAGINGS} free staging credits + unlimited HDR; pay-as-you-go packs cost S$${starterPack.priceSgd} (${starterPack.credits} credits) or S$${unitPack.priceSgd} (${unitPack.credits} credits, never expire); Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) for ${PRO_MONTHLY_STAGINGS} credits (S$${proRatePerCredit}/Standard photo), unlimited properties, and 50 GB storage.`,
          competitor: "Basic US$16/mo (6 photos), Standard US$19/mo (20 photos), Professional US$39/mo (60 photos), Enterprise US$79/mo (150 photos) when billed yearly.",
          source: vsaiPrices,
        },
        {
          topic: "Batch workflow",
          kivilo: "Drop & Go queues up to 30 photos at once with Auto room detection, Smart defaults (day-to-dusk balconies, skipped kitchens/baths), background workers, and ZIP export.",
          competitor: "Single-click uploads with roughly 10-second turnaround and unlimited regenerations on paid plans.",
          source: vsaiHome,
        },
        {
          topic: "Architectural and window protection",
          kivilo: "Hard geometry lock plus automated side-by-side verifier that retries altered windows/openings and refunds credits automatically if both attempts fail.",
          competitor: "Supports furniture removal, room types, and 50+ style presets with unlimited regenerations if you want another take.",
          source: vsaiPrices,
        },
        {
          topic: "Singapore listing compliance and copy",
          kivilo: "Optional CEA 'Virtually staged' badge, agent watermark, AI MRT and 1 km primary school copy, and tracked listing links for PropertyGuru and 99.co.",
          competitor: "Outputs watermark-free staged images with commercial rights; listing copy and portal links stay outside the tool.",
          source: vsaiPrices,
        },
        {
          topic: "After the lease starts",
          kivilo: "Continues straight into floor plans, human-written check-in inventories, landlord/tenant signatures, maintenance logs, and check-out assessments.",
          competitor: "Focused strictly on virtual staging and furniture removal.",
          source: vsaiHome,
        },
      ],
    },
    sections: [
      {
        id: "style-breadth-vs-sg-fidelity",
        title: "50+ broad styles vs Singapore-calibrated restraint",
        paragraphs: [
          "Virtual Staging AI stands out when you want a wide variety of international interior styles (Scandinavian, Industrial, Farmhouse, Mid-Century) and fast single-photo regenerations across 6 to 150 images per month. If your listings span North American or European staging tastes and you already use separate tools for listing copy and handovers, its Professional or Enterprise yearly tiers merit a look.",
          "Kivilo focuses on six residential styles tuned for Singapore and Malaysia floor plates: Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, and Blue Sky & Twilight. Prompts lock standard 85 to 90 cm doorway references and 80 to 90 cm walking clearance so compact bedrooms never look artificially widened with miniaturized furniture.",
        ],
        sources: [vsaiHome],
      },
      {
        id: "window-verification-and-batch",
        title: "Test one tricky HDB bedroom and one full unit shoot",
        paragraphs: [
          "Test both tools with a photo that has translucent day curtains, a wall-mounted aircon unit, and a built-in wardrobe, plus an entire 10-photo unit shoot. Check whether sheer curtains stay sheer windows or turn into drywall art, and measure how many clicks it takes to stage every living room, bedroom, balcony, and kitchen in one pass.",
          "In Kivilo, Drop & Go applies Smart defaults across up to 30 photos at once, sends balconies to Blue Sky & Twilight, leaves kitchens and bathrooms unstaged unless tapped, runs an automated window check on every render, and packages approved shots into one ZIP with original files preserved.",
        ],
        bullets: [
          "Check if sheer curtains behind a bed frame stay bright daylight openings instead of solid walls.",
          "Compare total monthly SGD spend when combining staging, HDR lighting polish, and condition report tools.",
          "Confirm whether an unsuccessful render returns your credit automatically.",
        ],
      },
    ],
    questions: [
      {
        question: "Which costs less per photo: Kivilo Pro or Virtual Staging AI?",
        answer:
          `At month-to-month billing, Kivilo Pro is S$${PRO_PRICE_SGD_PER_SEAT}/month (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly) for ${PRO_MONTHLY_STAGINGS} Standard credits (S$${proRatePerCredit} per credit, or S$${proRate2k} per 2K Studio HD photo) plus unlimited free HDR and full handover software. Virtual Staging AI lists US$19/mo for 20 photos and US$39/mo for 60 photos when billed yearly (higher if billed monthly), without handover or listing copy features.`,
      },
      {
        question: "Does Kivilo remove existing clutter before staging like Virtual Staging AI?",
        answer:
          "Yes. You can either use Declutter Only to clean lived-in kitchens, service yards, or occupied rooms without adding furniture, or run one of the four furnishing styles to clear loose clutter and stage the room cleanly.",
      },
      {
        question: "Does Virtual Staging AI include PropertyGuru copy or rental check-in reports?",
        answer:
          "No. Virtual Staging AI focuses on image staging and furniture removal. Kivilo pairs Marketing Studio (staging, HDR, MRT/school listing copy, and tracked listing links) with floor plans and signed rental handovers in one subscription.",
      },
    ],
    related: [
      { label: "Explore Kivilo Virtual Staging", href: "/virtual-staging" },
      { label: "Kivilo vs Apply Design", href: "/compare/kivilo-vs-apply-design" },
      { label: "Kivilo vs BoxBrownie", href: "/compare/kivilo-vs-boxbrownie" },
      { label: "Virtual staging for Singapore HDB, condo and landed listings", href: "/guides/virtual-staging-singapore-guide" },
    ],
  },
  {
    slug: "kivilo-vs-apply-design",
    category: "staging",
    title: "Kivilo vs Apply Design for virtual staging workflows",
    description:
      `Compare Kivilo's automated 30-photo Drop & Go staging (S$${proRatePerCredit}/credit on Pro, or pay-as-you-go packs from S$${starterPack.priceSgd}) with Apply Design's coin-based manual drag-and-drop and auto staging (US$7 to US$15/image).`,
    published: "2026-12-06",
    updated: "2026-12-12",
    summary:
      `Apply Design sells pay-as-you-go Apply Coins (US$7 to US$10 per coin) for manual drag-and-drop 3D furniture placement (1 coin per 2D photo) or 15-minute auto staging (1.5 coins), plus 360-degree panoramas and multi-angle room continuity. Kivilo optimizes for agent speed across whole units: batch Drop & Go up to 30 photos, automated window verification, free HDR, AI MRT/school copy, and signed rental handovers at S$${PRO_PRICE_SGD_PER_SEAT}/month (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) for ${PRO_MONTHLY_STAGINGS} credits, plus non-expiring Credit Packs starting at S$${starterPack.priceSgd}.`,
    summarySources: [applyDesignHome, applyDesignPricing],
    heroFigure: {
      src: "/staging/bedroom-after.jpg",
      alt: "Virtually staged Singapore HDB bedroom keeping existing aircon and window geometry locked.",
      caption: "Kivilo matches true Singapore bedroom proportions without requiring manual 3D furniture placement.",
      width: 1200,
      height: 900,
    },
    introduction: [
      "Virtual staging tools split into two philosophies: precision manual furniture editors versus fast automated pipelines. Apply Design excels when a designer or photographer wants to hand-pick individual sofas and keep identical 3D items across multiple angles of one luxury living room. Kivilo is built for active Singapore and Malaysia property agents who want an entire flat or condo staged accurately from their phone in minutes.",
      "Compare both pricing models and turnaround steps using your next 8-photo or 12-photo listing.",
    ],
    comparison: {
      competitor: "Apply Design",
      rows: [
        {
          topic: "Pricing structure",
          kivilo: `Free tier (${FREE_MONTHLY_STAGINGS} free staging credits + unlimited HDR), pay-as-you-go Credit Packs (S$${starterPack.priceSgd} for ${starterPack.credits} or S$${unitPack.priceSgd} for ${unitPack.credits}, never expire), or Pro at S$${PRO_PRICE_SGD_PER_SEAT}/mo (S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) for ${PRO_MONTHLY_STAGINGS} monthly credits (S$${proRatePerCredit}/Standard, S$${proRate2k}/2K HD).`,
          competitor: "Prepaid Apply Coins at US$10 (1 to 9 coins), US$8 (10 to 19), or US$7 (20+). Auto 2D costs 1.5 coins; DIY 2D costs 1 coin; 360 costs 2 to 2.5 coins.",
          source: applyDesignPricing,
        },
        {
          topic: "Staging control",
          kivilo: "Six Singapore-tuned presets with Smart batch defaults and one-tap per-room overrides across 30 photos.",
          competitor: "Thousands of 3D catalog pieces in a manual drag-and-drop editor, plus Auto staging and multi-angle consistency.",
          source: applyDesignHome,
        },
        {
          topic: "Turnaround and batching",
          kivilo: "Seconds per render; Drop & Go processes up to 30 photos via 4 parallel background workers.",
          competitor: "Listed at 10 to 15 minutes for processed Auto/DIY renders; manual placement adds hands-on editor time.",
          source: applyDesignPricing,
        },
        {
          topic: "HDR, copywriting and portals",
          kivilo: "Unlimited free HDR polish, optional CEA disclosure badges, AI MRT/1 km school copy, and tracked listing links.",
          competitor: "First image free and unlimited DIY revisions inside the staging editor; no listing copy or portal analytics.",
          source: applyDesignPricing,
        },
      ],
    },
    sections: [
      {
        id: "manual-3d-vs-drop-and-go",
        title: "When manual 3D curation makes sense vs Drop & Go batching",
        paragraphs: [
          "If you market ultra-high-end residences where an interior designer wants to place exact catalog SKU armchairs across three camera angles and 360 tours, Apply Design's DIY drag-and-drop editor gives granular piece-by-piece control at US$7 to US$10 per coin (with no monthly fee and no coin expiration noted on bundles).",
          `For everyday rental and resale units where agents shoot 10 to 25 photos on a phone and need listings live on PropertyGuru and 99.co the same afternoon, spending 10 minutes per photo manually placing 3D assets slows down turnaround. Kivilo stages a 10-photo unit in one Drop & Go batch for roughly S$${proFiveCreditCost} worth of Pro credits, runs an automated window check on every render, and builds the tracked listing link immediately.`,
        ],
        sources: [applyDesignHome, applyDesignPricing],
      },
    ],
    questions: [
      {
        question: "Does Apply Design require a monthly subscription?",
        answer:
          `No. Apply Design uses prepaid Apply Coins (US$7 to US$10 per coin), costing 1 coin per DIY 2D image or 1.5 coins per Auto 2D image. Kivilo offers a S$0 Free tier (${FREE_MONTHLY_STAGINGS} free staging credits + unlimited HDR), non-expiring pay-as-you-go Credit Packs on web (S$${starterPack.priceSgd} for ${starterPack.credits} credits or S$${unitPack.priceSgd} for ${unitPack.credits} credits), and Pro at S$${PRO_PRICE_SGD_PER_SEAT}/month (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) for ${PRO_MONTHLY_STAGINGS} monthly credits plus full rental handover tools.`,
      },
      {
        question: "Which is faster for staging a full 3-bedroom condo?",
        answer:
          "Kivilo's Drop & Go stages up to 30 photos concurrently in background workers within seconds, automatically skipping kitchens and baths and setting balconies to Blue Sky & Twilight. Apply Design notes a 10 to 15 minute render window plus any manual layout time in its DIY editor.",
      },
    ],
    related: [
      { label: "Explore Kivilo Virtual Staging", href: "/virtual-staging" },
      { label: "How to virtually stage an entire property listing in minutes", href: "/guides/batch-virtual-staging-property-listings" },
      { label: "Kivilo vs BoxBrownie", href: "/compare/kivilo-vs-boxbrownie" },
    ],
  },
  {
    slug: "kivilo-vs-boxbrownie",
    category: "staging",
    title: "Kivilo vs BoxBrownie for virtual staging and photo editing",
    description:
      `Compare Kivilo's instant AI staging (S$${PRO_PRICE_SGD_PER_SEAT}/mo for ${PRO_MONTHLY_STAGINGS} credits, or Credit Packs from S$${starterPack.priceSgd}) with BoxBrownie's US$30/photo human virtual staging (48-hour turnaround). Calculate real unit launch cost and speed.`,
    published: "2026-12-06",
    updated: "2026-12-12",
    summary:
      `BoxBrownie uses human photo editors on a pay-as-you-go basis: US$30 per virtually staged image, US$2 per image enhancement, US$5 for Day to Dusk, and US$5 to US$10 for item removal, with turnaround up to 48 hours. Kivilo gives Singapore agents instant window-locked AI staging (${PRO_MONTHLY_STAGINGS} credits/month for S$${PRO_PRICE_SGD_PER_SEAT} on Pro, or S$${proRatePerCredit} per Standard credit, plus pay-as-you-go packs from S$${starterPack.priceSgd}), unlimited free HDR polish, batch ZIP export, and signed handover reports in one place.`,
    summarySources: [boxBrownieStaging, boxBrowniePricing],
    heroFigure: {
      src: "/staging/kitchen-after.jpg",
      alt: "Clean decluttered Singapore kitchen keeping built-in cabinets, sink, stove, and window view untouched.",
      caption: "Kivilo includes Declutter Only and unlimited HDR enhancement without separate per-photo human editing fees.",
      width: 1200,
      height: 900,
    },
    introduction: [
      "BoxBrownie is a longtime benchmark for human-edited real estate photography. When an agent sells an empty luxury bungalow and wants bespoke designer staging with a 48-hour turnaround, BoxBrownie's pay-per-photo service is reliable and requires no monthly plan.",
      "For rental listings and typical condo/HDB launches, however, paying US$30 per staged image plus US$5 to US$10 for clutter removal and waiting two days often costs more than the marketing budget allows. Here is how both compare on price, speed, and compliance.",
    ],
    comparison: {
      competitor: "BoxBrownie",
      rows: [
        {
          topic: "Virtual staging cost per photo",
          kivilo: `S$${PRO_PRICE_SGD_PER_SEAT}/month on Pro (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) for ${PRO_MONTHLY_STAGINGS} credits (S$${proRatePerCredit}/Standard, S$${proRate2k}/2K HD). Pay-as-you-go packs cost S$${starterPack.priceSgd} (${starterPack.credits} credits) or S$${unitPack.priceSgd} (${unitPack.credits} credits). Free includes ${FREE_MONTHLY_STAGINGS} credits.`,
          competitor: "US$30 per 2D virtual staging image (US$60 for 360 virtual staging), pay as you go.",
          source: boxBrowniePricing,
        },
        {
          topic: "Clutter removal, HDR and twilight",
          kivilo: "HDR enhancement is unlimited and free (0 credits); Declutter Only and Blue Sky & Twilight use standard staging credits.",
          competitor: "Image Enhancement US$2/photo; Day to Dusk US$5/photo; Item Removal US$5 minor to US$10 standard.",
          source: boxBrowniePricing,
        },
        {
          topic: "Turnaround time",
          kivilo: "Seconds per image; 30-photo batches run across 4 parallel workers.",
          competitor: "Within 48 hours for standard virtual staging orders.",
          source: boxBrownieStaging,
        },
        {
          topic: "Floor plans and rental handovers",
          kivilo: "Upload property floor plans, pin inspected rooms, collect signed check-in reports, and publish tracked listing links inside the same app.",
          competitor: "Floor plan redraws priced separately (US$30 to US$40 per plan); no rental handover or tenancy workflows.",
          source: boxBrowniePricing,
        },
      ],
    },
    sections: [
      {
        id: "cost-of-a-10-photo-unit",
        title: "What staging one 4-room HDB or 3-bedroom condo costs",
        paragraphs: [
          "Suppose you prepare 1 living room, 3 bedrooms, 1 balcony twilight shot, and 4 HDR room shots for a single rental or resale launch. On BoxBrownie, 4 virtually staged photos (US$120), 1 Day to Dusk (US$5), and 4 image enhancements (US$8) total US$133 (around S$175+) before adding item removal or revisions, and arrive up to two days later.",
          `In Kivilo Pro (S$${PRO_PRICE_SGD_PER_SEAT}/month, or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo billed yearly), staging those 4 rooms + 1 balcony twilight uses 5 of your ${PRO_MONTHLY_STAGINGS} monthly credits (10 credits if every hero shot is rendered at 2K Studio HD), all 4 HDR enhancements cost 0 credits, results arrive before you leave the lobby, and you still retain 90 to 95 credits for the rest of the month alongside unlimited rental check-ins.`,
        ],
        sources: [boxBrowniePricing],
      },
    ],
    questions: [
      {
        question: "When should an agent still consider BoxBrownie over Kivilo?",
        answer:
          "Consider BoxBrownie when you specifically want bespoke human 3D artists for architectural virtual renovations, 360-degree virtual staging, or floor plan redraws from rough hand sketches and have 48 hours of lead time. Use Kivilo when you want instant window-locked staging, free HDR, and rental handovers at a fraction of the per-photo cost.",
      },
      {
        question: "Does Kivilo include Day to Dusk and decluttering without extra add-on fees?",
        answer:
          "Yes. Blue Sky & Twilight and Declutter Only are built into Kivilo's standard style selector using the exact same credit pool (1 credit Standard, 2 credits 2K Studio HD), while HDR lighting enhancement costs 0 credits.",
      },
    ],
    related: [
      { label: "Explore Kivilo Virtual Staging", href: "/virtual-staging" },
      { label: "Kivilo vs Styldod", href: "/compare/kivilo-vs-styldod" },
      { label: "Kivilo vs Virtual Staging AI", href: "/compare/kivilo-vs-virtual-staging-ai" },
    ],
  },
  {
    slug: "kivilo-vs-styldod",
    category: "staging",
    title: "Kivilo vs Styldod for virtual staging and listing prep",
    description:
      `Compare Kivilo (S$${PRO_PRICE_SGD_PER_SEAT}/mo for ${PRO_MONTHLY_STAGINGS} credits, instant Drop & Go batching, or Credit Packs from S$${starterPack.priceSgd}) with Styldod (US$16 to US$23/photo, 24 to 48 hour human-assisted turnaround).`,
    published: "2026-12-06",
    updated: "2026-12-12",
    summary:
      `Styldod prices virtual staging per image at US$16 (orders of 8+ photos) or US$23 (under 8 photos) with a 24 to 48 hour turnaround and unlimited free revisions. Kivilo delivers automated window-locked virtual staging in seconds via Drop & Go batches (${PRO_MONTHLY_STAGINGS} credits/month for S$${PRO_PRICE_SGD_PER_SEAT} on Pro, or pay-as-you-go Credit Packs from S$${starterPack.priceSgd}), unlimited free HDR, Singapore MRT/school copy, and signed rental handovers.`,
    summarySources: [styldodStaging],
    heroFigure: {
      src: "/staging/yard-after.jpg",
      alt: "Clean Singapore HDB service yard preserving louvre windows, pipework, and washer space.",
      caption: "Kivilo keeps utility spaces honest while clearing clutter across an entire property shoot.",
      width: 1200,
      height: 900,
    },
    introduction: [
      "Both Styldod and Kivilo target agents who want realistic room staging without coordinating physical furniture rentals. The primary split is service model and ecosystem: Styldod operates a designer-led per-photo queue with 1 to 2 day turnaround, whereas Kivilo combines instant architectural-locked AI staging with full Singapore listing and tenancy workflows.",
    ],
    comparison: {
      competitor: "Styldod",
      rows: [
        {
          topic: "Price per virtually staged image",
          kivilo: `S$${PRO_PRICE_SGD_PER_SEAT}/month Pro (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) includes ${PRO_MONTHLY_STAGINGS} monthly credits (S$${proRatePerCredit}/Standard, S$${proRate2k}/2K Studio HD). Pay-as-you-go packs cost S$${starterPack.priceSgd} (${starterPack.credits} credits) or S$${unitPack.priceSgd} (${unitPack.credits} credits). Free includes ${FREE_MONTHLY_STAGINGS} credits.`,
          competitor: "US$16 per image on orders of 8+ photos, US$23 per image under 8 photos, US$24 commercial staging.",
          source: styldodStaging,
        },
        {
          topic: "Turnaround speed",
          kivilo: "Seconds per render; batch up to 30 photos in parallel background workers.",
          competitor: "24 to 48 hours standard turnaround; rush options cost extra.",
          source: styldodStaging,
        },
        {
          topic: "Architecture lock and CEA badges",
          kivilo: "Automated window/opening verifier with auto-retry and automatic credit refund, plus optional CEA 'Virtually staged' badge and agent watermark.",
          competitor: "Human designer staging with unlimited revisions and money-back guarantee.",
          source: styldodStaging,
        },
        {
          topic: "Singapore portals and handovers",
          kivilo: "Generates MRT and 1 km school listing copy, tracks PropertyGuru/99.co/WhatsApp link engagement, and runs check-in to check-out handovers.",
          competitor: "Focused on photography editing services without Singapore portal copy or tenancy management.",
          source: styldodStaging,
        },
      ],
    },
    sections: [
      {
        id: "speed-for-sg-listings",
        title: "Why instant turnaround changes rental and resale listing launches",
        paragraphs: [
          "In Singapore's fast-moving condo and HDB rental market, waiting 24 to 48 hours for staged photos delays publishing on PropertyGuru or 99.co by two days. Staging on-site right after taking photos lets an agent publish the listing and share a tracked preview link with the landlord the same day.",
          "With Kivilo's automated architecture verifier and automatic credit refund if any window or structural opening shifts, agents get the speed of AI without having to manually inspect and write revision emails over moved windows.",
        ],
      },
    ],
    questions: [
      {
        question: "How many photos do I need to stage before Kivilo Pro pays for itself vs Styldod?",
        answer:
          `Three images on Styldod under its standard tier (US$23 x 3 = US$69, roughly S$92) already cost nearly twice one full month of Kivilo Pro (S$${PRO_PRICE_SGD_PER_SEAT}/month for ${PRO_MONTHLY_STAGINGS} credits, unlimited properties, 50 GB storage, and full handover reports).`,
      },
    ],
    related: [
      { label: "Explore Kivilo Virtual Staging", href: "/virtual-staging" },
      { label: "Kivilo vs BoxBrownie", href: "/compare/kivilo-vs-boxbrownie" },
      { label: "CEA ethical advertising rules for virtual staging in Singapore", href: "/guides/cea-virtual-staging-rules-singapore" },
    ],
  },
  {
    slug: "inventory-hive-vs-kaptur",
    title: "Inventory Hive vs Kaptur for rental inventories",
    description: "Compare how tenants review a report in Inventory Hive and how letting agents cover an inspection in Kaptur. Includes a two-visit trial for agencies weighing both.",
    published: "2026-11-27",
    updated: "2026-11-27",
    summary: "If your bottleneck is collecting tenant feedback after key handover, look at Inventory Hive’s receipt, comment and photo workflow. If it is finding someone to attend the visit, look at Kaptur’s mix of in-house reporting and outsourced inventory clerks. Both products support staff who carry out inspections themselves.",
    summarySources: [inventoryHiveTenantGuide, kapturProduct],
    introduction: [
      "Take a Friday with two check-ins at the same time. One agent is available. On Monday, a tenant sends a picture of a stained worktop and asks for the inventory to be corrected. The Friday scheduling problem and the Monday evidence problem call for different parts of a product demo.",
    ],
    sections: [
      { id: "tenant-feedback", title: "Inventory Hive separates receipt from the tenant’s review", paragraphs: [
        "Inventory Hive’s paperless guide describes two steps. The tenant first confirms receipt of the inventory email. After moving in, they can review individual descriptions, submit comments with photos or sign their approval. Ask the demonstrator to show both the initial receipt and the final record for the worktop.",
        "Its check-out sample also shows earlier inventory alongside check-out observations and retains the history of tenant comments and photos. Open the tenant’s original photo from the final report to see whether another clerk can follow the change.",
      ], sources: [inventoryHiveTenantGuide, inventoryHiveProduct] },
      { id: "cover-the-visit", title: "Kaptur gives an agency a way to cover the second visit", paragraphs: [
        "Kaptur describes guided mobile templates, offline capture and on-site signatures for your own inspectors. Its Konnect service lets agencies send work to the No Letting Go network. Ask for a demonstration that starts with an in-house booking, assigns the second visit externally and ends with the report back in the office.",
        "Kaptur describes its market as UK letting and property management. Confirm clerk coverage, turnaround and the quote for the actual address before promising a visit. A Singapore agency can evaluate reporting software separately from the local availability of a clerk.",
      ], sources: [kapturProduct] },
      { id: "run-the-trial", title: "Keep both outputs from the same handover", paragraphs: [
        "Give each demonstrator the same worktop photo and a sample floor plan. Time how long it takes the manager to locate the returned report, the tenant’s amendment and the version a new clerk should use at check-out.",
        "If your team attends its own handovers in Singapore, Kivilo offers another workflow to try. The agent writes each room’s inventory, landlord and tenant sign the report, and an acknowledged addendum can carry the changed item forward to check-out.",
      ], bullets: [
        "Who owns the second visit when the usual clerk is unavailable?",
        "Where can the tenant attach the worktop photo and see the response?",
        "Can a colleague reading the final record distinguish receipt, agreement and a later change?",
      ] },
    ],
    questions: [
      { question: "Does Kaptur require an agency to outsource every inspection?", answer: "Kaptur describes in-house, outsourced and mixed inspection teams. Konnect is the option it advertises for additional capacity." },
      { question: "What can a tenant add in Inventory Hive?", answer: "Its paperless workflow lets tenants comment on individual items and attach photos before submitting their response." },
    ],
    related: [
      { label: "Compare Kivilo and Inventory Hive", href: "/compare/kivilo-vs-inventory-hive" },
      { label: "Compare agent-led and tenant-led inspections", href: "/compare/kivilo-vs-zinspector" },
    ],
  },
  {
    slug: "kivilo-vs-zinspector",
    title: "Kivilo vs zInspector for move-in and move-out inspections",
    description: "Who should record the starting condition? Compare a tenant-led move-in in zInspector with an agent-led, countersigned handover in Kivilo.",
    published: "2026-11-27",
    updated: "2026-11-27",
    summary: "zInspector lets a tenant inspect a unit before the manager returns for move-out. In Kivilo, the agent writes the inventory and both the landlord and tenant sign it. Start with who will have the keys, the time and the responsibility to document the first visit.",
    summarySources: [zInspectorMoveIn],
    introduction: [
      "Imagine the tenant gets the keys on Friday night. On Monday they send a photo of a chip in the hob. When the tenancy ends, a colleague will need to find that photo and understand who agreed when the chip was first recorded.",
    ],
    comparison: {
      competitor: "zInspector",
      rows: [
        { topic: "Move-in visit", kivilo: "The inspector writes and reviews each room’s inventory.", competitor: "The manager invites one tenant on the lease to complete a room-by-room inspection in zTenant.", source: zInspectorMoveIn },
        { topic: "Signing and delivery", kivilo: "Landlord and tenant can sign in person or from an emailed invitation. Each receives the signed report.", competitor: "The tenant signs the move-in inspection. The manager and tenant receive copies, and the report appears on the property timeline.", source: zInspectorMoveIn },
        { topic: "Return visit", kivilo: "Each copied inventory line retains its agreed description and linked check-in photos for the agent to consult.", competitor: "The manager can select two condition-table inspections at the same property and download a PDF pairing conditions and photos.", source: zInspectorComparison },
      ],
    },
    sections: [
      { id: "absent-agent", title: "When the agent cannot attend move-in", paragraphs: [
        "In zInspector, set up the rooms in advance and invite a colleague acting as the tenant. Ask them to record the hob chip, sign and complete the visit. Open the emailed report as the manager. Can you identify the chip and its location without calling the tenant?",
        "For an attended handover in Kivilo, photograph the hob, link the photo to its inventory line and describe the chip. Open the report through the tenant’s signing invitation and check that the photo and description give them enough detail to sign.",
      ], sources: [zInspectorMoveIn] },
      { id: "return-visit", title: "Give the move-out to a different colleague", paragraphs: [
        "In zInspector, select the move-in and move-out at the same address and open the comparison PDF. In Kivilo, open the hob line at check-out, consult the agreed photo and record what changed. If you propose a deduction, give the parties the dated assessment and check that they can identify the finding behind the amount.",
      ], sources: [zInspectorComparison] },
    ],
    questions: [
      { question: "Can a manager compare their move-out with a tenant’s move-in in zInspector?", answer: "Yes. zInspector documents that pairing. Both records must be condition-table inspections for the same property." },
    ],
    related: [
      { label: "Kivilo vs RentCheck for tenant-guided inspections", href: "/compare/kivilo-vs-rentcheck" },
      { label: "Singapore rental handover checklist", href: "/guides/rental-handover-checklist-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-property-inspect",
    title: "Kivilo vs Property Inspect for check-out photos and signatures",
    description: "Follow one damaged cupboard from check-in to check-out. Compare Property Inspect’s paired photos and report closure with Kivilo’s signed inventory and deposit statement.",
    published: "2026-11-27",
    updated: "2026-11-27",
    summary: "Property Inspect lets an inspector retake an earlier photo and show both views together in a linked check-out report. Kivilo keeps the signed inventory line and its photos beside the agent’s new observations, then lets the agent explain a proposed deduction in a deposit statement.",
    summarySources: [propertyInspectPhotos],
    introduction: [
      "At check-in, the left cupboard door already has a scratch. At check-out, the right hinge is broken. A close-up can show the hinge clearly and still leave the landlord unsure which damage was already there. Try that example in both products.",
    ],
    comparison: {
      competitor: "Property Inspect",
      rows: [
        { topic: "Setting up the second visit", kivilo: "Start check-out from the signed check-in. The room retains its agreed lines and photos, including acknowledged updates.", competitor: "Continue from the closed check-in and enable photo comparison for that check-out or report type.", source: propertyInspectPhotos },
        { topic: "Reading the evidence", kivilo: "Open an inventory line to see its agreed photos while recording its condition today.", competitor: "Retake a previous item photo. Expanding the resulting report image shows the old and new pictures.", source: propertyInspectPhotos },
        { topic: "When edits stop", kivilo: "Sending freezes the report content the parties sign. An agreed later change is recorded in a dated addendum.", competitor: "Closing a report locks it, including signatures. A manager can close it manually or configure automatic closure.", source: propertyInspectClose },
      ],
    },
    sections: [
      { id: "match-the-photo", title: "Can the next inspector find the same cupboard?", paragraphs: [
        "In Property Inspect, use a linked check-out with photo comparison enabled. Have a second inspector find the check-in image and use the retake control from a similar angle. Open the expanded pair on the recipient’s report. Property Inspect documents this for lifecycle reports, so a standalone inspection is a different test.",
        "In Kivilo, write separate inventory lines for the door and the hinge where they need separate observations. Link a photo to each. At check-out, ask your colleague to record which condition changed and see whether the landlord can follow that finding back to the right line.",
      ], sources: [propertyInspectPhotos] },
      { id: "signing-order", title: "Try one late signature", paragraphs: [
        "If you use Property Inspect, check the declaration and signature settings, leave one signature outstanding and establish when the manager will close the report. Its help centre says a closed report cannot accept another signature.",
        "In Kivilo, send the inventory and have each party sign. Later, publish the check-out findings and deposit statement. Ask the tenant to dispute one proposed amount and verify which version of the statement their response names.",
      ], sources: [propertyInspectClose] },
    ],
    questions: [
      { question: "Does Property Inspect show paired photos on a standalone move-out?", answer: "Its help centre specifies a check-out continued from a previous check-in, with photo comparison enabled. Ask about feature availability for your account before trying the example." },
    ],
    related: [
      { label: "Kivilo vs Chapps Rental Inspector", href: "/compare/kivilo-vs-chapps-rental-inspector" },
      { label: "How to evaluate a rental inspection app", href: "/guides/rental-inspection-app-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-report-and-run",
    title: "Kivilo vs Report and Run for rental handovers",
    description:
      "Compare Report and Run’s annotated photos and before-and-after exports with Kivilo’s signed rental inventory. Follow a kitchen repair from check-in to check-out.",
    published: "2026-10-25",
    updated: "2026-11-27",
    summary:
      "Report and Run is a good fit when a landlord needs a photo report showing what a contractor fixed. Its Cloud mobile app can put the original and follow-up photos side by side. Kivilo keeps the condition the landlord and tenant signed for at check-in beside the agent’s findings at check-out.",
    summarySources: [reportAndRunFollowUp],
    introduction: [
      "For a Singapore rental agent, the immediate job might be a photo report of a furnished condo. The longer job is remembering what the landlord and tenant agreed, recording a replacement appliance, and explaining a changed condition at handback. Those are useful requirements to take into either product trial.",
      "Report and Run’s Offline app can generate a PDF on the phone. Its Cloud offering lets a colleague finish the report at a desk after the visit.",
    ],
    comparison: {
      competitor: "Report and Run",
      rows: [
        {
          topic: "Starting point",
          kivilo: "A tenancy with rooms, inventory lines, landlord and tenant.",
          competitor: "General reports organized using sections, text and images.",
          source: reportAndRunManual,
        },
        {
          topic: "Photo evidence",
          kivilo: "Photos linked to inventory lines, captions and visual marks.",
          competitor: "Camera and gallery images with descriptions and visual annotations.",
          source: reportAndRunProduct,
        },
        {
          topic: "Report delivery",
          kivilo: "Shared web reports and signed report PDFs, with landlord and tenant signing workflows.",
          competitor: "Cloud generates PDF or DOCX files and can issue a download link that expires after seven days.",
          source: reportAndRunCloud,
        },
        {
          topic: "Working together",
          kivilo: "Invite collaborators to a tenancy; agencies manage assigned work.",
          competitor: "Cloud invites people to reports, folders or a workspace, with permission controls.",
          source: reportAndRunCloud,
        },
        {
          topic: "Return visit",
          kivilo: "At check-out, open a kitchen inventory line to read its agreed condition and see its linked check-in photos.",
          competitor: "In the Cloud mobile app, attach a follow-up to the original image and use Image Builder to place the two views together.",
          source: reportAndRunFollowUp,
        },
      ],
    },
    sections: [
      {
        id: "choose-for-the-job",
        title: "When Report and Run belongs on your shortlist",
        paragraphs: [
          "Consider Report and Run when your deliverable is a flexible photo report: a site visit, maintenance observation or work summary. Its product pages emphasize image markup and document exports, while Cloud adds collaboration across mobile and desktop. Those capabilities can matter if your agency produces reports beyond rental handovers.",
          "Suppose a contractor reseals a leaking kitchen sink. Photograph the joint before work starts and again after the repair. In Report and Run’s Cloud mobile app, attach the second photo to the first, build a side-by-side image and send the result to the landlord. Check whether they can see exactly which joint was repaired.",
        ],
        sources: [reportAndRunProduct, reportAndRunFollowUp, reportAndRunCloud],
      },
      {
        id: "rental-record",
        title: "When Kivilo fits the rental workflow",
        paragraphs: [
          "Choose Kivilo when you want the inspection connected to a tenancy from check-in through check-out. The inspector writes and reviews the inventory, links evidence to the relevant lines, then sends the report for landlord and tenant signatures. Sending freezes the report content being agreed.",
          "If an appliance changes during the tenancy, an addendum records the change beside the signed report. Once both parties acknowledge it, that change can become part of the reference used when the agent starts check-out.",
        ],
      },
      {
        id: "trial-one-room",
        title: "Try one realistic handover, including the return visit",
        paragraphs: [
          "Use a furnished kitchen as your trial. Record a refrigerator serial label, an existing cabinet chip and the condition of the hob. Give the return visit to someone who missed the check-in and see what they can establish from the record alone.",
        ],
        bullets: [
          "Can each photograph be found beside the item it explains?",
          "How do landlord and tenant review, comment and sign?",
          "How would you record an agreed refrigerator replacement six months later?",
          "At check-out, can another agent identify the agreed starting condition and the subsequent change?",
        ],
      },
      {
        id: "moving-existing-work",
        title: "Keep the change of workflow manageable",
        paragraphs: [
          "An agency should trial the complete process on a new tenancy before moving its daily work. Keep existing signed reports and original evidence accessible in their current form. A new application does not turn an old PDF into a freshly agreed inventory.",
          `Compare the effort of setting up the property, completing the report, getting responses and retrieving it later. ${kiviloPublishedPricingSummary} Confirm Report and Run's current plan and any migration needs directly; this comparison does not assume an automatic import between products.`,
        ],
      },
    ],
    questions: [
      {
        question: "Is Kivilo an alternative to Report and Run?",
        answer:
          "Yes, for agents whose main task is rental condition reporting and the tenancy record around it. If your work spans many kinds of general photo report, include Report and Run in your evaluation and test those formats directly.",
      },
      {
        question: "Can the landlord and tenant sign a Kivilo report?",
        answer:
          "Yes. They can sign through their own accounts or in person on the agent's device. Each signature records a fingerprint of the report content. Kivilo also provides a PDF of the completed report.",
      },
      {
        question: "Which version of Report and Run should I try for a photo handover?",
        answer:
          "Try Offline if you need to create the PDF on your phone before leaving the unit. Try Cloud if someone in the office needs to edit the visit with you or you want to invite a client to view the report as it takes shape.",
      },
    ],
    related: [
      { label: "Compare check-out photos in Kivilo and Property Inspect", href: "/compare/kivilo-vs-property-inspect" },
      { label: "Kivilo vs InventoryBase", href: "/compare/kivilo-vs-inventorybase" },
      { label: "Kivilo vs Inventory Hive", href: "/compare/kivilo-vs-inventory-hive" },
      { label: "Kivilo vs SnapInspect", href: "/compare/kivilo-vs-snapinspect" },
      { label: "Choosing a rental inspection app in Singapore", href: "/guides/rental-inspection-app-singapore" },
      { label: "Singapore rental handover checklist", href: "/guides/rental-handover-checklist-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-inventorybase",
    title: "Kivilo vs InventoryBase for Singapore rental agencies",
    description:
      "Compare Kivilo and InventoryBase for Singapore agencies: inspections, signatures, tenancy records, team workflows and practical trial criteria.",
    published: "2026-10-25",
    updated: "2026-12-07",
    summary:
      "InventoryBase covers residential inspections alongside scheduling, client portals, invoicing and outsourced reporting. Kivilo focuses on the rental tenancy record: signed condition reports, agreed updates, repairs and check-out findings. For a Singapore agency, the choice depends on which operations the software needs to organize.",
    summarySources: [inventoryBaseResidential],
    introduction: [
      "Both belong in a conversation about rental inspection software. A useful comparison needs to go beyond whether a product takes photographs or produces a PDF. Ask who prepares the report, who approves it, what happens during the tenancy, and how the next agent retrieves the agreed condition.",
    ],
    comparison: {
      competitor: "InventoryBase",
      rows: [
        {
          topic: "Inspection evidence",
          kivilo: "Room inventories with item-linked photos.",
          competitor: "Item or room photos, embedded video and offline inspection apps.",
          source: inventoryBaseFeatures,
        },
        {
          topic: "Signatures",
          kivilo: "Landlord and tenant sign in person or through their own accounts.",
          competitor: "Landlords and tenants can sign on site or remotely.",
          source: inventoryBaseFeatures,
        },
        {
          topic: "Check-out reference",
          kivilo: "Check-out starts from the signed check-in and acknowledged updates, with a frozen reference.",
          competitor: "Comparisons show original comments and before-and-after photographs.",
          source: inventoryBaseFeatures,
        },
        {
          topic: "Work after delivery",
          kivilo: "Acknowledged addenda record changes beside the signed report.",
          competitor: "Documents report history and addenda after delivery.",
          source: inventoryBaseFeatures,
        },
        {
          topic: "Agency operations",
          kivilo: "Teams assign tenancies and managers oversee their properties.",
          competitor: "Scheduling, client access, invoicing and an inventory supplier network.",
          source: inventoryBaseResidential,
        },
      ],
    },
    sections: [
      {
        id: "agency-operating-model",
        title: "Start with how your agency organizes inspections",
        paragraphs: [
          "InventoryBase is worth examining when inspection work is an operation of its own. Its residential offering includes internal assignments, external suppliers, client bookings and billing for reports. An agency coordinating clerks or commissioning many inspection types should include those workflows in its demonstration.",
          "List the tools your team already uses for appointments, client records and invoicing. Decide which should remain in place and which you actually want the inspection platform to handle. A longer feature list is useful when it answers those requirements.",
        ],
        sources: [inventoryBaseResidential],
      },
      {
        id: "agreed-tenancy-record",
        title: "Follow one item through the whole tenancy",
        paragraphs: [
          "Kivilo's workflow is easiest to assess with a concrete example. At check-in, the agent records a washing machine and its existing condition. The parties sign the report. If it is replaced later, an addendum records that replacement; after both parties acknowledge it, the new item can appear in the check-out reference.",
          "The agent still writes the condition and makes the assessment. At check-out, findings record changes with evidence and a damage-versus-fair-wear verdict. A published assessment is a dated version that the parties can read.",
        ],
      },
      {
        id: "compare-details",
        title: "Compare the details behind shared feature names",
        paragraphs: [
          "InventoryBase documents signatures, comparisons, history and addenda. Those are shared categories, not reasons to assume that only Kivilo can support an ongoing rental record. Ask both providers to demonstrate the exact sequence your agency expects, including a disagreement or a change of responsible agent.",
        ],
        bullets: [
          "After sending, identify the version that each party signs and what remains editable.",
          "Replace an item mid-tenancy and inspect how the later check-out represents it.",
          "Give another agent access, then check which property and tenancy records they can open.",
          "Retrieve the original photographs and completed PDF without relying on the original inspector.",
        ],
        sources: [inventoryBaseFeatures],
      },
      {
        id: "singapore-pilot",
        title: "Run a Singapore agency pilot with a clear decision",
        paragraphs: [
          "Use your own furnished-unit inventory, agency identity and contact details. Include close photographs of appliance labels, meter readings, fixtures and existing marks. Ask a colleague to read the resulting report as a landlord would: can they understand each observation without a call to the inspector?",
          `Then evaluate access management, support arrangements and total cost for your expected property and staff count. ${kiviloPublishedPricingSummary} Choose Kivilo when its connected tenancy workflow and published pricing fit the job. Give InventoryBase serious consideration when its broader inspection operations answer additional agency requirements.`,
        ],
      },
    ],
    questions: [
      {
        question: "Does InventoryBase already support check-in and check-out reports?",
        answer:
          "Yes. Its residential documentation includes both, and its features page describes comparisons, photographs and digital signatures. The useful comparison is how each product fits your agency's complete process, rather than whether InventoryBase can produce a rental report.",
      },
      {
        question: "What should a Singapore agency evaluate in Kivilo?",
        answer:
          "Evaluate the sequence from an agent-written check-in to signatures, an acknowledged change during the tenancy and a check-out finding. Also test collaboration and agency oversight with the actual people who will need access.",
      },
      {
        question: "Can we assume existing reports will migrate automatically?",
        answer:
          "No. Confirm any supported import with the provider and retain your original signed documents and evidence. This comparison does not establish an automated migration between InventoryBase and Kivilo.",
      },
    ],
    related: [
      { label: "Kivilo vs Report and Run", href: "/compare/kivilo-vs-report-and-run" },
      { label: "Kivilo vs Inventory Hive", href: "/compare/kivilo-vs-inventory-hive" },
      { label: "Kivilo vs Chapps Rental Inspector", href: "/compare/kivilo-vs-chapps-rental-inspector" },
      { label: "Choosing a rental inspection app in Singapore", href: "/guides/rental-inspection-app-singapore" },
      { label: "Singapore rental handover checklist", href: "/guides/rental-handover-checklist-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-inventory-hive",
    title: "Kivilo vs Inventory Hive for Singapore rental handovers",
    description:
      "Compare Kivilo and Inventory Hive for Singapore rental agents: inventory, tenant feedback, check-out comparisons, evidence and agency trial questions.",
    published: "2026-10-25",
    updated: "2026-12-07",
    summary:
      "Inventory Hive combines rental inventory reports, tenant feedback and comparative check-outs with features including UK regional checklists and 360-degree photography. Kivilo connects a Singapore rental agent's signed check-in, agreed tenancy changes and check-out findings. Evaluate the report and the surrounding workflow against your own agency's needs.",
    summarySources: [inventoryHiveProduct],
    introduction: [
      "Inventory Hive is a relevant comparison because it addresses rental inventories directly. For a Singapore agency, the decision should consider the practical handover, the tenant's review, the evidence available later and how the software fits local working habits. The presence of UK-oriented features does not by itself determine suitability elsewhere.",
    ],
    comparison: {
      competitor: "Inventory Hive",
      rows: [
        {
          topic: "Rental reports",
          kivilo: "Room-by-room check-in and check-out with inspector-written inventory lines.",
          competitor: "Inventories, check-ins, interim visits and check-outs.",
          source: inventoryHiveProduct,
        },
        {
          topic: "Review and approval",
          kivilo: "Landlord and tenant signatures; agreed later changes use acknowledged addenda.",
          competitor: "Tenant comments, photo feedback, approvals and e-signing.",
          source: inventoryHiveProduct,
        },
        {
          topic: "Check-out evidence",
          kivilo: "Frozen check-in reference, agreed updates and item-linked photos inform the new visit.",
          competitor: "Side-by-side comparisons with a record of tenant comments and photos.",
          source: inventoryHiveProduct,
        },
        {
          topic: "Photography",
          kivilo: "Deliberate item photos and annotations.",
          competitor: "Photo galleries and integrated 360-degree cameras.",
          source: inventoryHiveProduct,
        },
        {
          topic: "Office and property visits",
          kivilo: "Agents can work together on a tenancy. Photos upload when the phone reconnects.",
          competitor: "Web, phone and tablet access with reports synchronized between devices.",
          source: inventoryHiveApp,
        },
      ],
    },
    sections: [
      {
        id: "inventory-hive-strengths",
        title: "Where Inventory Hive deserves a closer look",
        paragraphs: [
          "Inventory Hive documents a property-focused workflow with reusable property information, branded reports and digital approvals. That makes it a serious candidate for teams producing repeated rental inspections. Its published UK regional checklists and 360-camera integration are specific capabilities to consider if they match the work your agency performs.",
          "Ask for a demonstration using your own report requirements. Confirm how any region-specific material is selected or adapted, and what the landlord and tenant will see in the finished document.",
        ],
        sources: [inventoryHiveApp, inventoryHiveProduct],
      },
      {
        id: "after-signing",
        title: "Decide what happens after the check-in is signed",
        paragraphs: [
          "In Kivilo, the signed check-in remains the agreed starting point. A later appliance replacement or removed fixture is recorded separately as an addendum. Both parties acknowledge it before it becomes part of the agreed state used for a future check-out.",
          "For an agent managing the same tenancy over time, this connects the return visit to the changes made in between. Repairs and supporting documents also belong to the tenancy, while the original condition report remains readable as the document that was signed.",
        ],
      },
      {
        id: "evidence-example",
        title: "Use a small evidence exercise to compare the experience",
        paragraphs: [
          "Photograph a chipped tile, a water meter and an air-conditioner label. Record what each picture establishes, then ask another person to review the report on a phone. Wide room coverage and close evidence serve different purposes; evaluate the photographs you need for the actual inventory.",
        ],
        bullets: [
          "Can the reader distinguish an existing chip from a new observation at check-out?",
          "Is the label readable in the report and the original photograph?",
          "How does a tenant propose a correction, and how is the response recorded?",
          "Can a replacement agent find the agreed condition without rebuilding it from messages?",
        ],
      },
      {
        id: "agency-fit",
        title: "Evaluate agency fit separately from the feature list",
        paragraphs: [
          "For a Singapore team, use your own unit descriptions, furnishing levels and agency details in the trial. Include an agent, a manager and someone acting as the tenant. Walk through access, review, signatures and the final PDF, then repeat the exercise with a change during the tenancy.",
          `Compare support, onboarding and total cost directly. ${kiviloPublishedPricingSummary} Kivilo is a candidate when its tenancy record matches your process. Inventory Hive is a candidate when its inventory tooling and reporting approach fit the team. Neither a checklist of features nor a product's home market replaces that evaluation.`,
        ],
      },
    ],
    questions: [
      {
        question: "Does Inventory Hive support comparative check-outs?",
        answer:
          "Yes. Its official product page describes side-by-side comparison and the history of tenant feedback. Kivilo also supports a check-out reference, so ask each provider to demonstrate the specific sequence your agency needs.",
      },
      {
        question: "Is Inventory Hive only relevant to UK agents?",
        answer:
          "This comparison does not establish that. Its published material includes UK regional features. A Singapore agency should confirm availability, configuration and support directly, then evaluate a report using its own requirements.",
      },
      {
        question: "Does Kivilo decide whether damage is fair wear?",
        answer:
          "No. The agent writes the inventory and records the check-out finding, including the verdict and supporting evidence. Kivilo organizes that record; it does not replace the person's assessment or guarantee an outcome in a disagreement.",
      },
    ],
    related: [
      { label: "Inventory Hive vs Kaptur for rental inventories", href: "/compare/inventory-hive-vs-kaptur" },
      { label: "Kivilo vs Report and Run", href: "/compare/kivilo-vs-report-and-run" },
      { label: "Kivilo vs InventoryBase", href: "/compare/kivilo-vs-inventorybase" },
      { label: "Kivilo vs RentCheck", href: "/compare/kivilo-vs-rentcheck" },
      { label: "Choosing a rental inspection app in Singapore", href: "/guides/rental-inspection-app-singapore" },
      { label: "Singapore rental handover checklist", href: "/guides/rental-handover-checklist-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-chapps-rental-inspector",
    title: "Kivilo vs Chapps Rental Inspector for Singapore rental agents",
    description:
      "Compare Kivilo and Chapps Rental Inspector for Singapore rental handovers: offline visits, signatures, successive inspections and agency assignments.",
    published: "2026-10-25",
    updated: "2026-11-27",
    summary:
      "Chapps Rental Inspector supports rental visits with offline capture, on-site signatures and a sequence of inspections built from previous visits. Kivilo connects an agent-written inventory to party signatures, acknowledged tenancy changes and the next check-out. Both merit a trial that follows the property beyond the first handover.",
    summarySources: [chappsProduct, chappsCheckOut],
    introduction: [
      "Consider a furnished Singapore condo with an outgoing tenant and another tenancy about to start. The agency needs to distinguish the outgoing tenant's condition report, any work between tenancies, and the next tenant's agreed inventory. That sequence is a more useful evaluation than a demonstration that ends after taking a few photographs.",
      "This comparison uses the official documentation linked below. The trial scenarios are suggested exercises for your team, not results of a hands-on benchmark.",
    ],
    comparison: {
      competitor: "Chapps Rental Inspector",
      rows: [
        {
          topic: "Rental inspection sequence",
          kivilo: "Check-out starts from the signed check-in and acknowledged updates, preserving their reference.",
          competitor: "A new visit can use a prior inspection within its move-in-to-move-out cycle.",
          source: chappsCheckOut,
        },
        {
          topic: "Working without signal",
          kivilo: "Captured media is saved on the device and queued for upload when a connection is available.",
          competitor: "The inspection app works offline and synchronizes later with Rental Manager.",
          source: chappsProduct,
        },
        {
          topic: "Signatures",
          kivilo: "Landlord and tenant sign through their accounts or in person on the agent's device.",
          competitor: "Landlords and tenants can sign in the inspection app.",
          source: chappsProduct,
        },
        {
          topic: "Delivering reports",
          kivilo: "Signed PDF delivery and private web reports; signing invitations require the party's account.",
          competitor: "After completion and synchronization, PDFs are emailed to parties whose addresses are recorded.",
          source: chappsDelivery,
        },
        {
          topic: "Agency assignments",
          kivilo: "Agency managers oversee agency tenancies; ordinary agents work their explicit assignments.",
          competitor: "Managers schedule and assign visits; an Inspector-only user sees their own properties and assignments.",
          source: chappsRoles,
        },
        {
          topic: "Recording damage",
          kivilo: "Item-linked evidence supports check-out findings and a separately published assessment.",
          competitor: "Damage observations support annotated photos and follow-up actions.",
          source: chappsProduct,
        },
      ],
    },
    sections: [
      {
        id: "successive-visits",
        title: "Chapps makes successive visits a useful starting point",
        paragraphs: [
          "Chapps documents a sequence that can include move-in, an intermediate check-up or renovation, a pre-move-out visit and move-out. Its guidance also explains how the next move-in can follow that completed cycle. This is relevant when your agency manages repeated handovers at the same property.",
          "Map your actual appointments before the demo. Include an outgoing inspection, a cleaner's return and a new tenant's arrival. Ask the vendor to show which observations carry forward, what the inspector checks afresh, and how the reports remain distinguishable.",
        ],
        sources: [chappsCheckOut],
      },
      {
        id: "agreed-changes",
        title: "What happens when the refrigerator is replaced?",
        paragraphs: [
          "Chapps keeps the original PDF when an inspector revises a finished visit in Rental Manager. The inspector can issue a full replacement report or an addendum showing the changes. For signatures on that revision, Chapps describes paper or an external signing service.",
          "Kivilo freezes the condition report when it is sent for signature. If a refrigerator is replaced during the tenancy, the agent records an addendum instead of changing that report. Once both parties acknowledge the update, it becomes part of the agreed state used when the agent starts check-out.",
          "The check-out keeps a frozen check-in reference while the agent writes the current observations. This helps a replacement agent identify which refrigerator was agreed and which condition belongs to the new visit. A fresh tenancy remains a separate record on the same property.",
        ],
        sources: [chappsCorrections],
      },
      {
        id: "handover-demo",
        title: "Demo two tenants and one appliance replacement",
        paragraphs: [
          "Create a test condo with a refrigerator, two air-conditioning remotes and a chipped cabinet door. Use invented party details and your normal room names. Run the exercise below in each product and keep the resulting documents for a colleague to review.",
        ],
        bullets: [
          "Record the first tenant's starting condition and complete the review and signature process.",
          "Record an agreed refrigerator replacement, keeping its model label and the old item's history identifiable.",
          "Start check-out with another inspector and establish which items and photographs form the reference.",
          "Record a missing remote, then show how its finding and any proposed charge reach the parties.",
          "Start the next tenancy and check that its tenant receives the appropriate condition record and access.",
        ],
      },
      {
        id: "agency-fit",
        title: "Check office roles and the report recipients",
        paragraphs: [
          "Chapps documents separate Admin, Manager, Inspector and Read Only roles. An agency should test the roles it will actually give a coordinator, a visiting agent and a manager. Review who can assign a visit, open another person's report and change company settings.",
          `For either product, read the finished PDF on a phone and verify agency identity, unit details and readable appliance photos. ${kiviloPublishedPricingSummary} Confirm Chapps' current Singapore availability, support hours and pricing directly, then choose according to the complete handover process your team has demonstrated.`,
        ],
        sources: [chappsRoles],
      },
    ],
    questions: [
      {
        question: "Does Chapps Rental Inspector support check-out from an earlier check-in?",
        answer:
          "Yes. Chapps documents basing a move-out on the earlier move-in, with rules for the sequence of visits. Include a mid-tenancy change in your demonstration to see how the exact history your agency needs is represented.",
      },
      {
        question: "Is Kivilo's offline support the same as a fully offline inspection?",
        answer:
          "Kivilo saves captured media on the device and retries uploads. That does not mean every action works without a connection: sending, signatures and shared server records need connectivity. Test the particular tasks you expect to complete on site.",
      },
      {
        question: "Does this establish which product is more popular in Singapore?",
        answer:
          "No. This is a comparison of documented workflows, not local market share or a customer survey. Confirm the requirements for your own Singapore agency through a trial and current vendor answers.",
      },
    ],
    related: [
      { label: "Kivilo vs InventoryBase", href: "/compare/kivilo-vs-inventorybase" },
      { label: "Kivilo vs Inventory Hive", href: "/compare/kivilo-vs-inventory-hive" },
      { label: "Kivilo vs SnapInspect", href: "/compare/kivilo-vs-snapinspect" },
      { label: "Choosing a rental inspection app in Singapore", href: "/guides/rental-inspection-app-singapore" },
      { label: "Singapore rental handover checklist", href: "/guides/rental-handover-checklist-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-snapinspect",
    title: "Kivilo vs SnapInspect for Singapore property agencies",
    description:
      "Compare Kivilo and SnapInspect for Singapore agencies: rental reports, configurable checklists, video, signatures, maintenance and portfolio workflows.",
    published: "2026-10-25",
    updated: "2026-12-07",
    summary:
      "SnapInspect combines configurable property inspections with reporting, scheduling and maintenance tools across several property types. Kivilo organizes the rental tenancy around signed condition reports, agreed updates, repairs and check-out findings. The practical choice is which work your agency needs to organize beyond the visit itself.",
    summarySources: [snapInspectWorkflow, snapInspectPlans],
    introduction: [
      "A Singapore agency may handle furnished residential handovers alongside routine inspections or commercial property work. Before comparing products, separate the documents your clients need from the internal jobs your staff must assign and follow up. That gives the demonstration a clear purpose.",
      "The feature descriptions below come from official product documentation. The scenarios are evaluation suggestions; they do not claim measured performance or hands-on results.",
    ],
    comparison: {
      competitor: "SnapInspect",
      rows: [
        {
          topic: "Inspection structure",
          kivilo: "Editable standard room inventory rows match the check-in's furnishing level.",
          competitor: "Custom checklists and a template library support several inspection and property types.",
          source: snapInspectApp,
        },
        {
          topic: "Evidence at the property",
          kivilo: "Item-linked photos and marks, with Pro room walkthrough videos queued on the device.",
          competitor: "Photo annotations, video capture and offline inspections with later synchronization.",
          source: snapInspectApp,
        },
        {
          topic: "Signatures and delivery",
          kivilo: "Party account or in-person signatures, followed by a completed report PDF.",
          competitor: "In-app signatures and emailed reports, with Word, PDF and Excel output described.",
          source: snapInspectWorkflow,
        },
        {
          topic: "Comparing visits",
          kivilo: "A frozen check-in reference includes acknowledged updates when check-out starts.",
          competitor: "The feature table lists copying prior inspections and side-by-side reports.",
          source: snapInspectPlans,
        },
        {
          topic: "Maintenance work",
          kivilo: "Tenancy repairs retain evidence, cost agreements and the record of resolution.",
          competitor: "Work orders, vendor management and maintenance tracking are listed by plan.",
          source: snapInspectPlans,
        },
        {
          topic: "Planning repeat visits",
          kivilo: "Properties group tenancy work, with agency assignments and management oversight.",
          competitor: "Inspection dates can repeat at chosen daily, weekly or monthly intervals.",
          source: snapInspectWorkflow,
        },
      ],
    },
    sections: [
      {
        id: "different-kinds-of-work",
        title: "Bring each kind of property work into the demo",
        paragraphs: [
          "SnapInspect publishes templates for residential, commercial, student housing and vacation rental work. Its app also supports custom checklists and follow-up tasks. An agency that needs several report formats should evaluate that flexibility with a real example of each recurring job.",
          "For a useful trial, use a furnished condo handover and a separate routine inspection checklist. Ask a colleague to make a small change to each template and produce both reports. Record the setup effort as well as the effort of completing a visit; neither is established by a feature list.",
        ],
        sources: [snapInspectApp, snapInspectWorkflow],
      },
      {
        id: "tenancy-agreement-record",
        title: "Follow the agreed condition through a repair",
        paragraphs: [
          "Kivilo's condition report belongs to a tenancy and is written by the inspector. The agent reviews the rooms, then sends the inventory for landlord and tenant signatures. A later change is recorded beside that signed document through an addendum acknowledged by both parties.",
          "Use an air-conditioner replacement as the example. Keep the original condition, the repair evidence and the replacement's details identifiable. At check-out, the agent compares the new visit with the signed check-in and acknowledged updates, then publishes any assessment separately.",
        ],
      },
      {
        id: "inspection-to-follow-up",
        title: "Test the path from an observation to the next action",
        paragraphs: [
          "SnapInspect lists work orders, custom workflow actions and third-party inspection requests among its capabilities. Confirm the relevant plan and configuration before treating those as part of your proposed setup. Ask for the same concrete follow-up exercise in both products.",
        ],
        bullets: [
          "Record a leaking tap with a close photograph and an unambiguous location.",
          "Identify who receives the issue and who may approve the proposed repair cost.",
          "Record the completed work and show how another agent finds its evidence later.",
          "Have a manager check the outstanding work without asking the original inspector for an update.",
          "Return at check-out and distinguish the original condition from the repair and the current observation.",
        ],
        sources: [snapInspectPlans],
      },
      {
        id: "evaluate-the-output",
        title: "Keep the final report and plan scope in the decision",
        paragraphs: [
          "Use Singapore unit references, your agency's identity and the furnishing details you normally record. Include a serial label, a meter reading and a small existing mark. Review the PDF on a phone and ask someone who did not attend the visit to locate each piece of evidence.",
          `${kiviloPublishedPricingSummary} Confirm SnapInspect's current quote and which features require configuration, an integration, or a higher plan. This comparison does not establish automatic migration of existing signed reports.`,
        ],
      },
    ],
    questions: [
      {
        question: "Does SnapInspect support rental move-in and move-out reports?",
        answer:
          "Yes. Its official workflow page includes residential move-in and move-out inspections. Evaluate the full sequence your team needs, including signatures, a mid-tenancy change and the final comparison.",
      },
      {
        question: "Can both products retain video from a property visit?",
        answer:
          "Yes. On Kivilo Pro workspaces, inspectors can record up to two room walkthrough videos per room (up to 60 seconds and 100 MB each) alongside item-linked still photos; printed PDF reports use photos while the verification fingerprint covers reviewed videos. SnapInspect documents in-app video capture and video links in its reports. Trial how each product delivers video for your recipients.",
      },
      {
        question: "Which should a Singapore agency shortlist?",
        answer:
          "Shortlist Kivilo for its connected rental tenancy workflow. Include SnapInspect when configurable inspection types and portfolio maintenance tools are central requirements. Use the same property scenario and confirm the current plan, local availability and support arrangements with each provider.",
      },
    ],
    related: [
      { label: "Kivilo vs Report and Run", href: "/compare/kivilo-vs-report-and-run" },
      { label: "Kivilo vs InventoryBase", href: "/compare/kivilo-vs-inventorybase" },
      { label: "Kivilo vs Chapps Rental Inspector", href: "/compare/kivilo-vs-chapps-rental-inspector" },
      { label: "Kivilo vs RentCheck", href: "/compare/kivilo-vs-rentcheck" },
      { label: "Choosing a rental inspection app in Singapore", href: "/guides/rental-inspection-app-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-rentcheck",
    title: "Kivilo vs RentCheck for Singapore rental agencies",
    description:
      "Compare Kivilo and RentCheck for Singapore rentals: agent and tenant inspection workflows, photo review, signatures, maintenance and check-out records.",
    published: "2026-10-25",
    updated: "2026-12-07",
    summary:
      "RentCheck emphasizes tenant-guided inspections, automated invitations and manager review, while also supporting staff inspections. Kivilo starts with an inspector-written rental inventory and connects it to signatures, agreed changes and check-out findings. Start by deciding who will record the condition and how your agency will review it.",
    summarySources: [rentCheckTenant, rentCheckAutomation],
    introduction: [
      "A joint handover and a tenant's mid-tenancy photo check can serve different purposes. A Singapore agent choosing software should establish which visits they expect to attend, which observations a tenant will submit, and how the parties will agree the starting condition.",
      "This article compares published workflows, not results from a product trial. It does not assume that tenant-submitted evidence or an agent's report guarantees agreement about a later deduction.",
    ],
    comparison: {
      competitor: "RentCheck",
      rows: [
        {
          topic: "Who conducts the inspection",
          kivilo: "An agent writes and reviews the room inventory before sending it for party signatures.",
          competitor: "Tenants follow guided inspections; staff can also complete visits through a professional flow.",
          source: rentCheckAutomation,
        },
        {
          topic: "Photo collection",
          kivilo: "The inspector links photographs to inventory lines.",
          competitor: "Room prompts specify photographs, condition questions and space for the tenant's notes.",
          source: rentCheckTenant,
        },
        {
          topic: "Review and follow-up",
          kivilo: "The agent reviews each room; parties review the report and sign through their accounts or in person.",
          competitor: "Managers can approve submitted inspections or request revisions; tenants receive notifications.",
          source: rentCheckTenant,
        },
        {
          topic: "Comparing move-in and move-out",
          kivilo: "Check-out uses a frozen reference from the signed check-in and acknowledged updates.",
          competitor: "Reports include side-by-side inspection comparisons and property inspection history.",
          source: rentCheckReporting,
        },
        {
          topic: "Maintenance records",
          kivilo: "Tenancy repairs hold evidence, proposed costs, party responses and resolution.",
          competitor: "Maintenance reporting and integrations can turn findings into work orders.",
          source: rentCheckReporting,
        },
        {
          topic: "Recurring inspection operations",
          kivilo: "Teams can assign tenancies and keep property records together.",
          competitor: "Scheduling and reminders can follow move-in, move-out and renewal dates.",
          source: rentCheckAutomation,
        },
      ],
    },
    sections: [
      {
        id: "choose-the-inspector",
        title: "Decide which visits the tenant will complete",
        paragraphs: [
          "RentCheck's tenant workflow uses room-by-room prompts, requested photographs and condition questions. Residents can pause and resume, and a manager can ask for missing information. That is a concrete capability to evaluate if your agency wants tenants to document periodic condition between attended handovers.",
          "Decide what your team will still inspect in person. For example, an overview photograph may show that an air-conditioner is present, while a readable label and a specific observation answer different questions. Set the evidence requirement before choosing who collects it.",
        ],
        sources: [rentCheckTenant],
      },
      {
        id: "staff-and-review",
        title: "Include the staff path and the review workload",
        paragraphs: [
          "RentCheck also documents staff inspections, configurable review steps and AI that flags potential damage. Its tenant emphasis should not be read as a claim that only tenants can use it. Ask which review settings your proposed plan includes and have a staff member complete the same sample inspection.",
          "Kivilo uses an inspector-written inventory and human assessment; it does not draft room descriptions or decide damage through AI. The agent reviews the evidence and sends the report for landlord and tenant signatures. Compare the responsibility and review steps your team expects in either approach.",
        ],
        sources: [rentCheckAutomation],
      },
      {
        id: "missing-photo-exercise",
        title: "Test an incomplete tenant submission as well as a tidy report",
        paragraphs: [
          "Use a furnished HDB flat or condo as your sample, with invented party details. Have one colleague act as the tenant and another as the reviewing agent. Deliberately leave one photograph unclear so the exercise tests how the next person resolves a gap.",
        ],
        bullets: [
          "Specify the oven interior, the air-conditioner label and an existing cabinet scratch as separate observations.",
          "Submit an unclear label image and check how the reviewer requests a usable replacement.",
          "Have the tenant question the scratch description; establish which version the parties finally review and sign.",
          "Record a later appliance replacement, then ask a new agent to identify the agreed reference for check-out.",
          "Export or share the final record and check whether the reader can distinguish missing evidence, a proposed correction and an agreed observation.",
        ],
      },
      {
        id: "singapore-fit",
        title: "Check Singapore delivery and the records you need later",
        paragraphs: [
          `Run invitations and account setup with the devices, phone numbers and email addresses your team expects to use. ${kiviloPublishedPricingSummary} Confirm RentCheck's Singapore availability, notification delivery, support hours and current plan scope directly. Published examples from another market do not answer those practical questions.`,
          "Kivilo's signed report stays separate from later acknowledged updates and published check-out assessments. RentCheck documents inspection comparisons, maintenance history and itemized deduction reports. Ask each provider to show how a correction, a replacement and a disagreement remain understandable to the landlord, tenant and next agent.",
        ],
        sources: [rentCheckReporting],
      },
    ],
    questions: [
      {
        question: "Is RentCheck only for tenant-completed inspections?",
        answer:
          "No. Its documentation also describes a staff inspection flow. The comparison should consider which visits residents complete, how staff take over when needed and who reviews the resulting evidence.",
      },
      {
        question: "Does Kivilo let the tenant agree the condition report?",
        answer:
          "Yes. The tenant and landlord review and sign the inspector's report through their own accounts or in person on the agent's device. Later published updates have a separate acknowledgement process, preserving the original signed report.",
      },
      {
        question: "Does this comparison show that either product prevents deposit disputes?",
        answer:
          "No. Clear evidence can help people understand what was recorded, but this documentation comparison establishes no dispute outcome. Test how the record shows the starting condition, subsequent changes and the reasons for each proposed deduction.",
      },
    ],
    related: [
      { label: "Kivilo vs Inventory Hive", href: "/compare/kivilo-vs-inventory-hive" },
      { label: "Kivilo vs SnapInspect", href: "/compare/kivilo-vs-snapinspect" },
      { label: "Kivilo vs Chapps Rental Inspector", href: "/compare/kivilo-vs-chapps-rental-inspector" },
      { label: "Choosing a rental inspection app in Singapore", href: "/guides/rental-inspection-app-singapore" },
      { label: "Singapore rental handover checklist", href: "/guides/rental-handover-checklist-singapore" },
    ],
  },
  {
    slug: "kivilo-vs-elumi-home",
    category: "staging",
    title: "Kivilo vs ElumiHome: Singapore virtual staging pricing, styles and workflows",
    description: `Compare Kivilo (Free 5 trial credits, pay-as-you-go Credit Packs from S$${starterPack.priceSgd}, S$${PRO_PRICE_SGD_PER_SEAT}/mo Pro with ${PRO_MONTHLY_STAGINGS} monthly credits, 30-photo Drop & Go batches and handover reports) with ElumiHome (18 SG styles, S$29 Agent Starter, S$79 Agent Pro and renovation packs).`,
    published: "2026-12-23",
    updated: "2026-12-23",
    summary: `Both Kivilo and ElumiHome are built for Singapore HDB and condominium rooms and price cleanly in SGD. ElumiHome focuses deeply on interior design visualization, offering 18 localized styles, selective inpainting, and Renovation Design Packs with contractor handoff notes starting at S$29/mo (Agent Starter) and S$79/mo (Agent Pro). Kivilo pairs Drop & Go 30-photo batch staging, automated window verification with automatic credit refunds, unlimited free HDR, CEA labeling, and pay-as-you-go non-expiring packs from S$${starterPack.priceSgd} with full CEA rental forms, CDD screening, and signed check-in/check-out handover reports.`,
    summarySources: [elumiHomeMain, elumiHomePricing],
    introduction: [
      "Singapore property agents looking for local HDB and condo virtual staging often shortlist Kivilo and ElumiHome because both publish transparent SGD pricing and understand compact Singapore layouts better than US suburban staging tools.",
      "This comparison cites ElumiHome’s live public documentation as of December 2026 to clarify where each tool fits best, and how to test both on one real Singapore unit before choosing.",
    ],
    comparison: {
      competitor: "ElumiHome",
      rows: [
        {
          topic: "Free trial & pay-as-you-go option",
          kivilo: `Free plan includes ${FREE_MONTHLY_STAGINGS} trial staging credits, unlimited free HDR, and ${FREE_ACTIVE_PROPERTIES} active properties. Non-expiring Credit Packs start at S$${starterPack.priceSgd} (${starterPack.credits} credits) with no subscription.`,
          competitor: "Free account includes 1 watermarked redesign credit with no credit card required; top-up credits valid up to 12 months.",
          source: elumiHomePricing,
        },
        {
          topic: "Agent subscription pricing (SGD)",
          kivilo: `Pro is S$${PRO_PRICE_SGD_PER_SEAT}/mo per seat (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo billed yearly at S$${PRO_ANNUAL_PRICE_SGD_PER_SEAT}/yr) with ${PRO_MONTHLY_STAGINGS} monthly credits (S$${proRatePerCredit}/Standard render) plus unlimited HDR, listings, CEA forms, CDD checks, and handover reports.`,
          competitor: "Agent Starter is S$29/mo (50 credits, ~25 room stagings, 20 generations/day); Agent Pro is S$79/mo (300 credits, ~150 stagings, 50 generations/day). Unused monthly credits do not roll over.",
          source: elumiHomePricing,
        },
        {
          topic: "Styles, batching & renovation tools",
          kivilo: "6 Singapore-calibrated styles (Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, Blue Sky & Twilight), 30-photo Drop & Go batching, automated window verification with automatic credit refund, and optional CEA photo badges.",
          competitor: "18 localized Singapore interior styles with geometry-aware placement, selective inpainting, floor-plan analysis, and printable Renovation Design Packs with SGD renovation cost estimates on higher tiers.",
          source: elumiHomeMain,
        },
        {
          topic: "End-to-end agency workflow",
          kivilo: "Covers the full property lifecycle after staging: MRT/1 km school listing copy, tracked PropertyGuru/99.co/WhatsApp links, CEA Forms 3/4/7/8, PMLPFTF CDD/UCPDD screening, and signed check-in to check-out condition reports.",
          competitor: "Focused on interior design visualization, virtual staging, and renovation planning packs for homeowners, interior designers, and property agents.",
          source: elumiHomeMain,
        },
      ],
    },
    sections: [
      {
        id: "where-elumi-fits",
        title: "Where ElumiHome is the stronger fit",
        paragraphs: [
          "If your primary pitch to resale buyers or BTO/HDB homeowners is exploring many interior design concepts (18 localized styles), generating printable Renovation Design Packs with SGD cost estimates and contractor checklists, or using selective inpainting to iterate on renovation ideas, ElumiHome is purpose-built for that design-heavy workflow.",
          "At S$29/month on Agent Starter (~25 stagings) or S$79/month on Agent Pro (~150 stagings), high-volume staging-only teams who already run separate software for CEA forms and rental handovers can produce many design variants quickly.",
        ],
        sources: [elumiHomeMain, elumiHomePricing],
      },
      {
        id: "where-kivilo-fits",
        title: "Where Kivilo is the stronger fit",
        paragraphs: [
          `If you are a working Singapore rental or resale agent who wants fast, honest listing prep without paying for three separate apps, Kivilo combines Marketing Studio with compliance and handovers in one workspace. Drop & Go lets you queue up to 30 mixed rooms at once, runs an automated architectural verifier that protects every HDB or condo window (retrying once and refunding credits automatically if a window shifts), and exports CEA-labeled portal bundles.`,
          `Agents who stage occasionally can buy non-expiring Credit Packs from S$${starterPack.priceSgd} without any monthly subscription, while Pro (S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) unlocks ${PRO_MONTHLY_STAGINGS} monthly credits, unlimited free HDR, verified MRT and 1 km school copy, CEA Forms 3/4/7/8, June 2025 PMLPFTF CDD/UCPDD screening, and signed check-in/check-out condition reports on iOS, Android, and web.`,
        ],
      },
      {
        id: "practical-test",
        title: "How to test both on one Singapore flat",
        paragraphs: [
          "Take 3 real smartphone photos from a cluttered HDB or condo unit (living room with sliding balcony glass, compact common bedroom with wall aircon, and an occupied kitchen) and run both apps side by side:",
        ],
        bullets: [
          "Check whether sliding windows, window grilles, aircon trunking, and built-in wardrobes remain in their exact physical positions.",
          "Check whether room furniture scale leaves realistic Singapore walking clearance (80 to 90 cm around beds and dining tables).",
          "Compare total monthly cost once you include listing copy, CEA compliance forms, CDD screening, and handover inspection reporting.",
        ],
      },
    ],
    questions: [
      {
        question: "Which tool offers more interior design styles for renovation pitches?",
        answer: "ElumiHome lists 18 localized Singapore interior design styles plus printable Renovation Design Packs with SGD estimates and contractor checklists. Kivilo focuses on 6 high-conversion residential listing styles (Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, and Blue Sky & Twilight) tuned for realistic PropertyGuru and 99.co ads.",
      },
      {
        question: "Can I buy virtual staging credits without a monthly subscription?",
        answer: `Yes. Kivilo offers pay-as-you-go Credit Packs on web starting at S$${starterPack.priceSgd} for ${starterPack.credits} credits that never expire, alongside a Free plan with ${FREE_MONTHLY_STAGINGS} trial credits and unlimited free HDR lighting polish.`,
      },
      {
        question: "Does ElumiHome include rental check-in reports or CEA PMLPFTF CDD screening?",
        answer: "Based on ElumiHome’s public documentation, it focuses on AI virtual staging, interior design visualization, and renovation design packs rather than rental condition reports or CEA PMLPFTF compliance workflows. Kivilo covers both staging and post-deal rental handovers and CEA forms in one app.",
      },
    ],
    related: [
      { label: "Explore Kivilo Virtual Staging", href: "/virtual-staging" },
      { label: "Kivilo vs Virtual Staging AI", href: "/compare/kivilo-vs-virtual-staging-ai" },
      { label: "CEA ethical advertising rules for virtual staging", href: "/guides/cea-virtual-staging-rules-singapore" },
      { label: "Kivilo vs PropWiz", href: "/compare/kivilo-vs-propwiz" },
    ],
  },
  {
    slug: "kivilo-vs-propwiz",
    category: "inspection",
    title: "Kivilo vs PropWiz: CEA forms, AI market data and rental handovers in Singapore",
    description: `Compare Kivilo (native offline check-in/check-out photo reports, CEA rental forms 3/4/7/8, PMLPFTF CDD/UCPDD PDFs, virtual staging and S$${PRO_PRICE_SGD_PER_SEAT}/mo Pro) with PropWiz (URA/HDB market intelligence, WhatsApp property AI, calculators and CEA templates).`,
    published: "2026-12-23",
    updated: "2026-12-23",
    summary: `PropWiz and Kivilo solve complementary parts of a Singapore property agent’s week. PropWiz focuses on market intelligence, URA/HDB/data.gov.sg transaction research, ABSD/LTV/TDSR/CPF calculators, a WhatsApp property AI assistant, and CEA/transaction document support (paid plans starting around S$41.67 to S$50/mo). Kivilo focuses on execution from marketing through tenancy close: Drop & Go virtual staging, digital CEA Forms 3/4/7/8, Annex A and June 2025 PMLPFTF CDD/UCPDD PDFs, native offline check-in/check-out photo condition reports, and SHA-256 verified signed PDFs.`,
    summarySources: [propWizHome, propWizPricing],
    introduction: [
      "Singapore real estate salespersons often compare PropWiz and Kivilo when building a modern digital stack for CEA paperwork and client presentations. Although both serve Singapore agents and address CEA compliance workflows, they are built around different core jobs.",
      "This comparison uses PropWiz’s live public website as of December 2026 to help you decide whether you need one or both in your agency toolkit.",
    ],
    comparison: {
      competitor: "PropWiz",
      rows: [
        {
          topic: "Primary focus",
          kivilo: "Visual listing marketing (Drop & Go virtual staging, free HDR, tracked links), digital CEA rental forms & PMLPFTF CDD/UCPDD screening, and full rental check-in, maintenance, and check-out condition reports.",
          competitor: "Singapore property market intelligence (URA, HDB, data.gov.sg transaction data), WhatsApp AI assistant, affordability calculators (ABSD, LTV, TDSR, CPF), and CEA/transaction document workflow support.",
          source: propWizHome,
        },
        {
          topic: "Check-in & check-out photo condition reports",
          kivilo: "Native iOS, Android, and web offline photo capture queue, multi-level floor plan pinning, non-destructive photo markup, dual landlord/tenant digital signatures, side-by-side check-out baseline comparison, deposit statements, and SHA-256 PDF verifier.",
          competitor: "Public product pages focus on market directories, research, AI assistant, and transaction paperwork templates rather than room-by-room offline photo handover inspections and check-out deposit statements.",
          source: propWizHome,
        },
        {
          topic: "CEA forms & PMLPFTF compliance",
          kivilo: "Digital CEA rental Forms 3, 4, 7 and 8 (with pink continuation sheet and full encrypted NRIC printing), CEA Annex A foreign pass checklists, and June 2025 PMLPFTF CDD/UCPDD Forms A1 to D and U1 to U6 with automated sanctions screening.",
          competitor: "Provides CEA guidance and digital document support covering prescribed estate agency agreements, CDD/ECDD compliance checks, OTPs, and tenancy agreement templates.",
          source: propWizHome,
        },
        {
          topic: "Published pricing (SGD)",
          kivilo: `Free for up to ${FREE_ACTIVE_PROPERTIES} active properties (${FREE_MONTHLY_STAGINGS} trial stagings, 2 CEA client checks, unlimited free HDR). Pro is S$${PRO_PRICE_SGD_PER_SEAT}/mo (or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly) with unlimited properties, ${PRO_MONTHLY_STAGINGS} monthly staging credits, and unlimited CEA client checks.`,
          competitor: "Free basic tier available; paid credit-based subscriptions start from S$41.67 to S$50/month on Basic plans, scaling to Pro and Max tiers for full-time agents and teams.",
          source: propWizPricing,
        },
      ],
    },
    sections: [
      {
        id: "where-propwiz-fits",
        title: "Where PropWiz fits best",
        paragraphs: [
          "PropWiz is built as a Singapore property research and advisory co-pilot. If you spend a large part of your week pulling URA/HDB historical PSF trends, calculating ABSD, LTV, TDSR, or CPF scenarios for buyers, or answering quick market questions inside WhatsApp, PropWiz’s data integrations and calculators are directly tailored to those pre-transaction conversations.",
        ],
        sources: [propWizHome, propWizPricing],
      },
      {
        id: "where-kivilo-fits",
        title: "Where Kivilo fits best",
        paragraphs: [
          "Kivilo is built for everything that happens once a landlord or tenant instructs you on a real unit: shooting and staging listing rooms without distorting windows, capturing Share-to-Kivilo PDFs from OneDrive or WhatsApp for renewals, completing digital CEA Forms 3/4/7/8, Annex A foreign pass checks, and June 2025 PMLPFTF CDD/UCPDD records, and walking the unit room by room for signed check-in and check-out condition reports that work even in basement or poor-signal condos.",
          "Every issued Kivilo report carries a SHA-256 fingerprint verifiable locally in any browser at my.kivilo.app/verify, and Kivilo strictly keeps AI out of condition inventories so the human inspector stays in full control of every recorded fact.",
        ],
      },
      {
        id: "can-agents-use-both",
        title: "Choosing one or pairing both",
        paragraphs: [
          "Resale-heavy buyer agents who rarely manage rental handovers often prioritize a research and calculator platform like PropWiz alongside a pay-as-you-go Kivilo staging pack when they need crisp listing visuals.",
          "Rental, leasing, and full-lifecycle residential agents who handle handovers, renewals, virtual staging, and CEA compliance forms every month get an all-in-one operational workspace inside Kivilo without juggling separate photo, PDF, signing, and staging subscriptions.",
        ],
      },
    ],
    questions: [
      {
        question: "Does Kivilo replace URA/HDB PSF transaction portals?",
        answer: "No. Kivilo focuses on property marketing visuals (virtual staging, HDR, MRT/1 km school listing copy, tracked links), CEA rental compliance (Forms 3/4/7/8, Annex A, PMLPFTF CDD/UCPDD), and signed check-in/check-out handover reports rather than historical URA transaction charting.",
      },
      {
        question: "Can I use Kivilo on both iPhone and Android during condo handovers with weak signal?",
        answer: "Yes. Kivilo runs natively on iOS and Android as well as web. Inspection photos queue locally the instant you shoot them and retry automatically until storage confirms receipt, so poor condo signal never loses evidence.",
      },
      {
        question: "How does Kivilo handle lease renewals when my Tenancy Agreement is in OneDrive or WhatsApp?",
        answer: "Share the TA PDF directly to Kivilo from OneDrive, Files, or WhatsApp on iPhone or Android. Kivilo reads key lease dates and party details into a new renewal workspace so you can generate your CEA forms, Annex A, and CDD records without retyping everything.",
      },
    ],
    related: [
      { label: "Singapore CEA Forms & PMLPFTF CDD Readiness Checker", href: "/tools/cea-cdd-pmlpftf-checklist" },
      { label: "CEA PMLPFTF 2025 CDD & UCPDD guide", href: "/guides/cea-pmlpftf-2025-cdd-ucpdd-guide-singapore" },
      { label: "CEA Forms 3, 4, 7 and 8 digital signing guide", href: "/guides/cea-forms-3-4-7-8-digital-signing-singapore" },
      { label: "Kivilo vs ElumiHome", href: "/compare/kivilo-vs-elumi-home" },
    ],
  },
]
