import { FREE_MONTHLY_STAGINGS, PRO_MONTHLY_STAGINGS } from '@/lib/plan-limits'

export type GuideCategory = 'all' | 'handovers' | 'marketing' | 'tenancy' | 'teams_billing'

export type KiviloGuideEntry = {
  slug: string
  category: Exclude<GuideCategory, 'all'>
  title: string
  summary: string
  readTime: string
  thumb: string
  image: string
  imageCaption: string
  steps: string[]
  tips: string[]
}

export type SupportPlaybookEntry = {
  slug: string
  question: string
  answer: string
  guideSlug: string
  image: string
  imageCaption: string
  details?: string
}

export const KIVILO_GUIDES: readonly KiviloGuideEntry[] = [
  {
    slug: 'handover-check-in-out',
    category: 'handovers',
    title: 'Check-in and Check-out Handovers',
    summary:
      'Walk each room, photograph items and serial plates, freeze the agreed record on Send, and compare changes fairly at check-out.',
    readTime: '3 min',
    thumb: '/guides/handover-check-in-out-thumb.jpg',
    image: '/guides/handover-check-in-out.jpg',
    imageCaption:
      'Check-in room inventory with attached photo evidence alongside check-out baseline comparison.',
    steps: [
      'Create the property, choose Personal or your Team, and start a check-in with the right furnishing level (Fully furnished, Partially furnished, or Unfurnished).',
      'Open each room, edit or remove starter rows so the inventory matches what you see, and link close-up photos directly to the specific item row.',
      'Wait until every queued room photo finishes uploading, tap Mark room reviewed (or confirm Nothing to record on an empty space), then tap Send for signature.',
      'Sending locks inventory edits and signatures can happen on your phone or through the landlord and tenant emailed sign-in links.',
      'At check-out, Kivilo opens from the frozen check-in baseline and any acknowledged updates. Record each change, mark Fair wear or Damage, and publish the assessment or dated update later if needed.',
    ],
    tips: [
      'Take one wide shot per room for layout and separate close-ups for scratches, meter digits, keys, and appliance serial labels.',
      'You can recall an unsigned signature request to keep editing, which immediately invalidates older signing and share links.',
    ],
  },
  {
    slug: 'marketing-virtual-staging',
    category: 'marketing',
    title: 'Virtual Staging and Listing Marketing',
    summary:
      'Clean up messy rooms, stage empty spaces to true Singapore proportions, generate portal copy with MRT and 1 km schools, and share a tracked link.',
    readTime: '3 min',
    thumb: '/guides/marketing-virtual-staging-thumb.jpg',
    image: '/guides/marketing-virtual-staging.jpg',
    imageCaption:
      'True-scale before and staged bedroom comparison paired with live listing metrics in Studio.',
    steps: [
      'Open the Marketing tab and pick any property (or create a new property for marketing only, even before a lease is signed).',
      'Upload room photos (leave Room set to Auto so Kivilo identifies Master bedroom, Living room, Kitchen, or Balcony automatically).',
      'Polish bright lighting for free with HDR, or run Virtual Staging in Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, or Blue sky and twilight. Walls, windows, and room scale stay locked.',
      'Choose Standard quality (1 credit) for fast drafts or Studio HD 2K (2 credits) for sharp hero images, with optional CEA-marked exports.',
      'Generate portal headlines, summary, nearby MRT stations, and 1 km primary schools, then publish your tracked listing page to capture views and landlord-ready enquiry proof.',
    ],
    tips: [
      `Free accounts include ${FREE_MONTHLY_STAGINGS} free staging credits plus unlimited free HDR enhancement; Pro includes ${PRO_MONTHLY_STAGINGS} credits every month.`,
      'Always keep one original untouched photo on file alongside virtually staged views.',
    ],
  },
  {
    slug: 'floor-plans',
    category: 'handovers',
    title: 'Floor Plans and Room Mapping',
    summary:
      'Attach the unit layout plan, tag each inspected room to its position on the plan, and include it cleanly in your condition report PDF.',
    readTime: '2 min',
    thumb: '/guides/floor-plans-thumb.jpg',
    image: '/guides/floor-plans.jpg',
    imageCaption:
      'Interactive floor plan mapping showing inspected rooms pinned across the unit layout.',
    steps: [
      'Open the property or inspection overview and select Floor plans.',
      'Upload the floor plan image or PDF page from your phone or computer.',
      'Pin inspected rooms onto the plan so landlords and tenants can immediately see which bedroom or bathroom each inventory section refers to.',
    ],
    tips: [
      'Floor plans make multi-bedroom units and helper quarters unambiguous at check-out.',
    ],
  },
  {
    slug: 'offline-uploads',
    category: 'handovers',
    title: 'Offline Capture and Poor-Signal Sync',
    summary:
      'Take photos and Pro walkthrough videos in basements or lift lobbies without signal; Kivilo keeps every file on-device until storage confirms it.',
    readTime: '2 min',
    thumb: '/guides/offline-uploads-thumb.jpg',
    image: '/guides/offline-uploads.jpg',
    imageCaption:
      'Photos captured without reception stay safely queued on your phone until signal returns.',
    steps: [
      'Inspect and photograph normally even with weak or zero reception. Media saves to your device upload queue immediately.',
      'Watch the upload status pill at the top of the screen once signal returns. Kivilo retries failed uploads automatically and never drops a queued photo.',
      'Use Save to phone library on any original inspection photo if you want a clean personal backup outside your markups.',
      'Wait for pending uploads to drain before tapping Send for signature so every room photo appears on the frozen PDF.',
    ],
    tips: [
      'Never uninstall the app or clear browser site data while captures still show as queued.',
    ],
  },
  {
    slug: 'repairs-deposits',
    category: 'tenancy',
    title: 'Repairs, Maintenance and Deposit Agreements',
    summary:
      'Log mid-tenancy repairs, record appliance replacements for the next check-out baseline, and settle deposit deductions cleanly.',
    readTime: '2 min',
    thumb: '/guides/repairs-deposits-thumb.jpg',
    image: '/guides/repairs-deposits.jpg',
    imageCaption:
      'Maintenance hub and tenancy repair log keeping contractor visits, caps, and assets in one place.',
    steps: [
      'Open an active tenancy and create a repair case with description, urgency, and photo evidence.',
      'Track updates, contractor visits, and landlord or tenant confirmations on the tenancy timeline.',
      'If an appliance or fixture is replaced mid-tenancy, log the handover addendum and let parties acknowledge it so check-out compares against the new baseline.',
      'After check-out, prepare the Deposit Agreement with itemised amounts, let both parties respond, and export the final record.',
    ],
    tips: [
      'Kivilo records agreed figures and party responses; actual deposit funds stay directly between landlord and tenant.',
    ],
  },
  {
    slug: 'renewals-relet',
    category: 'tenancy',
    title: 'Renewals, Re-let and As-Is Check-ins',
    summary:
      'Start a lease renewal without losing historical property continuity, or run a focused as-is check-in between back-to-back tenants.',
    readTime: '2 min',
    thumb: '/guides/renewals-relet-thumb.jpg',
    image: '/guides/renewals-relet.jpg',
    imageCaption:
      'Home renewal reminders leading straight into a pre-filled lease renewal setup.',
    steps: [
      'Open an expiring tenancy or tap a Renewal reminder on Home to start a renewal term on the same property.',
      'Optionally copy current collaborators onto the new term using the sharing checkbox (turned off by default so private handovers stay private).',
      'When renewing with an existing tenant or handing over without full re-staging, pick an As-Is check-in to carry forward agreed condition context quickly.',
    ],
    tips: [
      'Older signed reports stay linked to their own term while the property overview shows the newest active stage.',
    ],
  },
  {
    slug: 'supporting-documents',
    category: 'tenancy',
    title: 'Supporting Documents and Tenancy Agreements',
    summary:
      'Keep the Tenancy Agreement and optional tenant supporting paperwork in a private encrypted vault separate from condition report PDFs.',
    readTime: '2 min',
    thumb: '/guides/supporting-documents-thumb.jpg',
    image: '/guides/supporting-documents.jpg',
    imageCaption:
      'Tenancy documents vault keeping signed leases and repair caps separate from report PDFs.',
    steps: [
      'Open a tenancy and choose Supporting documents.',
      'Upload the signed Tenancy Agreement PDF or photo directly (available to landlord, tenant, and full tenancy agents).',
      'Use Request optional file when you need an aircon servicing receipt or move-in permit from the tenant.',
    ],
    tips: [
      'Supporting documents are never mixed into the Condition Report fingerprint or public report link.',
    ],
  },
  {
    slug: 'teams-sharing-bin',
    category: 'teams_billing',
    title: 'Teams, Sharing, History and 30-Day Bin',
    summary:
      'Work in Personal or Team workspaces, invite colleagues by email, inspect the append-only property log, and recover deleted draft items for 30 days.',
    readTime: '3 min',
    thumb: '/guides/teams-sharing-bin-thumb.jpg',
    image: '/guides/teams-sharing-bin.jpg',
    imageCaption:
      'Account workspace switcher alongside the property change log and 30-day restore bin.',
    steps: [
      'Use the top-left account menu to switch between Personal and an active Team workspace, or manage team members and roles (Owner, Manager, Agent).',
      'Open Tenancy access to share a specific deal with a colleague by verified email without exposing your other personal listings.',
      'Open Property history on any property to review an append-only audit trail of edits, addenda, and deletions.',
      'Open Recently deleted in Property settings (for draft-only properties) or the report Bin to restore removed rooms, items, or photos within 30 days.',
    ],
    tips: [
      'Greyed-out or locked buttons explain which Team owner, manager, or lead agent holds permission when clicked.',
    ],
  },
  {
    slug: 'client-checks-cdd',
    category: 'teams_billing',
    title: 'Client Checks (CEA CDD Compliance)',
    summary:
      'Request verified client particulars via email or WhatsApp, run automated sanctions list checks, and record risk sign-off cleanly.',
    readTime: '2 min',
    thumb: '/guides/client-checks-cdd-thumb.jpg',
    image: '/guides/client-checks-cdd.jpg',
    imageCaption:
      'Client Checks tracker showing completion steps across landlord and tenant onboarding.',
    steps: [
      'Open Client Checks from the account drawer or tenancy screen when onboarding a landlord, tenant, buyer, or seller.',
      'Send the secure particulars request link so the client can submit details once without back-and-forth screenshots.',
      'Run screening against updated regulatory lists and save the risk assessment (higher-risk cases require Team Owner or Manager approval).',
    ],
    tips: [
      'Completed CDD records stay tied to your compliance audit trail even after a tenancy ends.',
    ],
  },
  {
    slug: 'billing-account',
    category: 'teams_billing',
    title: 'Pro Plan, Appearance and Account Settings',
    summary:
      'Switch between Dark and Light mode, manage your Pro subscription via App Store or Google Play, and update your agent CEA branding.',
    readTime: '2 min',
    thumb: '/guides/billing-account-thumb.jpg',
    image: '/guides/billing-account.jpg',
    imageCaption:
      'Account settings for appearance and teams alongside CEA agency branding.',
    steps: [
      'Tap your initials at the top left, then Edit profile & branding to update your name, phone, CEA number and agency logo.',
      `In the same menu, tap Account, then your plan, to upgrade to Pro for walkthrough video recording and ${PRO_MONTHLY_STAGINGS} monthly virtual staging credits, or restore an existing store purchase.`,
      'Account is also where you switch between Dark and Light under Appearance, and request account deletion under Your data.',
      'On the web, open Account at the top right for Profile & report branding and Delete your account.',
    ],
    tips: [
      'Account deletion removes your sign-in identity while respecting legal retention for shared signed reports.',
    ],
  },
]

