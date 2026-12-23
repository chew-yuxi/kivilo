export type ToolSummary = {
  slug: string
  index: string
  name: string
  shortName: string
  href: string
  category: string
  statLabel: string
  description: string
  updated: string
  highlights: readonly string[]
}

export const TOOLS_UPDATED = '2026-12-23'

export const AGENT_TOOLS: readonly ToolSummary[] = [
  {
    slug: 'singapore-handover-checklist',
    index: '01',
    name: 'Singapore Rental Inventory Checklist Builder',
    shortName: 'Handover checklist',
    href: '/tools/singapore-handover-checklist',
    category: 'Check-in & Check-out',
    statLabel: '6 unit types, editable',
    description:
      'Generate a room-by-room Singapore HDB or condo rental inventory checklist by unit size and furnishing level, including keys, access cards, aircon servicing stickers, and SP Group meters. Edit inline, copy, or print to PDF with no sign-up.',
    updated: TOOLS_UPDATED,
    highlights: [
      'HDB 3-Room to 5-Room / Exec and Condo 1-Bed to 3-Bed+ layouts',
      'Fully furnished, partially furnished, and unfurnished presets',
      'Keys, condo transponders, aircon stickers, and SP meter prompts',
      'One-tap copy for WhatsApp or Print / Save PDF',
    ],
  },
  {
    slug: 'fair-wear-vs-damage',
    index: '02',
    name: 'Singapore Fair Wear vs Tenant Damage Checker',
    shortName: 'Fair wear vs damage',
    href: '/tools/fair-wear-vs-damage',
    category: 'Deposit Disputes',
    statLabel: '20 real SG disputes',
    description:
      'Filter 20 common Singapore check-out disputes covering aircon servicing, parquet floors, wall paint, curtain dry cleaning, silicone mould, glass hobs, and S$150/S$200 minor-repair clauses. See typical tenancy norms, decisive check-in proof, and copy a calm WhatsApp reply.',
    updated: TOOLS_UPDATED,
    highlights: [
      'Covers Fair wear, Tenant cost, and Depends on clause rulings',
      'Exact check-in photo and receipt evidence that settles each item',
      'Minor-repair clause cap guidance (S$150 / S$200 per item)',
      'One-tap neutral WhatsApp explanation for landlords and tenants',
    ],
  },
  {
    slug: 'cea-staging-disclosure',
    index: '03',
    name: 'CEA Virtual Staging Disclosure & Listing Copy Helper',
    shortName: 'CEA staging copy',
    href: '/tools/cea-staging-disclosure',
    category: 'Virtual Staging',
    statLabel: '3 portal formats',
    description:
      'Generate CEA-aligned virtual staging disclosure footers and clean listing captions formatted for PropertyGuru, 99.co, and EdgeProp or WhatsApp across virtual furniture, decluttering, and twilight sky edits.',
    updated: TOOLS_UPDATED,
    highlights: [
      'Tailored copy for PropertyGuru, 99.co, and EdgeProp / WhatsApp',
      'Covers virtual furniture, declutter + restyle, and twilight sky edits',
      'Live character counter and one-tap copy for full text or footer',
      'Built-in CEA advertising compliance verification checklist',
    ],
  },
  {
    slug: 'malaysia-stamp-duty-calculator',
    index: '04',
    name: 'Malaysia Tenancy Stamp Duty & 2+1+0.5 Deposit Calculator',
    shortName: 'Malaysia stamp duty',
    href: '/tools/malaysia-stamp-duty-calculator',
    category: 'Malaysia Rentals & LHDN',
    statLabel: '2025/2026 Item 49(a)',
    description:
      'Calculate updated 2025/2026 Malaysia LHDN tenancy stamp duty under Finance Act 2024 Item 49(a) (abolished RM 2,400 annual exemption, RM 10 minimum duty), duplicate copy fees, late penalties, and 2 + 1 + 0.5 move-in cash.',
    updated: TOOLS_UPDATED,
    highlights: [
      'Uses post-1 Jan 2025 Stamp Act 1949 Item 49(a) rates (RM 1, RM 3, RM 5, RM 7 per RM 250)',
      'Accounts for removal of the old RM 2,400 annual rent exemption and RM 10 minimum duty',
      'Calculates 2 + 1 + 0.5 security, advance rent, and utility deposits plus admin fees',
      'One-tap copy or WhatsApp breakdown showing 30-day STAMPS deadline and late penalties',
    ],
  },
  {
    slug: 'cea-cdd-pmlpftf-checklist',
    index: '05',
    name: 'Singapore CEA Forms, PMLPFTF CDD & Annex A Readiness Checker',
    shortName: 'CEA & CDD checker',
    href: '/tools/cea-cdd-pmlpftf-checklist',
    category: 'CEA Compliance & CDD',
    statLabel: 'June 2025 PMLPFTF',
    description:
      'Identify the exact Singapore CEA Prescribed Estate Agency Agreement (Forms 1 to 8), June 2025 PMLPFTF CDD or UCPDD forms (A1 to D, U1 to U6), and Annex A foreign pass verification steps for your deal, then copy the checklist to WhatsApp.',
    updated: TOOLS_UPDATED,
    highlights: [
      'Maps residential leases and sales to exact CEA Prescribed Forms (1 to 8)',
      'Separates Client CDD (Forms A1, A2, B, C, D) from Unrepresented Counterparty UCPDD (U1, U2, U5, U6)',
      'Flags Enhanced Due Diligence triggers, Beneficial Owner rules, and 5-year Regulation 14 retention',
      'Includes CEA Annex A pass checks (ICA iEnquiry, FileSG Verify, MOM SGWorkPass) and 1-tap WhatsApp copy',
    ],
  },
  {
    slug: 'singapore-rental-stamp-duty-calculator',
    index: '06',
    name: 'Singapore IRAS Rental Stamp Duty & Prorated Rent Calculator',
    shortName: 'SG stamp duty',
    href: '/tools/singapore-rental-stamp-duty-calculator',
    category: 'Singapore Rentals & IRAS',
    statLabel: 'IRAS 0.4% exact',
    description:
      'Calculate exact Singapore IRAS tenancy stamp duty (0.4% rounded down to nearest dollar, AAR <= S$1,000 exemption, >4-year cap), prorated partial-month rent, 1-year or 2-year deposit move-in cash, and late penalties.',
    updated: TOOLS_UPDATED,
    highlights: [
      'Exact IRAS 0.4% lease duty rounded down to nearest dollar (with S$1 minimum & AAR <= S$1,000 exemption)',
      'Handles leases exceeding 4 years (0.4% of 4 x AAR) and odd mid-month prorated days',
      'Calculates 1-year (1+1) and 2-year (2+1) Singapore deposit and advance rent move-in cash',
      'Shows 14-day stamping deadline, late penalties, and 1-tap WhatsApp breakdown',
    ],
  },
] as const

