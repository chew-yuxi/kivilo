# Kivilo Malaysia / Klang Valley Expansion Spec (15 December 2026)

Extends [malaysia.md](./malaysia.md) (the November 2026 foundation in [country.ts](../src/lib/country.ts): `Property.country` `SG`/`MY`, `MYR`/`RM` formatting, `MYT` zone labels, `REN registration` header copy, `HDB` rejection, 5-digit postcode validation, and CEA due diligence off) to cover features shipped since November 2026 (Marketing Studio virtual staging, verified nearby landmarks and AI listing copy, Listing Blast portal kit, Airwallex web checkout, PlanetScale/R2 privacy updates) plus Klang Valley market realities.

As of 15 December 2026, both **iOS `1.0.3 (36)`** (built with Xcode 27.2 / `iphoneos27.2`, App Store SG) and **Android `1.0.3 (36)`** (Google Play SG/US) are live in production with `minBuild: 36` and `latestBuild: 36` enforced on `https://my.kivilo.app/api/v1/app-config`.

## 1. Live Data-Source & Market Spike (Verified 2026-12-15)

### A. Rail Transit (`api.data.gov.my`, Free, CC BY 4.0)
Two official GTFS Static ZIP feeds were downloaded and inspected live on 15 December 2026:
- **Prasarana Klang Valley Rail** (`GET https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl`, `80,964` bytes): `stops.txt` contains `187` stops across `8` lines:
  - `AG`: Ampang LRT (`18` stops)
  - `SP`: Sri Petaling LRT (`29` stops)
  - `KJ`: Kelana Jaya LRT (`37` stops)
  - `KG`: Kajang MRT (`29` stops, `28` `KG*` plus `KG18A` Bukit Bintang)
  - `PY`: Putrajaya MRT (`36` stops)
  - `MR`: KL Monorail (`11` stops)
  - `BRT`: Sunway Line (`7` stops)
  - `SA`: Shah Alam LRT3 (`20` stops)
- **KTMB** (`GET https://api.data.gov.my/gtfs-static/ktmb`, `46,679` bytes): `routes.txt` has `9` routes and `stops.txt` has `155` stops, covering Klang Valley Komuter (`KC05_KB18` Seremban Line and `KA15_KD19` Port Klang Line) alongside ETS and Intercity.
- **Regional feeds verified HTTP 200 for future Penang / JB phases:** `https://api.data.gov.my/gtfs-static/prasarana?category=rapid-bus-penang` and `https://api.data.gov.my/gtfs-static/mybas-johor`.
- **Curated gap fill:** ERL (`KLIA Ekspres` / `KLIA Transit`) is absent from Prasarana and KTMB GTFS feeds and should be added as a static 6-station list (`KL Sentral`, `Bandar Tasik Selatan`, `Putrajaya & Cyberjaya`, `Salak Tinggi`, `KLIA T1`, `KLIA T2`).