export const KIVILO_SUPPORT_PLAYBOOK: readonly SupportPlaybookEntry[] = [
  {
    slug: 'otp-sign-in-help',
    question: 'I did not receive my 6-digit sign-in code or cannot sign in',
    answer:
      'Check spam/junk folders for noreply emails from Kivilo, confirm the exact lowercase email spelling, and request a fresh 6-digit code in the app (codes expire after 1 hour and are single-use). Do not click old login links if any.',
    guideSlug: 'billing-account',
    image: '/guides/sign-in-otp.jpg',
    imageCaption:
      'Enter your exact lowercase email in Kivilo to receive a fresh 6-digit sign-in code.',
  },
  {
    slug: 'stuck-photo-upload',
    question: 'My inspection photos are stuck uploading or say queued',
    answer:
      'Keep Kivilo installed and do not clear app data. Queued photos are stored safely on your phone and upload automatically whenever signal improves. Wait for every room photo to finish uploading before tapping Send for signature.',
    guideSlug: 'offline-uploads',
    image: '/guides/offline-uploads.jpg',
    imageCaption:
      'Queued photos stay stored safely on your phone until signal returns.',
  },
  {
    slug: 'edit-after-send',
    question: 'Can I edit an inspection after sending it for signature?',
    answer:
      'Report content freezes when sent so landlord and tenant sign the exact same document. While unsigned, a check-out can be recalled with Recall request to continue editing. If both parties already signed, publish a dated Update / Addendum instead.',
    guideSlug: 'handover-check-in-out',
    image: '/guides/handover-check-in-out.jpg',
    imageCaption:
      'Inventory edits freeze on Send so both parties sign the exact same record.',
  },
  {
    slug: 'staging-credits-billing',
    question: 'How do virtual staging credits and refunds work?',
    answer:
      `HDR lighting polish is unlimited and free. Free accounts include ${FREE_MONTHLY_STAGINGS} staging credits; Pro includes ${PRO_MONTHLY_STAGINGS} credits per month (Standard uses 1 credit, Studio HD 2K uses 2 credits). Any billing, subscription, or credit refund question goes directly to a person on our team.`,
    guideSlug: 'marketing-virtual-staging',
    image: '/guides/marketing-virtual-staging.jpg',
    imageCaption:
      'Standard uses 1 credit and Studio HD 2K uses 2 credits; HDR enhancement stays free.',
    details: 'Always hand off refund requests, failed charges, and credit adjustments to a human team member with reason billing.',
  },
  {
    slug: 'team-locked-action',
    question: 'Why is Archive, Delete, or a Team control locked for me?',
    answer:
      'Agency-owned properties let Team Owners and Managers archive, delete eligible draft properties, and manage membership, while ordinary agents only edit their assigned deals. Tapping the locked row shows the exact owner or manager names you can ask.',
    guideSlug: 'teams-sharing-bin',
    image: '/guides/teams-sharing-bin.jpg',
    imageCaption:
      'Team permissions, audit log, and 30-day restore keep agency records protected.',
  },
  {
    slug: 'account-deletion-privacy',
    question: 'How do I delete my Kivilo account or change privacy settings?',
    answer:
      'Tap your initials at the top left, then Account, and scroll down to Your data to request deletion. The privacy policy is under Privacy & support, just above. You can also submit a deletion request on my.kivilo.app/delete-account.',
    guideSlug: 'billing-account',
    image: '/guides/billing-account.jpg',
    imageCaption:
      'Privacy, appearance, and account controls inside Your account settings.',
  },
]

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'you', 'your', 'with', 'how', 'what', 'can', 'does',
  'not', 'are', 'this', 'that', 'why', 'when', 'where', 'from', 'have', 'has',
  'was', 'but', 'get', 'kivilo', 'its', 'please', 'help',
])

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

