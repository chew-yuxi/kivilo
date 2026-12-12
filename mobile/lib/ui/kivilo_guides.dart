import 'package:flutter/material.dart';

enum KiviloGuideCategory { all, handovers, marketing, tenancy, teamsBilling }

class KiviloGuide {
  const KiviloGuide({
    required this.slug,
    required this.category,
    required this.title,
    required this.summary,
    required this.readTime,
    required this.icon,
    required this.thumbPath,
    required this.imagePath,
    required this.imageCaption,
    required this.steps,
    required this.tips,
  });

  final String slug;
  final KiviloGuideCategory category;
  final String title;
  final String summary;
  final String readTime;
  final IconData icon;
  final String thumbPath;
  final String imagePath;
  final String imageCaption;
  final List<String> steps;
  final List<String> tips;
}

class KiviloFaq {
  const KiviloFaq({
    required this.slug,
    required this.question,
    required this.answer,
    required this.guideSlug,
    required this.imagePath,
    required this.imageCaption,
    required this.icon,
  });

  final String slug;
  final String question;
  final String answer;
  final String guideSlug;
  final String imagePath;
  final String imageCaption;
  final IconData icon;
}

/// Complete 10-guide reference aligned with server playbook retrieval.
/// Uses strictly already-bundled Material icon codepoints for OTA safety.
const List<KiviloGuide> kiviloGuidesCatalog = [
  KiviloGuide(
    slug: 'handover-check-in-out',
    category: KiviloGuideCategory.handovers,
    title: 'Check-in and Check-out Handovers',
    summary:
        'Walk each room, pair close-ups to inventory rows, freeze the signed baseline, and compare changes fairly at check-out.',
    readTime: '3 min',
    icon: Icons.key_outlined,
    thumbPath: '/guides/handover-check-in-out-thumb.jpg',
    imagePath: '/guides/handover-check-in-out.jpg',
    imageCaption:
        'Check-in room inventory with attached photo evidence alongside check-out baseline comparison.',
    steps: [
      'Create the property under Personal or your Team, then start a check-in with Fully furnished, Partially furnished, or Unfurnished.',
      'Edit or remove starter rows in each room so the written inventory matches what you see, and link item photos directly to that line.',
      'Wait for queued media to finish uploading, tap Mark room reviewed (or confirm Nothing to record on an empty room), then Send for signature.',
      'Sending freezes inventory edits. Landlord and tenant sign on your phone or via their own emailed sign-in code.',
      'At check-out, open from the frozen check-in baseline, record each change with Fair wear or Damage, and publish the assessment or a later dated update.',
    ],
    tips: [
      'Take wide overview photos per room plus close-ups of serial labels, keys, and utility meters.',
      'Recall an unsigned check-out request anytime to resume editing; previous signing and share links are invalidated automatically.',
    ],
  ),
  KiviloGuide(
    slug: 'marketing-virtual-staging',
    category: KiviloGuideCategory.marketing,
    title: 'Virtual Staging and Listing Marketing',
    summary:
        'Turn cluttered or empty Singapore rooms into true-scale staged photos, generate MRT and 1 km school copy, and track enquiries.',
    readTime: '3 min',
    icon: Icons.photo_outlined,
    thumbPath: '/guides/marketing-virtual-staging-thumb.jpg',
    imagePath: '/guides/marketing-virtual-staging.jpg',
    imageCaption:
        'True-scale before and staged bedroom comparison paired with live listing metrics in Studio.',
    steps: [
      'Open the Marketing tab and pick an existing unit or create a marketing-only property before a lease is even signed.',
      'Upload room photos with Room set to Auto so Kivilo tags Master bedroom, Living room, Kitchen, or Balcony for you.',
      'Brighten for free with HDR, or run Virtual Staging across Modern Condo, Japandi, Luxury Landed, Minimalist, Declutter Only, or Blue sky & twilight.',
      'Pick Standard quality (1 credit) or Studio HD 2K (2 credits) with optional CEA-marked exports while keeping walls and windows locked.',
      'Generate listing copy with nearby MRT stations and 1 km primary schools, then publish a trackable link for your landlord report.',
    ],
    tips: [
      'Free accounts include 3 free staging credits plus unlimited free HDR; Pro includes 100 credits every month.',
    ],
  ),
  KiviloGuide(
    slug: 'floor-plans',
    category: KiviloGuideCategory.handovers,
    title: 'Floor Plans and Room Mapping',
    summary:
        'Upload the floor plan and pin each room directly to its location so owners and tenants never mix up bedrooms.',
    readTime: '2 min',
    icon: Icons.compare_arrows_outlined,
    thumbPath: '/guides/floor-plans-thumb.jpg',
    imagePath: '/guides/floor-plans.jpg',
    imageCaption:
        'Interactive floor plan mapping showing inspected rooms pinned across the unit layout.',
    steps: [
      'Open your property or inspection overview and tap Floor plans.',
      'Upload the floor plan image or PDF page from your device.',
      'Place room markers on the plan so every bedroom, bath, and yard maps cleanly in the PDF report.',
    ],
    tips: [
      'Especially helpful on 4-bedders, dual-key units, and landed houses with helper quarters.',
    ],
  ),
  KiviloGuide(
    slug: 'offline-uploads',
    category: KiviloGuideCategory.handovers,
    title: 'Offline Capture and Poor-Signal Sync',
    summary:
        'Photograph and record Pro walkthrough videos in basements without reception; media stays safely on-device until uploaded.',
    readTime: '2 min',
    icon: Icons.photo_camera_outlined,
    thumbPath: '/guides/offline-uploads-thumb.jpg',
    imagePath: '/guides/offline-uploads.jpg',
    imageCaption:
        'Photos captured without reception stay safely queued on your phone until signal returns.',
    steps: [
      'Take photos normally even when mobile bars drop to zero; captures write immediately to Kivilo local storage.',
      'As reception returns, queued captures retry and drain automatically without blocking your inspection flow.',
      'Use Save to phone library on original inspection photos whenever you want a separate camera-roll copy.',
      'Confirm the upload queue is clear before tapping Send for signature so every photo enters the signed PDF.',
    ],
    tips: [
      'Keep Kivilo installed until all pending captures finish syncing.',
    ],
  ),
  KiviloGuide(
    slug: 'repairs-deposits',
    category: KiviloGuideCategory.tenancy,
    title: 'Repairs, Maintenance and Deposits',
    summary:
        'Log mid-tenancy repairs, record appliance replacements, and publish itemised deposit settlement proposals.',
    readTime: '2 min',
    icon: Icons.home_repair_service_outlined,
    thumbPath: '/guides/repairs-deposits-thumb.jpg',
    imagePath: '/guides/repairs-deposits.jpg',
    imageCaption:
        'Maintenance hub and tenancy repair log keeping contractor visits, caps, and assets in one place.',
    steps: [
      'Open an active tenancy to log a repair issue with photos, urgency level, and contractor schedule.',
      'Share updates on the tenancy timeline so landlord, tenant, and agents stay aligned.',
      'Record mid-tenancy replacements through a handover addendum so the next check-out uses the updated fixture as baseline.',
      'After check-out, prepare the Deposit Agreement with itemised amounts, let both parties respond, and export the final record.',
    ],
    tips: [
      'Kivilo records agreed numbers and signatures cleanly while fund transfers remain direct between landlord and tenant.',
    ],
  ),
  KiviloGuide(
    slug: 'renewals-relet',
    category: KiviloGuideCategory.tenancy,
    title: 'Renewals, Re-let and As-Is Check-ins',
    summary:
        'Start renewal terms seamlessly from Home reminders or run quick as-is handovers while keeping full property history.',
    readTime: '2 min',
    icon: Icons.calendar_today_outlined,
    thumbPath: '/guides/renewals-relet-thumb.jpg',
    imagePath: '/guides/renewals-relet.jpg',
    imageCaption:
        'Home renewal reminders leading straight into a pre-filled lease renewal setup.',
    steps: [
      'Tap a Renewal reminder in Up next on Home or open an expiring tenancy to start a new term.',
      'Choose whether to copy existing full tenancy collaborators (off by default to protect private deals).',
      'Select an As-Is check-in when continuing an agreed layout with a renewing tenant or fast handover.',
    ],
    tips: [
      'Previous check-ins stay preserved under earlier terms on the property screen.',
    ],
  ),
  KiviloGuide(
    slug: 'supporting-documents',
    category: KiviloGuideCategory.tenancy,
    title: 'Tenancy Agreements and Vault Files',
    summary:
        'Store signed Tenancy Agreements and requested tenant certificates privately apart from condition report links.',
    readTime: '2 min',
    icon: Icons.description_outlined,
    thumbPath: '/guides/supporting-documents-thumb.jpg',
    imagePath: '/guides/supporting-documents.jpg',
    imageCaption:
        'Tenancy documents vault keeping signed leases and repair caps separate from report PDFs.',
    steps: [
      'Open a tenancy and tap Supporting documents.',
      'Upload the signed Tenancy Agreement directly for landlord, tenant, and full tenancy agents to access.',
      'Request optional supporting files such as aircon servicing receipts for the tenant to upload.',
    ],
    tips: [
      'Vault documents stay outside public condition report share links and PDFs.',
    ],
  ),
  KiviloGuide(
    slug: 'teams-sharing-bin',
    category: KiviloGuideCategory.teamsBilling,
    title: 'Teams, Sharing, History and 30-Day Bin',
    summary:
        'Switch between Personal and Team workspaces, share individual deals by email, and recover deleted draft items within 30 days.',
    readTime: '3 min',
    icon: Icons.history,
    thumbPath: '/guides/teams-sharing-bin-thumb.jpg',
    imagePath: '/guides/teams-sharing-bin.jpg',
    imageCaption:
        'Account workspace switcher alongside the property change log and 30-day restore bin.',
    steps: [
      'Tap your top-left initials avatar to switch between Personal and active Teams, or invite colleagues.',
      'Use Tenancy access inside a deal to collaborate with another agent without opening your entire portfolio.',
      'Open Property history on any unit for a timestamped append-only audit trail.',
      'Restore accidentally removed rooms, lines, or photos within 30 days via Bin / Recently deleted.',
    ],
    tips: [
      'Any locked team control tells you exactly which Team owner or manager to ask when tapped.',
    ],
  ),
  KiviloGuide(
    slug: 'client-checks-cdd',
    category: KiviloGuideCategory.teamsBilling,
    title: 'Client Checks (CEA CDD Compliance)',
    summary:
        'Collect verified client particulars via email or WhatsApp, run screening checks, and record risk sign-off.',
    readTime: '2 min',
    icon: Icons.verified_outlined,
    thumbPath: '/guides/client-checks-cdd-thumb.jpg',
    imagePath: '/guides/client-checks-cdd.jpg',
    imageCaption:
        'Client Checks tracker showing completion steps across landlord and tenant onboarding.',
    steps: [
      'Open Client Checks from the account drawer or tenancy view when onboarding a client.',
      'Send the secure particulars request link so the client submits details cleanly once.',
      'Run automated sanctions screening and save the risk assessment (Team Owners/Managers approve higher-risk checks).',
    ],
    tips: [
      'Audit history stays intact with the transaction even after a tenancy finishes.',
    ],
  ),
  KiviloGuide(
    slug: 'billing-account',
    category: KiviloGuideCategory.teamsBilling,
    title: 'Pro Plan, Dark/Light Look and Settings',
    summary:
        'Toggle OLED Dark or Light appearance anytime, manage Pro billing, and update your agent CEA profile and logo.',
    readTime: '2 min',
    icon: Icons.person_outline,
    thumbPath: '/guides/billing-account-thumb.jpg',
    imagePath: '/guides/billing-account.jpg',
    imageCaption:
        'Account settings for appearance and teams alongside CEA agency branding.',
    steps: [
      'Tap your initials at the top left, then Edit profile & branding to update your CEA number and agency branding.',
      'In the same menu, tap Account, then your plan, to upgrade to Pro for walkthrough video recording and 100 monthly staging credits.',
      'Account is also where you switch between Dark and Light under Appearance, and request account deletion under Your data.',
    ],
    tips: [
      'Signed condition reports remain verifiable for landlords and tenants even if you switch workspaces later.',
    ],
  ),
];