export function toolBySlug(slug: string): ToolSummary | undefined {
  return AGENT_TOOLS.find((tool) => tool.slug === slug)
}

export type Verdict = 'Fair wear' | 'Tenant cost' | 'Depends on clause'

export type DisputeArea =
  | 'All areas'
  | 'Aircon'
  | 'Walls & floors'
  | 'Kitchen & appliances'
  | 'Furnishings'
  | 'Bathroom'
  | 'Keys & clauses'

export type DisputeCase = {
  id: string
  title: string
  area: Exclude<DisputeArea, 'All areas'>
  verdict: Verdict
  clauseRef: string
  sgNorm: string
  checkInProof: string
  whatsappCopy: string
}

export const FAIR_WEAR_DISPUTES: readonly DisputeCase[] = [
  {
    id: 'aircon-general-servicing',
    title: 'Missing quarterly aircon general servicing receipts',
    area: 'Aircon',
    verdict: 'Tenant cost',
    clauseRef: 'Standard SG TA aircon servicing clause',
    sgNorm:
      'Most Singapore tenancy agreements require tenants to service aircon units every 3 months with a qualified contractor and hand over servicing receipts at check-out. A chemical wash is only charged if neglected servicing caused heavy coil clogging or dripping.',
    checkInProof:
      'Check-in aircon servicing sticker date, latest landlord servicing invoice, and cold-air test notes for every blower.',
    whatsappCopy:
      'On aircon servicing: under standard Singapore TA practice, tenants maintain quarterly general servicing and provide receipts at check-out. A chemical wash is only applicable if units were not serviced or show heavy buildup beyond normal use. Could we check the latest servicing receipts against the check-in baseline?',
  },
  {
    id: 'aircon-compressor-failure',
    title: 'Aircon compressor, PCB board, or fan motor failure',
    area: 'Aircon',
    verdict: 'Fair wear',
    clauseRef: 'Landlord major mechanical obligation',
    sgNorm:
      'Internal mechanical or electrical component failure (compressor, inverter PCB, condenser fan motor) is normally the landlord’s responsibility, provided the tenant maintained regular servicing and did not misuse the unit.',
    checkInProof:
      'Tenant’s quarterly servicing receipts plus technician diagnosis confirming age-related component wear rather than neglect.',
    whatsappCopy:
      'On the aircon compressor/PCB fault: where regular quarterly servicing has been kept up, internal mechanical or electrical failure is normally treated as fair wear and a landlord repair rather than tenant damage. Let us review the technician report alongside the servicing records.',
  },
  {
    id: 'parquet-light-scuffs',
    title: 'Light parquet floor scuffs and slight fading near windows',
    area: 'Walls & floors',
    verdict: 'Fair wear',
    clauseRef: 'Fair wear and tear exception',
    sgNorm:
      'Surface micro-scratches from normal foot traffic and UV fading near balcony glass are classic fair wear over a 1 to 2 year lease. Landlords generally cannot charge for full parquet re-varnishing for normal living marks.',
    checkInProof:
      'Wide-angle check-in floor photos showing pre-existing sheen and light grain wear under daylight.',
    whatsappCopy:
      'On the parquet flooring: light surface scuffs from normal walking and sun fading near windows are generally treated as fair wear and tear in Singapore tenancies, so full re-varnishing is usually not deducted from the deposit.',
  },
  {
    id: 'parquet-gouges-water',
    title: 'Deep parquet gouges, drag grooves, or water swelling',
    area: 'Walls & floors',
    verdict: 'Tenant cost',
    clauseRef: 'Tenant care of flooring & fixtures',
    sgNorm:
      'Deep furniture drag gouges, stiletto dents, pet claw grooves, or black water-swollen planks caused by leaving windows open in rain or unaddressed wet spills go beyond fair wear and are typically chargeable (prorated to localized repair where feasible).',
    checkInProof:
      'Close-up check-in photos of the exact area beside the balcony door, sofa legs, or dining chairs proving intact planks at move-in.',
    whatsappCopy:
      'On the damaged parquet planks: deep gouges or water-swollen strips go beyond normal fair wear and tear. Comparing against the signed check-in photos, we should obtain a localized repair quote rather than a full-floor overhaul so the cost stays fair and proportionate.',
  },
  {
    id: 'wall-nail-holes',
    title: 'Small picture hook holes and light furniture rub marks',
    area: 'Walls & floors',
    verdict: 'Depends on clause',
    clauseRef: 'No-alteration / wall restoration clause',
    sgNorm:
      'Minor rub marks over a 2-year tenancy are usually fair wear. However, Singapore TAs commonly forbid drilling or nailing walls without written landlord consent, requiring tenants to patch and touch up holes neatly (not necessarily repaint the entire flat).',
    checkInProof:
      'Check-in wall photos (especially TV wall and bedrooms) and any WhatsApp approval for mounting brackets.',
    whatsappCopy:
      'On the wall holes and marks: light everyday scuffs are fair wear, while unapproved drill or nail holes generally need patching and localized touch-up under the TA wall clause. Let us check the check-in photos and any written mounting consent first.',
  },
  {
    id: 'wall-heavy-stains-repaint',
    title: 'Unapproved paint colours, heavy grease, crayon, or smoke staining',
    area: 'Walls & floors',
    verdict: 'Tenant cost',
    clauseRef: 'Reinstatement to original condition',
    sgNorm:
      'Repainting walls a dark colour without permission, heavy cooking grease around open kitchens, pen/crayon drawings, or indoor smoking nicotine stains exceed fair wear and justify reasonable repainting of the affected walls.',
    checkInProof:
      'Dated check-in photos of freshly painted walls and odour/condition notes recorded at handover.',
    whatsappCopy:
      'On wall repainting: heavy staining or unapproved colour changes go beyond fair wear and tear and normally require repainting the affected rooms back to the check-in condition. We can compare the check-in photos and get two straightforward contractor quotes.',
  },
  {
    id: 'curtain-dry-cleaning',
    title: 'Curtain and sheer dry cleaning at check-out',
    area: 'Furnishings',
    verdict: 'Depends on clause',
    clauseRef: 'Express curtain dry-cleaning clause in TA',
    sgNorm:
      'In Singapore, tenants are only required to dry-clean curtains before handing back the unit if the tenancy agreement expressly states a curtain dry-cleaning clause (and the curtains were delivered clean at move-in). Without that clause, ordinary dust is fair wear.',
    checkInProof:
      'Signed TA dry-cleaning clause plus landlord’s pre-move-in dry-cleaning receipt or clean check-in inventory note.',
    whatsappCopy:
      'On curtain dry cleaning: in Singapore practice this depends directly on whether the signed tenancy agreement includes a curtain dry-cleaning clause and whether curtains were handed over freshly cleaned at check-in. Let us verify the TA clause and handover record.',
  },
  {
    id: 'curtain-sun-rot-vs-tears',
    title: 'Sun-faded / brittle backing vs torn or pet-scratched curtains',
    area: 'Furnishings',
    verdict: 'Depends on clause',
    clauseRef: 'Fair wear vs accidental damage',
    sgNorm:
      'Blackout backing cracking or fading from Singapore afternoon sun is age-related fair wear. Physical rips, pet claw snags, food spills, or broken tracks from yanking are tenant damage (prorated by curtain age, not brand-new upgrade pricing).',
    checkInProof:
      'Check-in photos of curtain hems, blackout lining, and smooth draw test.',
    whatsappCopy:
      'On the curtains: sun-faded or flaking blackout lining from tropical sunlight is age-related fair wear, whereas physical tears or pet snags are tenant-caused damage. If replacement is needed for damage, depreciation for existing age should be factored in.',
  },
  {
    id: 'mattress-stains',
    title: 'Mattress liquid, sweat, or urine stains',
    area: 'Furnishings',
    verdict: 'Tenant cost',
    clauseRef: 'Furnished inventory care',
    sgNorm:
      'Normal mild compression over a 2-year lease is fair wear, but noticeable liquid, blood, or urine stains on a mattress handed over clean typically justify professional deep extraction cleaning or depreciated replacement if hygiene cannot be restored.',
    checkInProof:
      'Check-in photos of the bare mattress (both sides) before sheets are fitted, noting whether a mattress protector was provided.',
    whatsappCopy:
      'On the mattress marks: ordinary softening is fair wear, while liquid stains on a mattress documented clean at check-in usually require professional steam cleaning (or prorated replacement if permanently soiled). Let us check the bare-mattress check-in photos first.',
  },
  {
    id: 'bathroom-silicone-mould',
    title: 'Black mould on bathroom silicone sealant and tile grout',
    area: 'Bathroom',
    verdict: 'Depends on clause',
    clauseRef: 'Humidity wear vs handover cleaning',
    sgNorm:
      'Singapore humidity naturally discolours older silicone over time (fair wear if already ageing at check-in). However, heavy neglected soap scum and thick mould from lack of basic cleaning or ventilation can justify reasonable handover cleaning or re-siliconing.',
    checkInProof:
      'Close-up check-in photos of shower screen joints, basin silicone, and grout colour at move-in.',
    whatsappCopy:
      'On bathroom silicone and grout: mild discolouration over time in Singapore humidity is normal wear, while heavy built-up grime or mould compared to clean check-in photos may warrant a standard handover clean or localized re-siliconing.',
  },
  {
    id: 'cracked-glass-hob',
    title: 'Cracked or shattered tempered glass kitchen hob',
    area: 'Kitchen & appliances',
    verdict: 'Tenant cost',
    clauseRef: 'Impact damage vs thermal defect',
    sgNorm:
      'A chipped edge or spiderweb crack from dropping cookware on a tempered glass hob is usually tenant cost. Spontaneous thermal shattering with no impact mark can be investigated as wear or manufacturer defect if the hob is old.',
    checkInProof:
      'Clear overhead check-in photo of the hob glass surface and edges showing zero chips or hairline cracks.',
    whatsappCopy:
      'On the cracked glass hob: impact chips or cracks are generally chargeable to the tenant when check-in photos confirm the glass was intact. If there is no impact point on an older hob, let us check the technician’s assessment before finalizing cost.',
  },
  {
    id: 'fridge-crisper-drawer',
    title: 'Cracked fridge plastic crisper drawer or broken door shelf',
    area: 'Kitchen & appliances',
    verdict: 'Depends on clause',
    clauseRef: 'Minor repair cap & appliance age',
    sgNorm:
      'Plastic shelves on 7 to 10 year old fridges turn brittle with age (often fair wear or shared). Cracking a newer fridge shelf by overloading or dropping heavy bottles typically falls under tenant replacement (ordering the exact spare part, not a new fridge).',
    checkInProof:
      'Check-in photos of the open fridge interior showing intact shelves, trays, and appliance age/model sticker.',
    whatsappCopy:
      'On the cracked fridge tray: if the fridge is relatively new and check-in photos show the tray intact, ordering the exact OEM replacement shelf is the usual fair fix. On older fridges where plastic becomes brittle with age, we can discuss sharing or fair wear.',
  },
  {
    id: 'washer-bearing-motor',
    title: 'Washing machine drum bearing, pump, or motor breakdown',
    area: 'Kitchen & appliances',
    verdict: 'Fair wear',
    clauseRef: 'Landlord major appliance replacement',
    sgNorm:
      'Mechanical failure of a washing machine motor, drum bearing, or control board during normal domestic use is fair wear and a landlord repair, unless a technician finds foreign objects (coins, underwires) jammed inside the pump.',
    checkInProof:
      'Check-in working test plus technician invoice stating the root cause (mechanical age vs foreign object blockage).',
    whatsappCopy:
      'On the washing machine breakdown: age-related motor or drum failure is normally a landlord repair unless the technician confirms a blockage from foreign objects. Also check whether the callout fee falls within the TA minor-repair clause.',
  },
  {
    id: 'cabinet-hinges-runners',
    title: 'Loose kitchen cabinet hinges or worn drawer runners',
    area: 'Kitchen & appliances',
    verdict: 'Fair wear',
    clauseRef: 'Fair wear and minor repair threshold',
    sgNorm:
      'Soft-close hinges loosening or laminate peeling from tropical humidity and steam near sinks/ovens are standard fair wear over a lease, unless a door was physically wrenched off its screws.',
    checkInProof:
      'Check-in notes on cabinet alignment and moisture near the sink/dishwasher.',
    whatsappCopy:
      'On the cabinet hinges and laminate: gradual loosening or humidity peeling near wet areas is typically fair wear and tear unless there is clear physical breakage. Tightening hinges is a quick minor adjustment rather than a major deduction.',
  },
  {
    id: 'minor-repair-clause-cap',
    title: 'Minor repair clause cap (S$150 / S$200 per item)',
    area: 'Keys & clauses',
    verdict: 'Depends on clause',
    clauseRef: 'Standard SG TA minor repair clause',
    sgNorm:
      'Most Singapore TAs include a minor-repair clause where the tenant pays up to S$150 or S$200 per item/incident and the landlord covers the balance above that cap, excluding structural repairs, landlord neglect, or defects reported within the 30-day move-in problem-free period.',
    checkInProof:
      'Signed TA clause wording, itemized contractor invoice (never bundled across unrelated items), and check-in / 30-day move-in defect log.',
    whatsappCopy:
      'On the minor-repair clause: under standard Singapore TA wording, each qualifying item is capped at the agreed limit (typically S$150 or S$200 per item), with the landlord covering any excess above the cap. Separate unrelated defects should be itemized individually, and move-in defects reported within the defect window are excluded.',
  },
  {
    id: 'missing-keys-access-cards',
    title: 'Missing unit keys, mailbox keys, or condo access cards',
    area: 'Keys & clauses',
    verdict: 'Tenant cost',
    clauseRef: 'Exact handover return obligation',
    sgNorm:
      'Tenants must return the exact count of keys, RFID access cards, carpark transponders, and remotes recorded at check-in. Replacement cost follows the MCST official card fee or locksmith duplication receipt.',
    checkInProof:
      'Check-in key count photo laying every key, condo card (showing serial number), and remote flat on a table.',
    whatsappCopy:
      'On the missing keys/access cards: all keys, condo access cards, and remotes recorded on the signed check-in photo must be returned at check-out. Replacement is charged at actual MCST or locksmith receipt cost.',
  },
  {
    id: 'burnt-led-bulbs',
    title: 'Burnt-out LED light bulbs, downlights, and remote batteries',
    area: 'Keys & clauses',
    verdict: 'Depends on clause',
    clauseRef: 'Consumables vs hardwired LED drivers',
    sgNorm:
      'Standard screw-in bulbs and remote batteries are consumables usually replaced by tenants during the lease. Hardwired recessed LED downlights or ceiling ballast/driver failures typically fall under minor-repair cap rules or landlord electrical upkeep.',
    checkInProof:
      'Check-in lighting test confirming all switches worked and noting specialized recessed fittings.',
    whatsappCopy:
      'On the lights: ordinary replaceable bulbs and batteries are tenant consumables, whereas hardwired ceiling LED drivers or faulty fixtures generally fall under electrical repair rules. Let us check which fittings need a bulb swap vs an electrician.',
  },
  {
    id: 'quartz-countertop-chips',
    title: 'Chipped quartz countertop edge or hot-pan scorch marks',
    area: 'Kitchen & appliances',
    verdict: 'Tenant cost',
    clauseRef: 'Surface impact / heat damage',
    sgNorm:
      'Placing scorching pots directly on engineered quartz/solid surfaces or chipping sink edges with heavy pans exceeds fair wear. Resin spot-repair is usually far fairer than replacing an entire countertop slab.',
    checkInProof:
      'Close-up check-in photos of countertop edges around the sink and hob.',
    whatsappCopy:
      'On the countertop mark/chip: heat scorches and edge chips go beyond normal wear when the check-in photos show a clean surface. A specialist stone resin spot-repair is usually the fairest, most proportionate fix.',
  },
  {
    id: 'sink-scratches-vs-rust',
    title: 'Fine stainless steel sink scratches vs heavy limescale / rust',
    area: 'Kitchen & appliances',
    verdict: 'Fair wear',
    clauseRef: 'Normal kitchen use',
    sgNorm:
      'Fine hairline scratches inside a stainless steel kitchen sink happen from everyday washing and are classic fair wear. Surface mineral marks can normally be polished off during standard end-of-lease cleaning.',
    checkInProof:
      'Check-in photo of the kitchen sink bowl and drainer.',
    whatsappCopy:
      'On the kitchen sink: hairline scratches inside a stainless steel bowl are normal everyday wear and tear in Singapore rentals, and light water spots are resolved with ordinary cleaning rather than sink replacement.',
  },
  {
    id: 'pest-infestation',
    title: 'Pest issues: structural termites vs kitchen cockroaches or bedbugs',
    area: 'Walls & floors',
    verdict: 'Depends on clause',
    clauseRef: 'Structural pest vs housekeeping hygiene',
    sgNorm:
      'Termites, carpenter ants, or pests already present within the first 30 days are a landlord structural responsibility. Cockroaches, ants, or bedbugs emerging mid-tenancy due to housekeeping or brought-in luggage are typically a tenant pest-control cost.',
    checkInProof:
      'Check-in inspection notes, 30-day move-in defect messages, and pest-control technician report on origin.',
    whatsappCopy:
      'On pest control: structural pests like termites or issues documented within the move-in defect window are a landlord responsibility, whereas pests arising later from domestic hygiene or luggage are usually handled by the tenant. A pest technician inspection helps settle this objectively.',
  },
] as const