function keywordList(text: string): string[] {
  const found: string[] = []
  for (const word of text.toLocaleLowerCase('und').match(/[\p{L}\p{N}']+/gu) ?? []) {
    if (CJK.test(word)) {
      for (let i = 0; i + 1 < word.length; i += 1) {
        found.push(word.slice(i, i + 2))
      }
      continue
    }
    if (word.length >= 3 && !STOP_WORDS.has(word)) found.push(word)
  }
  return found
}

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let before: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    let least = i
    for (let j = 1; j <= b.length; j += 1) {
      let value = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, before[j - 2]! + 1)
      }
      current.push(value)
      least = Math.min(least, value)
    }
    if (least > max) return max + 1
    before = previous
    previous = current
  }
  return Math.min(previous[b.length]!, max + 1)
}

/**
 * Maps misspelled 5+ letter words to the nearest known vocabulary term (ported from Teasa).
 */
export function spellingCorrections(
  words: Iterable<string>,
  vocabulary: ReadonlySet<string>,
): Map<string, string> {
  const corrections = new Map<string, string>()
  for (const word of words) {
    if (word.length < 5 || vocabulary.has(word) || corrections.has(word) || CJK.test(word) || /\p{N}/u.test(word)) {
      continue
    }
    const max = word.length >= 9 ? 2 : 1
    let best: string | undefined
    let bestDistance = max + 1
    for (const known of vocabulary) {
      if (known.length < 4 || CJK.test(known)) continue
      const distance = editDistance(word, known, max)
      if (distance < bestDistance) {
        best = known
        bestDistance = distance
        if (distance === 1) break
      }
    }
    if (best) corrections.set(word, best)
  }
  return corrections
}

