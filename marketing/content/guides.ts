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
  {
    slug: 'cea-forms-3-4-7-8-digital-signing-singapore',
    category: 'cea',
    title: 'CEA Forms 3, 4, 7 and 8: digital signing guide for Singapore rental agents',
    description: 'When to use Singapore CEA Prescribed Estate Agency Agreements Forms 3, 4, 7 and 8 for residential leases, 3-month exclusivity caps, pink continuation sheets, full NRIC rules, and digital signing.',
    published: '2026-12-23',
    updated: '2026-12-23',
    summary: 'Singapore residential rental agents use CEA Prescribed Estate Agency Agreements Form 3 (Non-Exclusive Landlord), Form 4 (Non-Exclusive Tenant), Form 7 (Exclusive Landlord), and Form 8 (Exclusive Tenant). Exclusive agreements cap validity at 3 calendar months, extra clauses go on the continuation sheet without altering prescribed text, clients must receive a signed copy immediately, and full NRIC collection is permitted for statutory CEA records.',
    summarySources: [
      { label: 'Council for Estate Agencies (CEA) Singapore', url: 'https://www.cea.gov.sg/' },
      { label: 'Personal Data Protection Commission (PDPC) Singapore', url: 'https://www.pdpc.gov.sg/' },
    ],
    introduction: [
      'Every residential lease handled by a CEA-registered salesperson in Singapore starts with a clear, binding appointment. Yet in fast-moving renewals and urgent tenant viewings, paperwork gaps often happen when agents copy old PDF templates, miss the 3-month cap on exclusive agreements, or forget to hand the client a signed copy on the spot.',
      'This practical guide summarizes how CEA Prescribed Forms 3, 4, 7, and 8 work in day-to-day rental and renewal transactions, and how digital workflows prevent costly clerical mistakes. It is operational guidance, not legal advice; confirm agency-specific templates with your Key Executive Officer (KEO) and CEA.',
    ],
    sections: [
      {
        id: 'choosing-form-3-4-7-8',
        title: '1. Match the right CEA Prescribed Form to your client and appointment',
        paragraphs: [
          'Prescribed Estate Agency Agreements under the Estate Agents (Estate Agency Work) Regulations are mandatory templates for residential property transactions in Singapore. Pick the exact form before marketing the flat or negotiating lease terms:',
        ],
        bullets: [
          'CEA Form 3: Non-Exclusive Estate Agency Agreement for the Lease of Residential Property by a Landlord.',
          'CEA Form 4: Non-Exclusive Estate Agency Agreement for the Lease of Residential Property by a Tenant.',
          'CEA Form 7: Exclusive Estate Agency Agreement for the Lease of Residential Property by a Landlord.',
          'CEA Form 8: Exclusive Estate Agency Agreement for the Lease of Residential Property by a Tenant.',
        ],
        sources: [{ label: 'CEA Singapore', url: 'https://www.cea.gov.sg/' }],
      },
      {
        id: 'statutory-guardrails',
        title: '2. Four statutory rules agents must not break',
        paragraphs: [
          'Even seasoned agents occasionally get tripped up during lease renewals or custom landlord requests. Keep these four rules front and centre on every digital or paper execution:',
        ],
        bullets: [
          'Maximum 3-calendar-month exclusive validity: Forms 7 and 8 cannot run longer than 3 calendar months per signing. If an exclusive runs out, sign a fresh agreement rather than backdating or auto-renewing.',
          'Never amend or delete prescribed clauses: Additional agreed terms that do not conflict with statutory wording belong on the prescribed continuation / pink overflow sheet, initialled by the parties.',
          'Immediate signed copy to the client: CEA rules require giving the client a copy of the signed agreement immediately upon execution, not weeks later at key collection.',
          'Conflict of interest and commission clarity: State clearly whether GST applies, whether you represent only one side (never collect commission from both landlord and tenant in the same lease), and disclose any personal or family interest in writing.',
        ],
      },
      {
        id: 'nric-and-pdpa',
        title: '3. Collecting full NRIC or FIN numbers under PDPC and CEA rules',
        paragraphs: [
          'Singapore’s Personal Data Protection Commission (PDPC) restricts casual NRIC collection, but explicitly allows full NRIC, FIN, or passport numbers where required by law or to accurately establish and verify identity to a high degree of fidelity for property transactions and CEA statutory records.',
          'Best practice is to encrypt full NRIC/FIN values at rest, mask them inside day-to-day mobile screens, email previews, and activity logs (for example, showing only the last 4 characters), and decrypt the full statutory identifier strictly onto the official signed CEA agreement PDF and estate agent archive.',
        ],
        sources: [{ label: 'PDPC Singapore', url: 'https://www.pdpc.gov.sg/' }],
      },
      {
        id: 'renewals-and-digital-flow',
        title: '4. Speeding up renewals and digital signing with Kivilo',
        paragraphs: [
          'For lease renewals, agents often receive the draft or signed Tenancy Agreement inside OneDrive, WhatsApp, or email. On iOS and Android, Kivilo supports Share to Kivilo so you can share a PDF directly into the app, scan key tenancy dates, rent, and party particulars into a new renewal record, and pre-fill CEA Forms 3, 4, 7, or 8 automatically.',
          'Landlords and tenants can review and sign digitally with emailed 6-digit verification codes or in person on your phone, immediately receiving their signed copy while your PDF stays archived beside the tenancy’s CDD, Annex A, and check-in condition report.',
        ],
      },
    ],
    questions: [
      {
        question: 'Can a Singapore exclusive rental agreement (CEA Form 7 or Form 8) last 6 months?',
        answer: 'No. Under CEA rules, exclusive residential estate agency agreements (Forms 5, 6, 7, and 8) have a maximum validity period of 3 calendar months. If both parties wish to extend after expiry, a new agreement must be signed.',
      },
      {
        question: 'Are digital signatures accepted on CEA Prescribed Estate Agency Agreements?',
        answer: 'Yes, electronic execution is valid under Singapore’s Electronic Transactions Act provided the prescribed text is preserved intact, party identity and consent are properly recorded, and the client receives a copy of the signed agreement immediately.',
      },
      {
        question: 'Do I still need CEA Form 3 or Form 4 for a residential lease renewal?',
        answer: 'Yes. Whenever you act for a landlord or tenant to negotiate and close a renewal for commission, document the appointment clearly with the appropriate CEA Prescribed Estate Agency Agreement and update your CDD records as required by your estate agent.',
      },
    ],
    related: [
      { label: 'Singapore CEA Forms & PMLPFTF CDD Readiness Checker', href: '/tools/cea-cdd-pmlpftf-checklist' },
      { label: 'CEA PMLPFTF 2025 CDD & UCPDD guide', href: '/guides/cea-pmlpftf-2025-cdd-ucpdd-guide-singapore' },
      { label: 'CEA Annex A foreign tenant pass verification guide', href: '/guides/cea-annex-a-foreigner-pass-verification-singapore' },
      { label: 'Kivilo vs PropWiz comparison', href: '/compare/kivilo-vs-propwiz' },
    ],
  },
  {
    slug: 'cea-pmlpftf-2025-cdd-ucpdd-guide-singapore',
    category: 'cea',
    title: 'CEA PMLPFTF 2025 guide: CDD, UCPDD forms (A1 to U6) and screening in Singapore',
    description: 'Complete practical guide to Singapore CEA’s 30 June 2025 PMLPFTF Regulations: Client CDD Forms A1/A2/B/C/D, Unrepresented Counterparty U1/U2/U5/U6, Beneficial Owners, SONAR STR, and 5-year retention.',
    published: '2026-12-23',
    updated: '2026-12-23',
    summary: 'Under Singapore’s Estate Agents (Prevention of Money Laundering, Proliferation Financing and Terrorism Financing) Regulations 2021 (updated 30 June 2025), agents must complete Customer Due Diligence (Forms A1, A2, B, C, D) for clients and Unrepresented Counterparty Due Diligence (Forms U1, U2, U5, U6) for unrepresented counterparties before transaction agreements are signed, screen against UN, TSOFA, FATF and PEP lists, file STRs via SPF STRO SONAR where required, and retain records for 5 years under Regulation 14.',
    summarySources: [
      { label: 'CEA Singapore', url: 'https://www.cea.gov.sg/' },
      { label: 'FATF High-Risk & Monitored Jurisdictions', url: 'https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html' },
      { label: 'SPF STRO SONAR', url: 'https://www.police.gov.sg/sonar' },
    ],
    introduction: [
      'From 30 June 2025, Singapore tightened anti-money laundering, proliferation financing, and counter-terrorism financing duties for estate agents and salespersons under the amended PMLPFTF framework. The changes expanded proliferation financing coverage, introduced stricter per-breach penalties, and formalized Unrepresented Counterparty Due Diligence (UCPDD) alongside client CDD.',
      'This guide maps every CEA form code (A1 to D and U1 to U6), screening question, Beneficial Owner rule, and retention deadline into one clear workflow. It is practical workflow documentation, not legal advice; follow your estate agent’s written AML/PMLPFTF compliance manual and KEO directives.',
    ],
    sections: [
      {
        id: 'client-vs-ucp-forms',
        title: '1. Client CDD (Forms A1 to D) vs Unrepresented Counterparty UCPDD (Forms U1 to U6)',
        paragraphs: [
          'Always verify first whether the other side in a lease or sale has their own CEA-registered salesperson. If they do not, your obligations extend beyond your own client to Unrepresented Counterparty Due Diligence (UCPDD):',
        ],
        bullets: [
          'Client Individual: Form A1 (Customer Particulars Form for Individual) + Form B (CDD Screening & Risk Assessment Checklist).',
          'Client Entity / Legal Arrangement: Form A2 (Customer Particulars Form for Entity, including Beneficial Owners holding 25% or more ownership/control or senior managing official) + Form B.',
          'Enhanced Client Due Diligence: Form C (source of wealth, source of funds, and senior management / KEO approval when triggered). Form D covers reliance on third-party CDD where applicable under agency policy.',
          'Unrepresented Counterparty Individual: Form U1 (UCP Particulars Form for Individual) + Form U5 (UCPDD Screening & Risk Assessment Checklist).',
          'Unrepresented Counterparty Entity: Form U2 (UCP Particulars Form for Entity & Beneficial Owners) + Form U5.',
          'Enhanced UCP Due Diligence: Form U6 (when the UCP or Beneficial Owner triggers Foreign PEP, FATF high-risk jurisdiction, or Annex A red flags).',
        ],
      },
      {
        id: 'six-screening-questions',
        title: '2. The six mandatory screening questions before signing',
        paragraphs: [
          'Screening must be completed before your client enters into an agreement for the acquisition, disposal, or lease of a property (and before any transaction with an unrepresented counterparty). Both Form B (Client) and Form U5 (UCP) evaluate six statutory checks:',
        ],
        bullets: [
          'Q1: Is the party or Beneficial Owner a foreign Politically Exposed Person (PEP), or a family member or close associate of a foreign PEP? (Positive triggers Enhanced DD: Form C or Form U6.)',
          'Q2: Is the transaction high risk under CEA Annex A red flag indicators? (Positive triggers Form C or Form U6.)',
          'Q3: Is the party or Beneficial Owner from a FATF High-Risk or Other Monitored Jurisdiction? (Positive triggers Form C or Form U6.)',
          'Q4: Is the party or Beneficial Owner designated under Singapore’s Terrorism (Suppression of Financing) Act 2002 (TSOFA)?',
          'Q5: Is the party or Beneficial Owner designated under United Nations Security Council sanctions lists or UN Act 2001 regulations?',
          'Q6: If Q4 or Q5 is positive, has the party obtained a valid exemption order? Without an exemption order, you must NOT proceed, must terminate any transaction already entered into, and must file a Suspicious Transaction Report (STR) via SPF STRO SONAR.',
        ],
        sources: [
          { label: 'FATF High-Risk & Monitored Jurisdictions', url: 'https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html' },
          { label: 'Terrorism (Suppression of Financing) Act 2002', url: 'https://sso.agc.gov.sg/Act/TSFA2002' },
          { label: 'UN Security Council Consolidated List', url: 'https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list' },
          { label: 'SPF STRO SONAR', url: 'https://www.police.gov.sg/sonar' },
        ],
      },
      {
        id: 'beneficial-owners-and-retention',
        title: '3. Beneficial Owners, Acting-on-Behalf checks and 5-year Regulation 14 retention',
        paragraphs: [
          'When a corporate tenant, family office, or company landlord signs a deal, verifying only the director sitting across the table is not enough. You must inspect the ACRA BizFile or registry extract, record the UEN and authorised representative’s particulars and written authority, identify every natural person owning or controlling 25% or more (or the senior managing official if no individual meets the threshold), and screen each of them.',
          'Under Regulation 14 of the PMLPFTF Regulations, estate agents must retain all completed particulars forms, signed client/UCP acknowledgements, screening logs, risk assessments, and enhanced due diligence records for at least 5 years.',
        ],
      },
      {
        id: 'running-cdd-in-kivilo',
        title: '4. Running CEA CDD & UCPDD directly inside Kivilo',
        paragraphs: [
          `Kivilo includes ${FREE_ACTIVE_PROPERTIES} active properties and 2 free CEA client checks on Free (unlimited checks on Pro at S$${PRO_PRICE_SGD_PER_SEAT}/mo or S$${PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD}/mo yearly). Agents capture Form A1/A2 or U1/U2 particulars, send clients or UCPs a direct acknowledgement link, run automated PEP and sanctions screening against global watchlists, encrypt all sensitive NRIC/FIN/passport and UEN fields at rest, and export official CEA-formatted submission PDFs with full statutory IDs ready for agency archiving.`,
        ],
      },
    ],
    questions: [
      {
        question: 'When must Singapore agents complete CDD and UCPDD checks?',
        answer: 'CDD and UCPDD identification, verification, and screening must be completed before the client enters into a binding agreement for the acquisition, disposal, or lease of a property (such as signing an Option to Purchase or Tenancy Agreement).',
      },
      {
        question: 'What is the difference between Form B and Form U5?',
        answer: 'Form B is the CDD Screening and Risk Assessment Checklist for your own client (paired with Form A1 or Form A2). Form U5 is the equivalent UCPDD Screening and Risk Assessment Checklist for an unrepresented counterparty (paired with Form U1 or Form U2).',
      },
      {
        question: 'How long must CEA PMLPFTF screening records be kept?',
        answer: 'At least 5 years under Regulation 14 of the Estate Agents (PMLPFTF) Regulations 2021. Keep both the signed particulars forms and dated screening proof with your estate agent.',
      },
    ],
    related: [
      { label: 'Singapore CEA Forms & PMLPFTF CDD Readiness Checker', href: '/tools/cea-cdd-pmlpftf-checklist' },
      { label: 'CEA Forms 3, 4, 7 and 8 digital signing guide', href: '/guides/cea-forms-3-4-7-8-digital-signing-singapore' },
      { label: 'CEA Annex A foreign tenant pass verification guide', href: '/guides/cea-annex-a-foreigner-pass-verification-singapore' },
      { label: 'Kivilo product facts', href: '/product' },
    ],
  },
  {
    slug: 'cea-annex-a-foreigner-pass-verification-singapore',
    category: 'cea',
    title: 'CEA Annex A checklist: verifying foreign tenant passes and occupiers in Singapore',
    description: 'How Singapore landlords and agents complete CEA Annex A foreign tenant checks under the Immigration Act 1959 and Women’s Charter 1961 using ICA iEnquiry, FileSG Verify, and MOM SGWorkPass.',
    published: '2026-12-23',
    updated: '2026-12-23',
    summary: 'When leasing residential property in Singapore to foreign tenants or occupiers, landlords and agents use CEA Annex A to satisfy statutory due diligence under the Immigration Act 1959 and Women’s Charter 1961. Inspect every occupier’s original passport and pass, verify validity on ICA iEnquiry, FileSG Verify (for Digital Long-Term Passes issued from 27 Feb 2023), and MOM SGWorkPass, and protect copies under PDPA Section 24.',
    summarySources: [
      { label: 'ICA iEnquiry', url: 'https://eservices.ica.gov.sg/ipienquiry/' },
      { label: 'FileSG Verify', url: 'https://www.file.gov.sg/verify' },
      { label: 'MOM SGWorkPass', url: 'https://www.mom.gov.sg/eservices/sgworkpass' },
    ],
    introduction: [
      'Renting a condo or HDB flat to a foreign national carries strict legal responsibility in Singapore. Under Section 57 of the Immigration Act 1959, a landlord who fails to exercise statutory due diligence before letting premises to an immigration offender faces criminal penalties, including imprisonment and fines. Under the Women’s Charter 1961, landlords also carry obligations against permitting premises to be used for vice.',
      'CEA’s Annex A (Checklist for Rental of Residential Property to Foreigners) lays out the three-step verification routine agents and landlords should document before keys are handed over. This guide explains the exact checks and official government portals to use.',
    ],
    sections: [
      {
        id: 'three-statutory-checks',
        title: '1. The three statutory checks required for every foreign occupier',
        paragraphs: [
          'Do not check only the lead tenant who signs the Tenancy Agreement. Every non-Singapore Citizen and non-PR occupier who will live in the unit must be verified before move-in (and again if new occupiers join or passes renew mid-tenancy):',
        ],
        bullets: [
          'Check 1 (Original passport): Inspect the original passport in person, confirm the photograph matches the occupier, and verify the passport has not expired.',
          'Check 2 (Original immigration or work pass): Inspect the original physical pass card (Employment Pass, S Pass, Work Permit, Dependant’s Pass, Student’s Pass, Long-Term Visit Pass) OR retrieve the official Digital Long-Term Pass via FileSG.',
          'Check 3 (Cross-check against official Singapore government portals): Never rely solely on a PDF or WhatsApp screenshot sent by the tenant. Independently cross-check pass validity online against ICA or MOM databases and save dated proof of the check.',
        ],
      },
      {
        id: 'official-verification-portals',
        title: '2. Official portals for pass verification (including Digital LTPs)',
        paragraphs: [
          'Since 27 February 2023, ICA stopped issuing physical cards for new Long-Term Visit Passes (LTVPs) and Student’s Passes (STPs), replacing them with Digital Long-Term Passes stored in FileSG. Use the exact government portal matching each pass type:',
        ],
        bullets: [
          'ICA iEnquiry (eservices.ica.gov.sg/ipienquiry/): Verify ICA-issued immigration passes (Long-Term Visit Pass, Student’s Pass, Immigration Exemption Order, Special Pass) using FIN/passport and date of issue.',
          'FileSG Verify (file.gov.sg/verify): Verify Digital Long-Term Passes (LTPs) by scanning the QR code or uploading the tenant’s official OA (.oa) digital pass file directly on FileSG.',
          'MOM SGWorkPass (mom.gov.sg/eservices/sgworkpass): Scan the QR code on MOM-issued work pass cards (Employment Pass, S Pass, Work Permit, Dependant’s Pass, Personalised Employment Pass) to verify live status, employer name, and expiry date.',
        ],
        sources: [
          { label: 'ICA iEnquiry', url: 'https://eservices.ica.gov.sg/ipienquiry/' },
          { label: 'FileSG Verify', url: 'https://www.file.gov.sg/verify' },
          { label: 'MOM SGWorkPass', url: 'https://www.mom.gov.sg/eservices/sgworkpass' },
        ],
      },
      {
        id: 'validity-window-and-hdb',
        title: '3. Pass validity rules, HDB Non-Citizen Quota and PDPA protection',
        paragraphs: [
          'For HDB flat rentals, foreign tenants must also meet HDB’s Non-Citizen (NC) Quota and minimum pass validity rules (generally at least 6 months remaining at the date of application), with formal HDB approval obtained before move-in. For private residential tenancies, confirm pass validity aligns with lease commencement and note any In-Principle Approval (IPA) letter follow-up deadline so the final issued pass is verified once collected.',
          'Because Annex A involves sensitive passport and FIN records, Section 24 of Singapore’s Personal Data Protection Act (PDPA) requires reasonable security arrangements to prevent unauthorized access or leaks. Avoid leaving unencrypted passport photos sitting permanently in shared WhatsApp chats; store signed Annex A checklists and pass verification evidence inside an access-controlled workspace like Kivilo.',
        ],
        sources: [{ label: 'PDPC Singapore', url: 'https://www.pdpc.gov.sg/' }],
      },
    ],
    questions: [
      {
        question: 'Do I need to complete CEA Annex A if the tenant is a foreign Employment Pass holder living with a foreign spouse on a Dependant’s Pass?',
        answer: 'Yes, and you must verify BOTH the Employment Pass holder and the spouse on the Dependant’s Pass (plus any other foreign adult or child occupiers living in the unit), not only the named tenant on the Tenancy Agreement.',
      },
      {
        question: 'How do I verify a tenant who has a Digital Long-Term Pass instead of a physical green card?',
        answer: 'From 27 February 2023, ICA issues Digital Long-Term Passes through FileSG. Ask the tenant to show their official pass in the FileSG app or share the official digital pass file, then verify it live on file.gov.sg/verify and cross-check on ICA iEnquiry rather than trusting a static screenshot.',
      },
      {
        question: 'What if a tenant only has an MOM In-Principle Approval (IPA) letter at tenancy signing?',
        answer: 'Check the IPA letter and original passport at signing, note the IPA expiry and pass-issuance date on your Annex A record, and complete live SGWorkPass verification as soon as the physical work pass card is issued upon arrival in Singapore.',
      },
    ],
    related: [
      { label: 'Singapore CEA Forms & PMLPFTF CDD Readiness Checker', href: '/tools/cea-cdd-pmlpftf-checklist' },
      { label: 'CEA PMLPFTF 2025 CDD & UCPDD guide', href: '/guides/cea-pmlpftf-2025-cdd-ucpdd-guide-singapore' },
      { label: 'CEA Forms 3, 4, 7 and 8 digital signing guide', href: '/guides/cea-forms-3-4-7-8-digital-signing-singapore' },
      { label: 'Singapore rental handover checklist', href: '/guides/rental-handover-checklist-singapore' },
    ],
  },
]
