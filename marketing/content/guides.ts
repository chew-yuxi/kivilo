import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_MYR_PER_SEAT,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
} from '../../src/lib/plan-limits'
import type { ResourceArticle } from './types'

export const guides: ResourceArticle[] = [
  {
    slug: 'virtual-staging-singapore-guide',
    category: 'staging',
    title: 'Virtual staging for Singapore HDB, condo and landed listings',
    description: 'How Singapore agents use virtual staging honestly across HDB flats, condos and landed homes: room selection, window locks, style picks and tracked portal links.',
    published: '2026-12-06',
    updated: '2026-12-12',
    summary: 'Effective virtual staging in Singapore shows true-to-scale furniture without altering HDB or condo windows, aircon units, or built-in wardrobes. Shoot straight at chest height, apply free HDR lighting polish, stage living rooms and bedrooms in Modern Condo or Japandi, declutter occupied kitchens or yards, and publish tracked links with nearby MRT and 1 km school details.',
    heroFigure: {
      src: '/staging/living-after.jpg',
      alt: 'Virtually staged Modern Condo Singapore living room keeping the original sliding balcony glass and ceiling cove.',
      caption: 'Kivilo stages Singapore condo and HDB living rooms to real proportions while locking windows and floor grids.',
      width: 1200,
      height: 900,
    },
    cardThumb: {
      src: '/staging/bedroom-after.jpg',
      alt: 'Virtually staged Japandi bedroom keeping original HDB sliding window and wall aircon intact.',
      caption: 'Japandi bedroom staging inside Kivilo Marketing Studio.',
      width: 1200,
      height: 900,
    },
    introduction: [
      'A messy tenanted flat or an empty resale bedroom makes good spaces feel cramped in portal thumbnails. At the same time, international virtual staging tools built for huge suburban US houses often cram oversized sectionals or delete sliding windows in compact Singapore apartments.',
      'Follow this practical workflow to stage HDB, condominium, and landed properties in minutes while staying accurate for viewings.',
    ],
    sections: [
      {
        id: 'shoot-for-true-scale',
        title: '1. Shoot honestly before touching any staging control',
        paragraphs: [
          'Stand near a corner doorway at chest height with the standard 1x wide lens rather than ultra-wide 0.5x distortion. Keep vertical wall lines straight, switch on ceiling lights, and open sheer day curtains so daylight fills the room naturally.',
          'Upload originals directly from your phone camera roll and leave the room picker on Auto so Kivilo tags Master bedroom, Living room, Kitchen, Balcony, or Study automatically.',
        ],
      },
      {
        id: 'match-style-to-property',
        title: '2. Pick the right style for HDB, condo or landed units',
        paragraphs: [
          'Different Singapore buyer and tenant demographics respond to understated, realistic arrangements rather than loud luxury renders inside modest layouts.',
        ],
        bullets: [
          'Modern Condo: best all-rounder for city-fringe and suburban condominium living rooms and dining areas.',
          'Japandi and Minimalist: ideal for compact HDB and condo common bedrooms where 80 to 90 cm walking clearance keeps the room feeling calm and honest.',
          'Luxury Landed: suited for GCB, semi-detached, and penthouse listings with generous ceiling heights and marble or timber finishes.',
          'Declutter Only: best for tenanted kitchens, service yards, and occupied bedrooms where removing boxes, laundry racks, and cables solves 90% of the visual friction.',
          'Blue Sky & Twilight: best for balconies, pool-facing patios, and landed exteriors.',
        ],
        figure: {
          src: '/staging/bedroom-after.jpg',
          alt: 'Virtually staged Japandi bedroom keeping original HDB sliding window, trunking, and aircon unit intact.',
          caption: 'Japandi styling preserves HDB window bars, aircon placement, and real mattress-to-wardrobe spacing.',
          width: 1200,
          height: 900,
        },
      },
      {
        id: 'keep-windows-and-check-copy',
        title: '3. Verify window integrity, copy and portal analytics',
        paragraphs: [
          'Kivilo runs an automated architectural verifier after rendering to ensure no window, curtain span, or structural doorway was walled over, automatically retrying once and refunding credits if a shot still fails.',
          'Once approved, pair your staged images with untouched originals, generate verified nearby MRT stations and 1 km primary school lists, and share tracked PropertyGuru, 99.co, EdgeProp, SRX, Instagram, Facebook, and WhatsApp links so your landlord sees live view and enquiry numbers.',
        ],
      },
    ],
    questions: [
      {
        question: 'Should I virtually stage kitchens and bathrooms in Singapore?',
        answer: 'Usually no. Buyers and tenants judge kitchens and bathrooms by exact cabinet finishes, appliances, and tile condition. Use Declutter Only to clear bottles, sponges, and dishes, or apply free HDR lighting polish without adding synthetic fixtures.',
      },
      {
        question: 'Can I use virtual staging before a landlord signs an exclusive or tenancy?',
        answer: 'Yes, once you have the owner’s authorization to market the property. Kivilo lets you create a property record for Marketing & listing before any tenancy exists, then transition seamlessly into floor plans and check-in reports once a tenant signs.',
      },
    ],
    related: [
      { label: 'Explore Kivilo Virtual Staging', href: '/virtual-staging' },
      { label: 'CEA ethical advertising rules for virtual staging in Singapore', href: '/guides/cea-virtual-staging-rules-singapore' },
      { label: 'How to virtually stage an entire property listing in minutes', href: '/guides/batch-virtual-staging-property-listings' },
      { label: 'Kivilo vs Virtual Staging AI', href: '/compare/kivilo-vs-virtual-staging-ai' },
    ],
  },
  {
    slug: 'cea-virtual-staging-rules-singapore',
    category: 'staging',
    title: 'CEA ethical advertising rules for virtual staging in Singapore',
    description: 'A practical Singapore compliance checklist for property agents using AI virtual staging on PropertyGuru, 99.co and EdgeProp: disclosure labels, true dimensions and owner consent.',
    published: '2026-12-06',
    updated: '2026-12-06',
    summary: 'Under Singapore’s Council for Estate Agencies (CEA) Code of Ethics and Practice Guidelines on Ethical Advertising, property listing photos must represent the actual unit truthfully without hiding defects, shifting structural features, or distorting room size. Label virtually staged images clearly, keep unedited photos visible alongside staged views, and obtain written owner consent before advertising.',
    summarySources: [{ label: 'Council for Estate Agencies (CEA) Singapore', url: 'https://www.cea.gov.sg/' }],
    heroFigure: {
      src: '/staging/kitchen-after.jpg',
      alt: 'Decluttered Singapore kitchen keeping the real cabinets, window view, stove, and sink unchanged.',
      caption: 'Ethical enhancement clears temporary clutter without fabricating permanent fixtures, hiding damage, or changing window views.',
      width: 1200,
      height: 900,
    },
    cardThumb: {
      src: '/staging/kitchen-after.jpg',
      alt: 'Decluttered Singapore kitchen preserving all permanent cabinetry and window views.',
      caption: 'Honest visual enhancement keeps permanent finishes and architectural openings untouched.',
      width: 1200,
      height: 900,
    },
    introduction: [
      'AI virtual staging helps prospective tenants and buyers picture how an empty or cluttered apartment can feel. In Singapore, however, misleading property photographs carry serious portal suspension and CEA disciplinary risks.',
      'This guide summarizes practical habits agents follow under CEA ethical advertising rules and major portal policies. It is practical workflow guidance, not legal advice; always verify current circulars directly with your Key Executive Officer (KEO) and CEA.',
    ],
    sections: [
      {
        id: 'cea-truthful-representation',
        title: '1. Never alter structure, views, or defects',
        paragraphs: [
          'Photos must show the actual unit being marketed, never a neighbouring stack, showflat, or old listing from years ago. Never use AI tools to erase wall cracks, water stains, damp patches, electrical trunking, or pylons outside a window, and never fabricate balcony views or delete permanent columns.',
          'Kivilo’s staging pipeline locks camera geometry, windows, glass doors, aircon units, and built-in cabinetry in pixel position, and automatically runs a post-render architectural verifier to catch and discard window alterations before they reach your gallery.',
        ],
        sources: [{ label: 'CEA official portal', url: 'https://www.cea.gov.sg/' }],
      },
      {
        id: 'clear-disclosure-and-originals',
        title: '2. Disclose "Virtually staged" clearly and keep unedited photos',
        paragraphs: [
          'Whenever an image contains AI-added furniture, decor, or sky changes, buyers and tenants must immediately know the room is virtually staged rather than furnished as seen.',
          'Best practice on PropertyGuru, 99.co, and EdgeProp is two-fold: include a crisp visible "Virtually staged" label on the enhanced image or caption, and upload unedited actual-condition photos in the same gallery so prospects see the real bare room before viewing.',
        ],
        bullets: [
          'Toggle on Kivilo’s built-in "Virtually staged" badge when exporting ZIP archives or publishing tracked microsites.',
          'Keep original untouched photos grouped inside the same property campaign and include bare shots on portals.',
          'Use true-to-scale furniture so a compact common bedroom clearly shows realistic bed and wardrobe spacing.',
        ],
      },
      {
        id: 'consent-and-particulars',
        title: '3. Owner consent and mandatory salesperson particulars',
        paragraphs: [
          'Always secure the property owner’s written consent before publishing advertisements or uploading photos, and display your registered name, CEA registration number, agency name, and estate agent licence number clearly across portal and microsite listings.',
        ],
      },
    ],
    questions: [
      {
        question: 'Can I use Declutter Only on tenanted units without misleading viewers?',
        answer: 'Yes, for loose personal belongings like boxes, clothes racks, toiletries, and cords. Never erase permanent damage such as peeling paint, cracked tiles, mould, or missing fixtures, and include clear actual photos so viewings hold zero surprises.',
      },
      {
        question: 'How does Kivilo support CEA labeling automatically?',
        answer: 'Kivilo displays a "Virtually staged" badge across public tracked listing links, applies optional disclosure labels in batch ZIP exports, preserves untouched originals beside every render, and includes your CEA registration and agency licence details in your agent profile.',
      },
    ],
    related: [
      { label: 'Explore Kivilo Virtual Staging', href: '/virtual-staging' },
      { label: 'Virtual staging for Singapore HDB, condo and landed listings', href: '/guides/virtual-staging-singapore-guide' },
      { label: 'Kivilo vs Virtual Staging AI', href: '/compare/kivilo-vs-virtual-staging-ai' },
    ],
  },
  {
    slug: 'batch-virtual-staging-property-listings',
    category: 'staging',
    title: 'How to virtually stage an entire property listing in minutes',
    description: 'Use Kivilo Drop & Go batch staging to upload up to 30 photos, let Auto room detection and Smart defaults configure every room, review splits and export a CEA-ready ZIP.',
    published: '2026-12-06',
    updated: '2026-12-06',
    summary: 'Drop & Go lets agents select up to 30 photos in one batch, automatically detect each room type, apply Smart defaults (interiors staged, balconies set to Blue Sky & Twilight, kitchens and bathrooms skipped), run 4 background workers with automatic window checks, inspect Before/After splits, and export or publish in minutes.',
    heroFigure: {
      src: '/staging/bedroom-after.jpg',
      alt: 'Batch-staged Singapore bedroom keeping windows and built-in wardrobe intact.',
      caption: 'Stage an entire apartment shoot in one Drop & Go batch instead of tuning photos individually.',
      width: 1200,
      height: 900,
    },
    cardThumb: {
      src: '/staging/living-after.jpg',
      alt: 'Modern Condo virtually staged living room ready for PropertyGuru and 99.co.',
      caption: 'Drop up to 30 photos, apply Smart defaults, and review Before/After splits in one flow.',
      width: 1200,
      height: 900,
    },
    introduction: [
      'Staging one hero photo is easy. Preparing a complete 12-to-25 photo property launch on your phone while moving between viewings is where per-image tools fall apart. Kivilo Drop & Go handles the whole property shoot in one queue.',
    ],
    sections: [
      {
        id: 'step-1-drop-and-detect',
        title: '1. Drop up to 30 photos with Auto room detection',
        paragraphs: [
          'Open Marketing Studio on web or tap Add photos on iOS or Android to pick up to 30 listing shots at once. Leave room labels on Auto and Kivilo classifies Living room, Master bedroom, Bedroom, Kitchen, Bathroom, Balcony, Study, and Exterior automatically.',
        ],
      },
      {
        id: 'step-2-smart-defaults',
        title: '2. Review Smart defaults and mix styles per room',
        paragraphs: [
          'Pick one default look such as Modern Condo or Japandi. Smart defaults assign your look to bedrooms and living areas, automatically switch balconies and facades to Blue Sky & Twilight, and mark kitchens and bathrooms as Skipped so you do not waste credits on spaces best shown unedited.',
          'Need a kitchen decluttered or a study turned into a second bedroom? Tap any card to change its individual style or switch to Stage all before starting.',
        ],
      },
      {
        id: 'step-3-background-and-review',
        title: '3. Leave the screen while 4 workers render and verify',
        paragraphs: [
          'Once you tap Stage photos, Kivilo queues 4 parallel background workers and deduplicates identical photo-style pairs. You can close the drawer or switch properties while renders finish and pass the automated window-preservation check.',
          'Tap Review & export when ready to swipe through Before/After splits, exclude or regenerate any frame, or save a ZIP file stamped with optional CEA "Virtually staged" labels and your watermark.',
        ],
        bullets: [
          'Standard 1K uses 1 credit per staged photo; Studio HD 2K uses 2 credits per staged photo.',
          'If a render fails the window check after automatic retry, its credits refund to your balance immediately.',
          'Use free HDR lighting polish (0 credits) on skipped kitchens, bathrooms, and service yards.',
        ],
      },
    ],
    questions: [
      {
        question: 'Can I mix Modern Condo, Declutter Only, and Blue Sky & Twilight in one batch?',
        answer: 'Yes. Drop & Go supports mixed per-photo styles in a single batch submission, so you can stage a living room in Modern Condo, declutter a kitchen, and brighten a balcony in one tap.',
      },
      {
        question: 'What happens if I only have a few credits left in my monthly allowance?',
        answer: 'The batch composer shows your exact credit balance and lets you either uncheck extra rooms or trim the queue to match your remaining credits before reserving any usage.',
      },
    ],
    related: [
      { label: 'Explore Kivilo Virtual Staging', href: '/virtual-staging' },
      { label: 'Virtual staging for Singapore HDB, condo and landed listings', href: '/guides/virtual-staging-singapore-guide' },
      { label: 'Kivilo vs BoxBrownie', href: "/compare/kivilo-vs-boxbrownie" },
    ],
  },
  {
    slug: 'rental-handover-checklist-singapore',
    title: 'Rental handover checklist for Singapore property agents',
    description: 'A practical Singapore rental handover checklist covering rooms, keys, meter readings, appliances, condition photos, signatures and the next check-out.',
    published: '2026-10-25',
    updated: '2026-12-12',
    summary: 'At handover, photograph each room, note the condition of its contents, count each set of keys and record the meter readings. Review the inventory with the landlord and tenant and keep a signed copy for check-out. The example below shows how a room photo and its inventory entry fit together in the finished report.',
    summarySources: [{ label: 'View a completed property condition report (PDF)', url: 'https://kivilo.app/reports/property-condition-report.pdf' }],
    heroFigure: {
      src: '/reports/report-inventory.webp',
      alt: 'Kivilo condition report page showing Living room inventory entries paired with an unedited Singapore apartment photograph and a marked close-up of the TV console.',
      caption: 'Completed Kivilo condition report pairing written room inventory with unedited, marked photo evidence.',
      width: 1191,
      height: 1684,
    },
    introduction: [
      'Use this checklist for the physical handover of a Singapore rental home. Adapt it to the actual unit, furnishing level and agreed arrangements. A studio, an HDB flat and a furnished condominium will need different room and item lists.',
      'Walk through in the same order every time: prepare the record, inspect each room, reconcile keys and readings, then review together. A generic “good condition” tick is less useful than a description another person can locate months later.',
    ],
    sections: [
      {
        id: 'before-the-visit',
        title: '1. Prepare before everyone arrives',
        paragraphs: [
          'Confirm the full address and unit number, visit date, landlord and tenant details, furnishing level and who will attend. Open the correct tenancy and prepare its rooms before entering areas with poor reception. Charge the phone and check available storage.',
        ],
        bullets: [
          'Bring the agreed inventory, any previous condition record and a list of known work still outstanding.',
          'Use room names that distinguish similar spaces, such as “Bedroom 2, beside kitchen”.',
          'Arrange access to cupboards, storage areas and any meters you are authorised to inspect.',
        ],
      },
      {
        id: 'room-by-room',
        title: '2. Describe the room, then its contents',
        paragraphs: [
          'Work around each room in a consistent direction. Inspect visible surfaces first, then fittings and furniture. Separate what you observed from what you could not check. “Oven exterior clean; heating function not tested” is more precise than “oven working”.',
        ],
        bullets: [
          'Walls, ceilings and floors: stains, cracks, chips, scratches and their positions.',
          'Doors and windows: handles, locks, visible damage, opening and closing where accessible.',
          'Kitchen and bathrooms: cabinets, worktops, sanitary fittings and visible signs of leaks.',
          'Furniture, curtains and fittings: quantity, identifying details, condition and missing parts.',
          'Balcony, utility area and storage: include them explicitly when part of the handover.',
        ],
        figure: {
          src: '/guides/floor-plans.jpg',
          alt: 'Kivilo Check-in floor plan screen with Living room, Master bedroom, and Kitchen pinned on the layout.',
          caption: 'Mapping rooms onto the unit floor plan keeps bedrooms, baths, and helper quarters unambiguous at check-out.',
        },
      },
      {
        id: 'keys-meters-appliances',
        title: '3. Count keys, read meters and identify appliances',
        paragraphs: [
          'Treat these as distinct inventory entries. “Keys handed over” does not establish which doors they operate or how many sets changed hands. Photograph a meter reading and its identifier together where possible; retain the date and unit of measurement with the written value.',
        ],
        bullets: [
          'Count entrance, gate, bedroom and letterbox keys separately; include access cards and remotes.',
          'Record electricity, water and gas readings where applicable and accessible; say when a reading is unavailable.',
          'For aircon units, refrigerator, washer and other supplied appliances, record brand, model, serial number and accessories where visible.',
          'Describe the actual operating check performed and any limitations. Do not infer a service history from appearance.',
        ],
      },
      {
        id: 'evidence',
        title: '4. Pair a useful description with useful evidence',
        paragraphs: [
          'Take a wider photo to locate the item, then a close photo of the relevant detail. “Living room sideboard, lower-right door: short pale scuff near handle” tells the next inspector where to look. Link the close photo to that item instead of leaving it in an unlabelled camera roll.',
          'A walkthrough video supplies context; take deliberate stills for serial plates and meter digits. Check sharpness before leaving. In Kivilo, photos can carry circles, arrows or freehand marks while the original remains separate. You write the inventory and review its evidence yourself.',
        ],
        figure: {
          src: '/guides/handover-check-in-out.jpg',
          alt: 'Kivilo Living room check-in inventory alongside Kitchen check-out room comparison screen.',
          caption: 'Item-linked photos in Kivilo stay beside each inventory row from check-in through check-out.',
        },
        sources: [{ label: 'Kivilo: inventory, photo markup and report workflow', url: 'https://kivilo.app/#how-it-works' }],
      },
      {
        id: 'review-and-sign',
        title: '5. Review the complete record before signing',
        paragraphs: [
          'Read back unclear descriptions, check quantities and reconcile the key count with both parties. Record outstanding work with enough detail to follow up. Confirm all intended photos have uploaded and appear beside the correct rooms before sending the report.',
          'Kivilo freezes report content when it is sent for signature. Landlord and tenant can sign on the agent’s device or through their own accounts. Review the public condition-report PDF to see how inventory, evidence and signatures appear in a document someone can keep.',
        ],
        sources: [
          { label: 'Kivilo: signing and connectivity questions', url: 'https://kivilo.app/#questions' },
          { label: 'View a Kivilo property condition report PDF', url: 'https://kivilo.app/reports/property-condition-report.pdf' },
        ],
      },
      {
        id: 'prepare-for-check-out',
        title: '6. Leave a baseline the next visit can use',
        paragraphs: [
          'Retain the agreed record and keep subsequent repairs and replacements traceable. A new washing machine should be identifiable at check-out without someone searching an old message thread. Record the replacement and have the relevant update acknowledged.',
          'At check-out, repeat the room order, key count and meter checks. Compare each observation with the agreed check-in and updates. An unchanged scuff, a missing remote and a newly cracked shelf are different findings. Describe the change and supporting evidence before explaining any proposed cost or assessment.',
        ],
        sources: [{ label: 'Kivilo: check-in evidence at check-out', url: 'https://kivilo.app/#check-out' }],
      },
    ],
    questions: [
      {
        question: 'Is a video enough for a rental handover?',
        answer: 'Use video for context alongside a written inventory and clear still photos. Take separate close-ups for readable meter digits, serial plates and specific defects, and connect them to the relevant item.',
      },
      {
        question: 'What should I record when something cannot be tested?',
        answer: 'Name the item, what you inspected, what remains untested and why. For example: “Washer exterior inspected; cycle not tested because water supply was off.” Arrange any follow-up separately.',
      },
    ],
    related: [
      { label: 'How to choose a rental inspection app in Singapore', href: '/guides/rental-inspection-app-singapore' },
      { label: 'Kivilo vs Report and Run', href: '/compare/kivilo-vs-report-and-run' },
      { label: 'Kivilo vs InventoryBase', href: '/compare/kivilo-vs-inventorybase' },
      { label: 'Kivilo vs Inventory Hive', href: '/compare/kivilo-vs-inventory-hive' },
    ],
  },
  {
    slug: 'rental-inspection-app-singapore',
    title: 'How to choose a rental inspection app in Singapore',
    description: 'A practical evaluation script for Singapore agents comparing rental inspection apps: test inventory, evidence, signing, check-out, repairs and poor-signal capture.',
    published: '2026-10-25',
    updated: '2026-10-25',
    summary: 'Choose a rental inspection app by completing a small tenancy workflow on the devices your agency actually uses. Test whether you can identify an item, attach readable evidence, obtain both parties’ signatures and explain the same item’s condition at check-out.',
    heroFigure: {
      src: '/guides/handover-check-in-out.jpg',
      alt: 'Kivilo check-in and check-out room screens side by side.',
      caption: 'Check-in inventory and check-out comparison screens with frozen baseline reference.',
    },
    cardThumb: {
      src: '/guides/handover-check-in-out-thumb.jpg',
      alt: 'Kivilo check-in and check-out room walkthrough and baseline reference screen.',
      caption: 'Check-in room walkthrough and baseline reference inside Kivilo.',
      width: 600,
      height: 800,
    },
    introduction: [
      'For a Singapore rental agent, the useful test is what happens after the photographs are taken. Can the landlord understand the inventory? Can the tenant review it? Can a colleague reconstruct a replacement or repair next year?',
      'Use the same fictional property and observations in every trial. This makes differences visible without uploading customer records. Record any step that requires another subscription, a desktop computer, manual file sorting or help from the vendor.',
    ],
    sections: [
      {
        id: 'demo-script',
        title: 'Start with this practical demo script',
        paragraphs: [
          'Create a two-room property with a living-room sideboard and a kitchen washing machine. Describe a scuff on the sideboard’s lower-right door. Add one wide photo and one close-up. Record a fictional appliance serial number, two entrance keys and an electricity reading.',
        ],
        bullets: [
          'Correct one description and move a photo to the right item.',
          'Preview the report on a phone and as a PDF; check that the scuff is understandable in both.',
          'Review and sign as landlord and tenant using test accounts you control.',
          'Record a replacement, then start check-out and compare the original scuff with a newly missing key.',
        ],
      },
      {
        id: 'inventory-and-evidence',
        title: 'Look for editable inventory and readable evidence',
        paragraphs: [
          'A room template should save setup time while leaving you responsible for the wording. Try deleting an irrelevant row, adding an unusual fixture and recording “not tested”. Check that a condition description can be specific without becoming an unreadable paragraph.',
          'Open the serial-plate photo at full size. Check whether marks obscure the original and whether the export makes clear which photo supports which line. Kivilo uses human-written inventory with editable starting rows, photo and video capture, and item-linked evidence; it does not generate the inventory with AI.',
        ],
        sources: [{ label: 'Kivilo: room inventory and marked evidence', url: 'https://kivilo.app/#how-it-works' }],
      },
      {
        id: 'parties-and-signatures',
        title: 'Test the landlord and tenant experience',
        paragraphs: [
          'Give each test party the report and complete the actual review path. Check how an absent landlord signs, how someone present uses the agent’s device, and how each receives the finished document. Count account switches and steps that need explanation.',
          'In Kivilo, parties can sign on the agent’s device or sign in to their own accounts with an emailed code. Report content freezes at Send. Both signatures trigger PDF delivery, with a signed-in download link for larger files. Inspect the public PDF for the document layout before running your own trial.',
        ],
        sources: [
          { label: 'Kivilo: how parties sign', url: 'https://kivilo.app/#questions' },
          { label: 'View a Kivilo property condition report PDF', url: 'https://kivilo.app/reports/property-condition-report.pdf' },
        ],
      },
      {
        id: 'check-out-and-repairs',
        title: 'Continue past the first handover',
        paragraphs: [
          'Use the signed baseline to inspect the sideboard again. Can you see its previous wording and relevant photo while writing the current condition? Record the unchanged scuff separately from the missing key. Then check how a colleague would find the washing-machine replacement and its supporting record.',
          'Kivilo keeps repairs and replacements with the property and starts check-out from the signed check-in and agreed updates. The agent records changes and their damage or fair-wear assessment. A published deposit statement records proposed deductions and the parties’ responses; Kivilo does not hold or move the deposit.',
        ],
        figure: {
          src: '/guides/repairs-deposits.jpg',
          alt: 'Kivilo maintenance hub and tenancy repair log showing open requests, minor repair caps, and linked appliances.',
          caption: 'Ongoing repairs, repair caps, and appliance replacements stay linked to the tenancy.',
        },
        sources: [{ label: 'Kivilo: tenancy history and check-out', url: 'https://kivilo.app/#whole-tenancy' }],
      },
      {
        id: 'poor-signal',
        title: 'Test poor reception on the intended device',
        paragraphs: [
          'Prepare a room online, temporarily disable the connection and capture test media. Reconnect and inspect the upload status, the room and the exported result. Try leaving and reopening the app with test data. Ask which actions need a connection instead of treating “offline” as a promise about the whole workflow.',
          'Kivilo saves captured photos to the device first and retries uploads when connected. Keep the app and its saved data until uploads finish. Sending and signing require a connection. Kivilo runs in a browser, on Android through Google Play and on iPhone through the App Store.',
        ],
        figure: {
          src: '/guides/offline-uploads.jpg',
          alt: 'Kivilo capture screen showing offline banner and queued photo saved safely on the device.',
          caption: 'Captures queued offline stay on the phone and retry automatically once connection returns.',
        },
        sources: [
          { label: 'Kivilo: poor-signal capture', url: 'https://kivilo.app/#questions' },
          { label: 'Kivilo: browser and app availability', url: 'https://kivilo.app/#get-started' },
        ],
      },
      {
        id: 'access-and-export',
        title: 'Check sharing, agency access and a usable exit',
        paragraphs: [
          'Invite a colleague to the test tenancy, then remove their access and retest. Distinguish team management from permission to open a particular property. Inspect a shared link without a session, revoke it, and confirm it no longer opens.',
          'Download the finished report and assess whether it remains useful outside the app. Kivilo’s verification page checks whether a PDF matches a file Kivilo issued, using its fingerprint without uploading the file. This checks the issued document; it does not independently inspect the property or decide whether a description is correct.',
          `Finally, compare published pricing against your expected property count, storage, exports, and collaborator access. Kivilo publishes SGD pricing upfront (Free for up to ${FREE_ACTIVE_PROPERTIES} active properties and ${FREE_MONTHLY_STAGINGS} free staging credits; Pro at S$${PRO_PRICE_SGD_PER_SEAT}/month per seat or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/month billed yearly for unlimited properties and ${PRO_MONTHLY_STAGINGS} monthly staging credits; pay-as-you-go credit packs from S$${STAGING_CREDIT_PACKS.CREDITS_10.priceSgd}; Teams billed on web). Choose after the complete trial, with any missing capability recorded against your agency’s actual work.`,
        ],
        figure: {
          src: '/guides/teams-sharing-bin.jpg',
          alt: 'Kivilo team workspace drawer alongside append-only property change log and 30-day restore bin.',
          caption: 'Team workspace permissions, change history, and 30-day draft recovery keep shared work traceable.',
        },
        sources: [{ label: 'Kivilo: verify an issued report PDF', url: 'https://my.kivilo.app/verify' }],
      },
    ],
    questions: [
      {
        question: 'Which rental inspection app is best for a Singapore agency?',
        answer: 'The right fit depends on your handover process, devices and team. Run the same inventory, evidence, signing and check-out exercise in each shortlisted app, then compare the actual result and current cost.',
      },
      {
        question: 'Does an offline capture feature mean everything works offline?',
        answer: 'No. Verify capture, editing, synchronisation, report sending and signing separately. Kivilo retains captured media for upload retries, while sending a report and collecting signatures need a connection.',
      },
    ],
    related: [
      { label: 'Rental handover checklist for Singapore agents', href: '/guides/rental-handover-checklist-singapore' },
      { label: 'Kivilo vs Report and Run', href: '/compare/kivilo-vs-report-and-run' },
      { label: 'Kivilo vs InventoryBase', href: '/compare/kivilo-vs-inventorybase' },
      { label: 'Kivilo vs Inventory Hive', href: '/compare/kivilo-vs-inventory-hive' },
    ],
  },
  {
    slug: 'malaysia-rental-handover-checklist-guide',
    category: 'inspection',
    title: 'Malaysia rental handover checklist: 2 + 1 + 0.5 deposits, meters and LHDN stamping',
    description:
      'How Klang Valley RENs and landlords structure a defensible check-in report in MYR: utility deposits, TNB and Air Selangor meters, access cards, fair wear vs damage, and 30-day LHDN stamping.',
    published: '2026-12-15',
    updated: '2026-12-15',
    summary:
      'A clean Malaysia tenancy handover records room condition photos before releasing keys against the 2 + 1 + 0.5 deposit, captures final TNB, Air Selangor, and Indah Water meter readings, logs every access card and car park bay number, clarifies tenant maintenance vs landlord structural repairs, and stamps the Tenancy Agreement via LHDN STAMPS within 30 days under updated Finance Act 2024 Item 49(a) rates.',
    introduction: [
      'In Kuala Lumpur and Selangor, most residential deposit disputes begin at key collection when neither side photographed hairline cabinet chips, existing wall hooks, or the opening TNB and Air Selangor meter figures. Because Klang Valley landlords typically hold two months security deposit plus a half-month utility deposit under a 2 + 1 + 0.5 move-in structure, clear day-one proof protects both the landlord and the tenant when the tenancy ends.',
      'This guide walks through what Malaysia RENs, landlords, and tenants should document on handover day and how to calculate 2025/2026 LHDN stamp duty accurately.',
    ],
    sections: [
      {
        id: 'deposits-and-stamping',
        title: '1. Verify 2 + 1 + 0.5 deposits and LHDN Item 49(a) stamp duty before key handover',
        paragraphs: [
          'Confirm cleared payment or scheduled escrow receipts for the 1st month advance rent, 2 months security deposit, and 0.5 month utility deposit before releasing keys. Never rely on verbal deposit receipts or screenshots without dates.',
          'Under Finance Act 2024 amendments effective 1 January 2025, Malaysia removed the historic exemption on the first RM 2,400 of annual rent. Stamp duty under Stamp Act 1949 Item 49(a) applies across all annual rent at RM 1 (up to 1 year), RM 3 (over 1 to 3 years), RM 5 (over 3 to 5 years), or RM 7 (over 5 years) per RM 250 or part thereof, subject to an RM 10 minimum duty plus RM 10 per duplicate stamped copy. Stamp within 30 days of execution on LHDN STAMPS to avoid RM 50 or RM 100+ late penalties.',
        ],
        sources: [
          {
            label: 'Malaysia Tenancy Stamp Duty & Deposit Calculator',
            url: 'https://kivilo.app/tools/malaysia-stamp-duty-calculator',
          },
        ],
      },
      {
        id: 'utilities-and-cards',
        title: '2. Photograph TNB, Air Selangor, Indah Water, keys and car park allocations',
        paragraphs: [
          'Klang Valley high-rise condos and gated landed homes often impose steep replacement fees for RFID transponders, resident access cards, and lift fobs. Photograph every key set, remote gate clicker, intercom handset, and access card laid beside its label so counts cannot be disputed at check-out.',
        ],
        bullets: [
          'Electrical and water meters: photograph TNB smart meter / kWh readout, Air Selangor sub-meter serial number and dial reading, and confirm Indah Water (IWK) billing account status on handover date.',
          'Car park bays: record exact bay numbers (e.g. Level B2, Lot 114 and Lot 115), tandem constraints, and season-pass windshield stickers.',
          'Mailboxes, wet/dry kitchen hoods, water heaters, ceiling fans, and inverter aircon condensers: test cooling, drainage, and exhaust fan switches on site.',
        ],
      },
      {
        id: 'fair-wear-and-addenda',
        title: '3. Separate normal fair wear from tenant damage at check-out',
        paragraphs: [
          'Distinguish ordinary ageing (subtle sun-fade near floor-to-ceiling condo windows, minor door-hinge squeaks, paint scuffing from normal furniture clearance) from chargeable damage (oil-stained quartz tops, broken wardrobe runners, missing aircon servicing records, unapproved drilling).',
          `Record condition room by room in Kivilo with MYR deposits, REN registration numbers, and timestamps signed by landlord and tenant. Kivilo includes Free for up to ${FREE_ACTIVE_PROPERTIES} active properties and ${FREE_MONTHLY_STAGINGS} trial virtual stagings, with Pro at S$49 / RM ${PRO_PRICE_MYR_PER_SEAT.toFixed(2)} per month (${PRO_MONTHLY_STAGINGS} monthly AI staging credits, unlimited properties, and verified KL MRT/LRT and portal copy tools).`,
        ],
      },
    ],
    questions: [
      {
        question: 'Does the first RM 2,400 of annual rent still reduce Malaysia tenancy stamp duty?',
        answer:
          'No. Effective 1 January 2025 under Finance Act 2024, the exemption for the first RM 2,400 of annual rent was abolished. Stamp duty under Item 49(a) is computed on full annual rent at RM 1 (up to 1 year), RM 3 (over 1 to 3 years), RM 5 (over 3 to 5 years), or RM 7 (over 5 years) per RM 250 or part thereof, with a minimum principal duty of RM 10.',
      },
      {
        question: 'When must a Malaysian tenancy agreement be stamped with LHDN?',
        answer:
          'Within 30 days of execution via the LHDN STAMPS portal. Late stamping triggers a statutory penalty of RM 50 or 10% of deficient duty (whichever is higher) within 3 months late, or RM 100 or 20% after 3 months.',
      },
      {
        question: 'What does 2 + 1 + 0.5 deposit mean in Malaysian rentals?',
        answer:
          '2 months refundable security deposit, 1 month advance rent for the first rental month, and 0.5 month refundable utility deposit held against unpaid electricity (TNB), water (Air Selangor / state water board), or sewerage (Indah Water) charges.',
      },
    ],
    related: [
      { label: 'Malaysia Tenancy Stamp Duty Calculator', href: '/tools/malaysia-stamp-duty-calculator' },
      { label: 'Kivilo virtual staging showcase', href: '/virtual-staging' },
      { label: 'All free property agent tools', href: '/tools' },
    ],
  },
]