### B. Postcodes & Condominium Address Geocoding
- **Official postcode endpoint check:** `https://api.data.gov.my/data-catalogue?id=postcode` returned HTTP `404` on 15 December 2026. Use the Pos Malaysia Dataset Poskod / open `malaysia-postcodes` dataset (MIT / CC BY) compiled into a static `src/data/my-postcodes.json` mapping 5-digit postcodes to city/township, state, and a Klang Valley flag with zero runtime API calls.
- **Why Singapore OneMap does not transfer:** Singapore 6-digit postal codes resolve 1:1 to a building via SLA OneMap ([address-lookup.ts](../src/lib/address-lookup.ts)). Malaysian 5-digit postcodes span whole townships (for example, `50480` covers Mont Kiara and Sri Hartamas), and Malaysian agents search by colloquial development names rather than formal street numbers.
- **Live OpenStreetMap / Photon benchmark (`photon.komoot.io`, biased `3.139, 101.6869`):** Tested 7 real Klang Valley developments:
  - `Arcoris Mont Kiara`: matched coordinates (`3.1678, 101.6518`), missing street and postcode on top result (`Jalan Kiara`, `50480` only on secondary node).
  - `Pavilion Ceylon Hill`: matched coordinates (`3.1491, 101.7055`), missing street and postcode on top result (`Jalan Bukit Ceylon`, `50200` only on Sales Gallery).
  - `The Capers Sentul`: matched coordinates (`3.181, 101.6935`), missing street and postcode.
  - `Tropicana Gardens Kota Damansara`: failed top-rank precision (returned `Thomson Hospital Kota Damansara` #1; `Edelweiss Tropicana Gardens` was #2 with no street or postcode).
  - `Southlink Lifestyle Apartments Bangsar South`: zero results (`[]`).
  - `Verdi Eco-Dominiums Cyberjaya`: matched coordinates (`2.9188, 101.6412`), missing street and postcode.
  - `Desa ParkCity The Westside`: matched (`The Westside One`, `Jalan Residen Utama`, `52200`).
  - **Verdict:** Raw OSM/Photon fails production KL condo search (`1` complete miss, `1` wrong #1 hospital match, `4/7` missing street/postcode).
- **Recommended paid/freemium geocoder options (pending owner choice):**
  1. **Google Places API (New):** Best colloquial Klang Valley residence and new-launch coverage; USD 200/month free credit; allowed in form autocomplete without showing a map if required Google attribution is shown, provided we only persist the agent-selected address string/postcode and resolve ephemeral coordinates when generating listing copy (respecting Google Place caching restrictions).
  2. **HERE Geocoding & Search API:** Larger free tier (30k to 250k requests/month depending on plan), map-agnostic, more flexible backend terms; run a 7-condo KL accuracy check with a free key before choosing over Google Places.

### C. Highways, Schools, Universities, Malls & Medical Centers
Malaysia has no Singapore-style 1 km Primary 1 school balloting rule, and Klang Valley renters/buyers prioritize driving connectivity and expat/private-education catchments:
1. **Expressways & interchanges (curated Klang Valley dataset):** LDP, Sprint, DUKE, NKVE, Federal Highway, MEX, KESAS, AKLEH, NPE, MRR2, SUKE, SPE, DASH, PLUS.
2. **International schools & universities:** ISKL, Alice Smith, Garden International, Mont'Kiara International, Taylor's International, Sunway International, Sri KDU, Nexus, IGB, Fairview, Tenby, HELP; UM, Sunway University, Taylor's University, Monash Malaysia, APU, INTI, HELP, UCSI.
3. **SJK(C) / SK / SMK schools:** MOE/OpenDOSM `data.gov.my` directory enriched with verified coordinates.
4. **Shopping malls & private medical centers:** Suria KLCC, Pavilion KL, Pavilion Bukit Jalil, Pavilion Damansara Heights, Mid Valley Megamall, The Gardens Mall, 1 Utama, Sunway Pyramid, The Exchange TRX, Publika, Bangsar Village, IPC / The Curve, IOI City Mall; Gleneagles KL, Prince Court, Pantai KL, Sunway Medical Centre, KPJ Damansara, Thomson Hospital Kota Damansara.
5. **Property transactions reference (optional Phase 2/3 context):** JPPH / NAPIC (`napic.jpph.gov.my`) offers Open Sales Data summaries and paid `e-Data` microdata, useful for market research but not live address autocomplete.

### D. Agent Register (`LPPEH` / `BOVAEP`)
`bis.lpeph.gov.my` provides manual/QR verification for `REN`, `PEA`, `REA`, and `E(1)` firms with no official public REST API and scraping protections. Keep `REN registration` self-entered like `CEA registration` today.

### E. Live Billing, Pricing & Storefront State (Verified 2026-12-15)
- **Locked pricing decision (owner, 2026-12-15):** **No Malaysia discount.** Keep S$49 parity (**RM 149.90/month** on Apple App Store and Google Play, matching S$49 on web) because AI virtual staging COGS and margins are in USD, and SG-to-MY price arbitrage must stay closed. Casual or low-volume KL RENs use the Free plan (2 active properties, 3 trial stagings, unlimited HDR polish) plus non-expiring staging credit packs.
- **App Store Connect (`6821514302`):** Both the app and `kivilo_pro_monthly` (`6828831737`) are currently available in `SGP` only. The equalized `MYS` price already configured in ASC for `S$49/mo` is **RM 149.90/mo** (`proceeds: RM 97.16`; preserved prior tier `RM 129.90/mo`, `proceeds: RM 84.19`).
- **Google Play:** `MYS` still needs RM 149.90/mo parity configured and territory activation.
- **KL agent software benchmark:** PropNex Malaysia and IQI Global charge RM 0 monthly SaaS (commission-split agencies; BOVAEP REN tag fee ~RM 200 to RM 300/yr). PropertyGuru + iProperty Malaysia dual annual entry tier ("Start Strong / Bronze") is ~RM 359.82/mo equivalent (`RM 4,317.84/yr` incl. 8% SST), Silver ("Accelerate") ~RM 561.42/mo. At RM 149.90/mo for 100 AI staging credits plus handovers, repairs, and verified copy, Kivilo remains well under half the entry portal package.
- **Airwallex live API (`NOTTOOSWEETLABS PTE. LTD.`):**
  - `SGD` active: 16 payment method configs (including `pay_now`, `card`, `applepay`, `googlepay`, `alipaycn`, `alipayhk`, `wechatpay`).
  - `MYR` active: **8 configs** (`card`, `airi`, `applepay`, `googlepay` for `oneoff` and `recurring`).
  - `fpx`, `duitnow`, and `tng` are **not yet active** on `MYR`. Airwallex supports DuitNow QR, FPX, and Touch 'n Go for Singapore-registered merchants (settling in SGD/USD) once enabled via Airwallex account settings / account manager.

### F. Malaysia PDPA (Amendment) Act 2024/2025
- **Mandatory bilingual privacy notice (Section 7(3)):** Must be available and kept aligned in both **English and Bahasa Malaysia**.
- **Cross-border transfers (Amended Section 129):** Whitelist regime replaced by controller-owned Transfer Impact Assessments (TIAs) for offshore processors.
- **Breach notification & DPO:** 72-hour breach reporting expectation to the Commissioner; mandatory DPO appointment and registration within 21 days once crossing large-scale volume thresholds (>20,000 general or >10,000 sensitive data subjects).
- **Notice sync needed:** The EN/BM drafts in [malaysia.md](./malaysia.md) predate the Dec 2026 PlanetScale/R2/Airwallex/Marketing Studio architecture; a synchronized Dec 2026 EN + BM PDPA 2024/2025 draft matching [src/app/privacy/page.tsx](../src/app/privacy/page.tsx) (`support@kivilo.app`, S$49 / RM 149.90 parity, Amended Section 129 transfer disclosures) now sits ready for review in [malaysia-pdpa-notice-draft.md](./malaysia-pdpa-notice-draft.md), alongside a governing-law check on [src/app/terms/page.tsx](../src/app/terms/page.tsx).

## 2. Codebase Gaps & File-by-File Technical Design

### 2.1 Malaysia Landmarks Dataset & Postcode Index
- **New build script:** `scripts/build-my-landmarks-data.ts`
- **New static assets:**
  - `src/data/my-landmarks.json`: stations from Prasarana `rapid-rail-kl` (187 stops), Klang Valley KTMB Komuter stops, 6 ERL stops, curated Klang Valley expressways, international schools, universities, SJK(C) schools, shopping malls, and medical centers.
  - `src/data/my-postcodes.json`: 5-digit postcode to `{ city, state, klangValley }` lookup from Pos Malaysia Dataset Poskod / `malaysia-postcodes`.
- **Same invariant as Singapore:** Runtime copy generation uses deterministic Haversine distance against verified coordinates, never LLM memory.

### 2.2 Malaysia Nearby Resolver & Listing Copy ([sg-nearby.ts](../src/lib/sg-nearby.ts), [listing-copy.ts](../src/lib/listing-copy.ts))
- **New helper:** `src/lib/my-nearby.ts` mirroring [sg-nearby.ts](../src/lib/sg-nearby.ts) for Klang Valley coordinates, outputting:
  - Rail transit (`MRT / LRT / KTM / ERL`, e.g. `KG`, `PY`, `KJ`, `AG`, `SP`, `MR`, `BRT`, `SA`, `KB`, `KD`, `ERL`)
  - Expressway interchanges & malls / medical centers
  - International schools & universities (omitting Singapore `within 1 km` balloting checks)
- **Update [listing-copy.ts](../src/lib/listing-copy.ts):**
  - Replace the empty `MY` fallback at lines 480 to 505 with `resolveMalaysiaNearbyLandmarks`.
  - Branch the LLM prompt (`line 534`) by country: `PropertyGuru Malaysia, iProperty, EdgeProp.my, Mudah.my and WhatsApp` for `MY` instead of SG-only `99.co` and `PropNex`.
  - Extend `validateCopyAgainstFacts` (`lines 160 to 246`) so `MY` validates Malaysian transit codes (`KG`, `PY`, `KJ`, `AG`, `SP`, `MR`, `SA`, `BRT`, `KB`, `KD`, `ERL`) and station/highway/school mentions rather than only SG codes (`NS/EW/NE/CC/DT/TE/...`).
  - Keep `singaporeDayKey` UTC+8 behavior intact (`MYT` is also UTC+8).

### 2.3 Address Lookup & Property Forms
- **API & server (`src/lib/my-address-lookup.ts`, [src/app/api/v1/addresses/route.ts](../src/app/api/v1/addresses/route.ts)):**
  - Accept `?country=SG|MY` on `GET /api/v1/addresses` (default `SG` so existing mobile builds stay unchanged).
  - Route `SG` to OneMap ([address-lookup.ts](../src/lib/address-lookup.ts)) and `MY` to offline `my-postcodes.json` (when query is a 5-digit postcode) plus the chosen condo geocoder (Google Places New or HERE) for residence/street names.
- **Web ([new-property-form.tsx](../src/components/new-property-form.tsx)):**
  - Lift `country !== 'SG'` guard (`line 47`) so web agents in Malaysia get postcode/residence autocomplete too, and filter `PROPERTY_TYPES` (`lines 7 to 12`) to hide `HDB` and label `LANDED` as `Landed` (dropping `/ GCB`) when `country === 'MY'`.
- **Mobile ([new_property_screen.dart](../mobile/lib/screens/new_property_screen.dart), [new_inspection_screen.dart](../mobile/lib/screens/new_inspection_screen.dart)):**
  - Pass `country=MY` when calling `/api/v1/addresses`, autofill city/state on 5-digit postcode entry, and allow condo name search once the endpoint supports `MY`.

### 2.4 Country-Aware Listing Channels & Portal Kit ([listings.ts](../src/lib/listings.ts), [listing-blast-panel.tsx](../src/components/listing-blast-panel.tsx), [listing_blast_section.dart](../mobile/lib/screens/listing_blast_section.dart))
- Currently `LISTING_CHANNELS` hardcodes `PropertyGuru` (`agentnet.propertyguru.com.sg`), `99.co`, `PropNex`, and `EdgeProp` (`edgeprop.sg`).
- Replace with `listingChannelsForCountry(country)`:
  - `SG`: keep existing 8 entries unchanged (`propertyguru`, `99co`, `propnex`, `edgeprop`, `whatsapp`, `instagram`, `facebook`, `direct`).
  - `MY`: `propertyguru_my` (`PropertyGuru MY`, `https://agentnet.propertyguru.com.my/`), `iproperty` (`iProperty`, `https://www.iproperty.com.my/`), `edgeprop_my` (`EdgeProp MY`, `https://www.edgeprop.my/`), `mudah` (`Mudah.my`, `https://www.mudah.my/`), plus `whatsapp`, `instagram`, `facebook`, `direct`.
- Update web (`listing-blast-panel.tsx` line 212) and mobile (`listing_blast_section.dart`) helper copy so Malaysian properties reference PropertyGuru MY, iProperty, EdgeProp, Mudah.my, and WhatsApp.

### 2.5 Staging Style & Property Subtype Naming
- Keep Prisma enum value `LUXURY_GCB` unchanged in [marketing-media.ts](../src/lib/marketing-media.ts) and [marketing_asset.dart](../mobile/lib/models/marketing_asset.dart) for wire/database compatibility.
- Map UI display labels in [marketing-batch-modals.tsx](../src/components/marketing-batch-modals.tsx), [new-property-form.tsx](../src/components/new-property-form.tsx), and mobile localization (`LUXURY_GCB` -> `"Luxury Bungalow"`, `LANDED` -> `"Landed"`) when the property/agent country is `MY`.

### 2.6 Optional Klang Valley Property & Tenancy Fields (Hash-Safe)
- Additive nullable columns (never touching SG hashes in [singapore-hashes.integration.test.ts](../src/lib/singapore-hashes.integration.test.ts), where `country === 'SG'` omits new optional fields from fingerprints/snapshots):
  - `carParks` (`Int?`, 0 to 10 parking bays; standard in every KL condo listing)
  - `tenure` (`FREEHOLD | LEASEHOLD | null`) and `lotType` (`NON_BUMI | BUMI | null`)
  - KL residence subtype tags (`SERVICED_RESIDENCE`, `CONDO`, `SOHO`, `TERRACE`, `SEMI_D`, `BUNGALOW`, `TOWNHOUSE`)
  - Tenancy utility deposit field (`utilityDeposit`, supporting KL's standard 2 + 1 + 0.5 structure: 2 months security + 0.5 month TNB / Air Selangor / IWK utility deposit + 1 month advance rent) plus optional LHDN stamping reference.

### 2.7 Billing, PDPA & Acquisition
- **Airwallex ([airwallex.ts](../src/lib/airwallex.ts)):** Parameterize currency (`SGD` vs `MYR`) for web Pro and credit-pack checkout; `card`, `applepay`, and `googlepay` already work on live `MYR`, and `fpx` / `duitnow` / `tng` can be added to `AIRWALLEX_PAYMENT_METHODS` once enabled on Airwallex.
- **Legal ([privacy/page.tsx](../src/app/privacy/page.tsx), [terms/page.tsx](../src/app/terms/page.tsx)):** Add synchronized Bahasa Malaysia translation and updated English short notice reflecting current processors (PlanetScale, Cloudflare R2, Vercel, Resend, Gemini, Airwallex) and `support@kivilo.app`, and review Singapore governing-law text for Malaysian consumers.
- **Marketing (`marketing/` on `kivilo.app`):** Dedicated Malaysia landing section/guides (Malaysia rental handover checklist for 2 + 1 + 0.5 deposits, LHDN stamp duty calculator tool, Klang Valley virtual staging guide).

## 3. Phased Implementation Roadmap

1. **Phase 1: Pure Data, Copy & Portal Adaptation (Zero External Keys, Zero DB Migrations, Zero Storefront Changes)**
   - Build `scripts/build-my-landmarks-data.ts` generating `src/data/my-landmarks.json` (Prasarana `rapid-rail-kl`, KTMB Komuter, 6 ERL stations, curated Klang Valley expressways, international schools, universities, malls, hospitals) and `src/data/my-postcodes.json`.
   - Implement `src/lib/my-nearby.ts` and integrate `MY` branch + validator updates into [listing-copy.ts](../src/lib/listing-copy.ts).
   - Switch [listings.ts](../src/lib/listings.ts) to `listingChannelsForCountry(country)` and adapt `LUXURY_GCB` / `Landed` UI labels for `MY`.
   - Cover with unit tests (distance, rail code validation, MY deterministic/grounded listing copy, MY portal channels, SG output invariance).

2. **Phase 2: Klang Valley Condo Geocoding & Additive Property/Tenancy Fields**
   - Integrate the chosen geocoding provider behind `src/lib/my-address-lookup.ts`, expose `?country=MY` in `GET /api/v1/addresses`, and enable `MY` lookup on web (`NewPropertyForm`) and mobile (`NewPropertyScreen`, `NewInspectionScreen`).
   - Add additive nullable Prisma fields (`carParks`, `tenure`, `lotType`, `utilityDeposit`) with `singapore-hashes.integration.test.ts` and end-to-end `MY` integration verification.

3. **Phase 3: MYR Payments, PDPA Compliance & Malaysia Store Launch**
   - Configure RM 149.90/mo parity (matching S$49/mo) across App Store Connect (`MYS`), Google Play (`MY`), and Airwallex (`MYR` web checkout).
   - Ship synchronized English + Bahasa Malaysia PDPA notice + reviewed Terms.
   - Ship fresh native build (`1.0.4+`) if store-first onboarding/address UI ships before launch, open `MYS` in App Store Connect and `MY` in Google Play with EN/BM listings, and launch KL acquisition tools/guides on `kivilo.app`.

## 4. Open Owner Decisions (One-Way Doors)

1. **Condo geocoding provider & billing:** Enable **Google Places API (New)** (best KL condo coverage, USD 200/month credit, attribution required, no Place caching) vs registering a free **HERE Geocoding & Search** key and benchmarking the same 7 KL condos first.
2. **Airwallex Malaysia local payment methods:** Request **FPX + DuitNow QR + Touch 'n Go** activation on Airwallex now (best conversion for local MY agents), or launch `MYR` web checkout with already-active **Card / Apple Pay / Google Pay** first.
3. **PDPA & Terms sign-off:** Approve the synchronized English + Bahasa Malaysia privacy notice and storefront copy in [malaysia-pdpa-notice-draft.md](./malaysia-pdpa-notice-draft.md) and confirm governing-law wording before opening Malaysia storefronts.