const List<KiviloFaq> kiviloFaqsCatalog = [
  KiviloFaq(
    slug: 'otp-sign-in-help',
    question: 'I did not receive my 6-digit sign-in code or cannot sign in',
    answer:
        'Check spam/junk folders for noreply emails from Kivilo, confirm the exact lowercase email spelling, and request a fresh 6-digit code in the app (codes expire after 1 hour and are single-use). Do not click old login links if any.',
    guideSlug: 'billing-account',
    imagePath: '/guides/sign-in-otp.jpg',
    imageCaption:
        'Enter your exact lowercase email in Kivilo to receive a fresh 6-digit sign-in code.',
    icon: Icons.person_outline,
  ),
  KiviloFaq(
    slug: 'stuck-photo-upload',
    question: 'My inspection photos are stuck uploading or say queued',
    answer:
        'Keep Kivilo installed and do not clear app data. Queued photos are stored safely on your phone and upload automatically whenever signal improves. Wait for every room photo to finish uploading before tapping Send for signature.',
    guideSlug: 'offline-uploads',
    imagePath: '/guides/offline-uploads.jpg',
    imageCaption:
        'Queued photos stay stored safely on your phone until signal returns.',
    icon: Icons.photo_camera_outlined,
  ),
  KiviloFaq(
    slug: 'edit-after-send',
    question: 'Can I edit an inspection after sending it for signature?',
    answer:
        'Report content freezes when sent so landlord and tenant sign the exact same document. While unsigned, a check-out can be recalled with Recall request to continue editing. If both parties already signed, publish a dated Update / Addendum instead.',
    guideSlug: 'handover-check-in-out',
    imagePath: '/guides/handover-check-in-out.jpg',
    imageCaption:
        'Inventory edits freeze on Send so both parties sign the exact same record.',
    icon: Icons.key_outlined,
  ),
  KiviloFaq(
    slug: 'staging-credits-billing',
    question: 'How do virtual staging credits and refunds work?',
    answer:
        'HDR lighting polish is unlimited and free. Free accounts include 1 staging credit; Pro includes 100 credits per month (Standard uses 1 credit, Studio HD 2K uses 2 credits). Any billing, subscription, or credit refund question goes directly to a person on our team.',
    guideSlug: 'marketing-virtual-staging',
    imagePath: '/guides/marketing-virtual-staging.jpg',
    imageCaption:
        'Standard uses 1 credit and Studio HD 2K uses 2 credits; HDR enhancement stays free.',
    icon: Icons.photo_outlined,
  ),
  KiviloFaq(
    slug: 'team-locked-action',
    question: 'Why is Archive, Delete, or a Team control locked for me?',
    answer:
        'Agency-owned properties let Team Owners and Managers archive, delete eligible draft properties, and manage membership, while ordinary agents only edit their assigned deals. Tapping the locked row shows the exact owner or manager names you can ask.',
    guideSlug: 'teams-sharing-bin',
    imagePath: '/guides/teams-sharing-bin.jpg',
    imageCaption:
        'Team permissions, audit log, and 30-day restore keep agency records protected.',
    icon: Icons.history,
  ),
  KiviloFaq(
    slug: 'account-deletion-privacy',
    question: 'How do I delete my Kivilo account or change privacy settings?',
    answer:
        'Tap your initials at the top left, then Account, and scroll down to Your data to request deletion. The privacy policy is under Privacy & support, just above. You can also submit a deletion request on my.kivilo.app/delete-account.',
    guideSlug: 'billing-account',
    imagePath: '/guides/billing-account.jpg',
    imageCaption:
        'Privacy, appearance, and account controls inside Your account settings.',
    icon: Icons.help_outline,
  ),
];