export type ScopeId = 'virtual-furniture' | 'declutter-restyle' | 'twilight-sky'

export type CeaStagingScope = {
  id: ScopeId
  label: string
  badgeText: string
  scopeSentence: string
}

export const CEA_STAGING_SCOPES: readonly CeaStagingScope[] = [
  {
    id: 'virtual-furniture',
    label: 'Virtual furniture',
    badgeText: 'Virtually staged',
    scopeSentence:
      'Selected interior photos have been virtually furnished for layout and styling illustration only. Permanent walls, windows, flooring, ceiling height, and room proportions remain unchanged.',
  },
  {
    id: 'declutter-restyle',
    label: 'Declutter + restyle',
    badgeText: 'Virtually decluttered and staged',
    scopeSentence:
      'Selected photos have been digitally decluttered and restyled to illustrate room layout. No physical defects have been concealed, and all permanent fixtures, windows, and dimensions remain untouched.',
  },
  {
    id: 'twilight-sky',
    label: 'Twilight / sky enhancement',
    badgeText: 'Sky and lighting enhanced',
    scopeSentence:
      'Selected exterior or balcony photos include digital sky and twilight lighting enhancement for presentation. The actual unit view, glass railings, surrounding buildings, and structure remain unchanged.',
  },
] as const

export const CEA_DISCLOSURE_CHECKLIST = [
  'Mark every digitally edited photo clearly ("Virtually staged" or equivalent label) before portal upload.',
  'Include unedited original photos of the same rooms in the listing gallery or send them immediately on enquiry.',
  'Never alter window sizes, remove columns, hide defects, or shrink beds to exaggerate floor area.',
  'Confirm written owner consent for advertising and state your CEA registration number and agency licence.',
] as const
