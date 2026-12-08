# Kivilo store listing copy

Current English/Singapore listing copy, reviewed 7 December 2026 against
`marketing/content/product.ts` and `src/lib/plan-limits.ts`. This file supplies the
metadata in `store/submission/apple-listing-en-GB.json` and
`store/submission/play-listing-en-US.json`. Keep all descriptions in sync. Updating
these sources does not publish either store listing.

Capture screenshots from the current production-signed build using the synthetic
review account; do not substitute mockups or real tenants' media.

## Identity and links

- App name (Apple): **Kivilo** (Play Store title, max 30 chars: **Kivilo: Handover & AI Staging**)
- Publisher: **NotTooSweetLabs Pte. Ltd.** (Singapore)
- Bundle/application ID: `one.kivilo.kivilo`
- Category: Productivity (Apple) / Business (Google)
- Marketing URL / Google Play contact website: `https://kivilo.app`
- Support URL: `https://my.kivilo.app/support`
- Account deletion URL: `https://my.kivilo.app/delete-account`
- Support contact: `hello@nottoosweetlabs.com` (company confirmed monitoring)
- Privacy policy URL: `https://my.kivilo.app/privacy`

## Apple

Subtitle (maximum 30 characters): **Rental Handovers & AI Staging**

Promotional text (maximum 170 characters): **Stage messy rooms with locked windows, write signed check-in and check-out reports, and log tenant repairs with agreed cost caps. 5 active properties free.**

Description:

> Kivilo helps Singapore rental agents and agencies handle listings, signed handovers, tenant repairs, and check-out proof in one calm record.
>
> VIRTUAL STAGING & FREE HDR
> Brighten dark photos with unlimited free HDR lighting polish, or stage up to 30 listing photos at once in Drop & Go batches across 6 Singapore residential styles. Windows, balcony glass, curtains, and aircon units remain pixel-locked and automatically verified. Export with an optional CEA Virtually staged badge beside your originals.
>
> WRITE THE INVENTORY YOURSELF
> Start each room with editable inventory rows for its furnishing level. Describe the condition, record keys and meter readings, photograph appliance labels, add visual marks on photos, and upload multi-level PDF floor plans or iPhone LiDAR scans. You write and review the handover inventory; Kivilo does not generate inventories with AI.
>
> KEEP CAPTURES THROUGH POOR SIGNAL
> Photos and narrated walkthrough videos save on your device first and upload automatically when reception returns. Failed uploads are retained and retried, never discarded. Sending reports and collecting signatures require a connection.
>
> REVIEW, SIGN & SHARE PROOF
> Send the reviewed check-in or check-out report for landlord and tenant signatures on your device or in any browser. Sending freezes the report content with SHA-256 verification. Download the completed PDF or share a private report link you can revoke anytime.
>
> MANAGE REPAIRS & TENANCY HISTORY
> Log tenant repair requests, contractor quotes, before-and-after photos, appliance fault history, and agreed minor-repair caps with you as mediator. Keep tenancy documents and acknowledged addenda together from check-in to renewal and check-out.
>
> WORK WITH YOUR TEAM
> Invite colleagues to specific tenancies, manage team workspaces cleanly, and recover accidental draft deletes within 30 days.
>
> FREE PLAN
> Includes 5 active properties, 1 free virtual staging credit, unlimited free HDR lighting polish, and 3 verified listing copy drafts per day with no credit card required.
>
> OPTIONAL PRO SUBSCRIPTION
> Pro is available as an auto-renewing monthly subscription for Personal and team workspaces, with unlimited active properties, 100 monthly virtual staging credits, unlimited HDR and verified listing copy, and 50 GB storage per seat. The App Store shows the price before purchase. Payment is charged to your Apple Account when you confirm. Manage or cancel in your App Store subscriptions; cancel at least 24 hours before renewal to avoid the next charge. Deleting your Kivilo account does not cancel an Apple subscription.
>
> Privacy policy: https://my.kivilo.app/privacy
> Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/

Keywords (maximum 100 characters): **property,inventory,inspection,tenancy,condition,repair,landlord,agent,CEA,HDB,condo,floorplan,PDF**

## Google Play

App title (maximum 30 characters): **Kivilo: Handover & AI Staging**

Short description (maximum 80 characters): **Virtual staging, signed rental handovers & tenant repairs for property agents.**

Promo video URL: `https://www.youtube.com/watch?v=ZvGfME8UIac`

Full description: use `mobile/store/submission/play-listing-en-US.json`, ending after
the free plan sentence (`...with no credit card required.`), without the block quote
markup or Apple subscription paragraph.

## Screenshot sequence (recommended ASO order)

1. Marketing Studio / Virtual Staging split (`living-before` -> `living-after`, CEA badge): "Stage 30 rooms. Windows locked."
2. Mediated Repairs & Minor-Repair Cap (`repairs-deposits`): "Track repairs & agreed S$200 caps."
3. Properties & Work List (`home` with synthetic property): "Every active lease in one record."
4. Room Walkthrough, Photo Markup & LiDAR Floor Plan: "Mark defects. Keep originals."
5. Offline Capture Queue (`offline-uploads`): "No lift signal? Nothing gets lost."
6. Signatures & SHA-256 Verified Check-Out Comparison: "Signed check-out proof. Zero disputes."

Use actual simulator/device screenshots at the store's current size requirements,
verify all text is legible, and remove demo passwords, personal addresses, and
production tokens. The rating questionnaires and privacy disclosures must be filled
from the tested release behavior, including property media, audio, signatures,
account details, notifications, optional virtual staging photo uploads, and
user-generated content. Kivilo does NOT draft handover inventories or check-out
assessments with AI; agents write every handover line themselves.