export type RetrievedSupportExcerpt = {
  source: 'guide' | 'playbook'
  slug: string
  title: string
  body: string
}

/**
 * BM25 retriever across all 10 guides + playbook entries with typo tolerance and CJK bigrams.
 */
export function relevantSupportEntries(
  query: string,
  context = '',
  limit = 6,
): RetrievedSupportExcerpt[] {
  const wanted = new Map<string, number>()
  for (const word of keywordList(context)) wanted.set(word, 0.5)
  for (const word of keywordList(query)) wanted.set(word, 1)
  if (wanted.size === 0) return []

  const corpus: RetrievedSupportExcerpt[] = [
    ...KIVILO_PLAYBOOK_TO_EXCERPTS(),
    ...KIVILO_GUIDES.map((g) => ({
      source: 'guide' as const,
      slug: g.slug,
      title: g.title,
      body: [g.summary, ...g.steps, ...g.tips].join(' '),
    })),
  ]

  const docs = corpus.map((entry) => {
    const titleWords = keywordList(entry.title)
    const bodyWords = keywordList(entry.body)
    const words = [...titleWords, ...titleWords, ...titleWords, ...bodyWords]
    const counts = new Map<string, number>()
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
    return { counts, length: Math.max(1, words.length) }
  })

  const vocabulary = new Set<string>()
  for (const doc of docs) for (const word of doc.counts.keys()) vocabulary.add(word)
  for (const [misspelled, canonical] of spellingCorrections([...wanted.keys()], vocabulary)) {
    if (!wanted.has(canonical)) wanted.set(canonical, wanted.get(misspelled)!)
  }

  const average = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, docs.length)
  const docFreq = new Map<string, number>()
  for (const doc of docs) {
    for (const word of doc.counts.keys()) {
      if (wanted.has(word)) docFreq.set(word, (docFreq.get(word) ?? 0) + 1)
    }
  }

  const k1 = 1.2
  const b = 0.75
  return docs
    .map((doc, index) => {
      let score = 0
      for (const [word, weight] of wanted) {
        const tf = doc.counts.get(word)
        if (!tf) continue
        const df = docFreq.get(word) ?? 0
        score +=
          weight *
          Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)) *
          ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * doc.length) / average)))
      }
      return { entry: corpus[index]!, index, score }
    })
    .filter((item) => item.score > 0)
    .sort((x, y) => y.score - x.score || x.index - y.index)
    .slice(0, limit)
    .map((item) => item.entry)
}

function KIVILO_PLAYBOOK_TO_EXCERPTS(): RetrievedSupportExcerpt[] {
  return KIVILO_SUPPORT_PLAYBOOK.map((p) => ({
    source: 'playbook' as const,
    slug: p.slug,
    title: p.question,
    body: [p.answer, p.details ?? ''].filter(Boolean).join(' '),
  }))
}
