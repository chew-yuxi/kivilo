# Kivilo mobile release

The first listing is the complete inspector app, for Singapore, in English. Its bundle
and application ID is `one.kivilo.kivilo`. The web inspector remains available while
the native app is piloted. Build only against the production API (`kivilo.nottoosweetlabs.com`);
`KIVILO_FAKE_EXTRACTION` must never be set there.

## iOS & Android 1.0.4 (37) Submitted (Share to Kivilo & Xcode 27.2), 19 December 2026
Added native **Share to Kivilo** document intake across iOS and Android ([main `8cf8a2ee`](https://github.com/chew-yuxi/kivilo/commit/8cf8a2ee)), baking all recent Renewals, AI TA extraction, cloud-drive help drawer, and converged Singapore CEA Compliance Packs 1, 2, and 3 updates directly into the store binaries, and built, verified, and submitted native **1.0.4 (37)** releases for both platforms under Shorebird `1.0.4+37` (`ios: active`, `android: active`, Flutter `3.47.2`).
- **Native Share to Kivilo & Flutter Flow (`8cf8a2ee`):**
  - **iOS:** Added `CFBundleDocumentTypes` (`com.adobe.pdf`, `public.image`, `LSHandlerRank: Alternate`, `LSSupportsOpeningDocumentsInPlace: false`, `UISupportsDocumentBrowser: false`) in `mobile/ios/Runner/Info.plist`, created `mobile/ios/Runner/ShareIntakeBridge.swift` (`MethodChannel("one.kivilo.kivilo/share_intake")`, security-scoped copy to `tmp/shared_inbox/` with `Documents/Inbox/` cleanup, 12 MB / 6-file cap, 24h stale purge), and wired cold/warm URL intake in `SceneDelegate.swift` and `AppDelegate.swift`.
  - **Android:** Added `ACTION_SEND` (`application/pdf`, `image/*`), `ACTION_SEND_MULTIPLE` (`image/*`), and `ACTION_VIEW` (`content` + `application/pdf`) intent filters in `AndroidManifest.xml`, and wired `onCreate`/`onNewIntent` `content://` streaming copy into `cacheDir/shared_inbox/` with `MethodChannel("one.kivilo.kivilo/share_intake")` in `MainActivity.kt`.
  - **Flutter:** Added `ShareIntakeService` (`mobile/lib/services/share_intake.dart`, auto-cleared on sign-out), borderless `Shared with Kivilo` `KiviloDrawer` on `HomeScreen` routing shared PDFs/photos directly into `NewPropertyScreen(skipToAgreement: true, initialAgreementFiles: ...)` with immediate AI extraction, party-only account guard, and Share-to-Kivilo tip inside the cloud-drive help drawer. Verified `plutil -lint`, `flutter analyze` (`0`), and `959/959` Flutter tests (including `share_intake_test.dart` at `320x640` `1.5x` text scale).
- **iOS 1.0.4 (37) Xcode 27.2 Native Build & App Store Review Submission (`release/kivilo-ios-104-37`, `.worktrees/release-ios-104-37`):** Built with `DEVELOPER_DIR=/Users/liguro/Applications/Xcode-27.2.app/Contents/Developer` (`Xcode 27.2`, `27B52`, `iOS 27.2 SDK`) and archived [kivilo.ipa](build/release-artifacts/ios/build37/kivilo.ipa) (`32,051,329` bytes, `sha256: 5f0cb6a5a9f15fba3e2634e643f9f881e1f9659457186d65e6252854ea349b73`, `codesign --verify --deep --strict` valid, `App.framework` verified embedding `kivilo.nottoosweetlabs.com` + `Shared with Kivilo`). Validated and uploaded via `xcrun altool` with zero errors and zero `ITMS-90725` warnings (build ID `be779171-befa-405d-b397-a82da5e1e520`, `VALID`, `usesNonExemptEncryption: false`). Created ASC `appStoreVersion` `1.0.4` (`ccc2e5e5-e61e-4a9b-ba64-e8215b567ace`, `releaseType: AFTER_APPROVAL`), attached build `37`, updated `en-GB` (`f4922ee8-28bf-4a01-a960-b1adb7ede627`) and `en-US` (`7d5969af-c997-464f-a774-0f1bb42e7e0b`) `whatsNew` + review detail (`43a16f81-bc2e-4c6f-9eff-a0dd03c5475b`), and submitted via `reviewSubmission` `ceebb84a-e770-48b1-b291-d0e31bed509c` (`WAITING_FOR_REVIEW` confirmed on both submission and `1.0.4` version). Future Shorebird patches for iOS `1.0.4+37` must export `DEVELOPER_DIR=/Users/liguro/Applications/Xcode-27.2.app/Contents/Developer`.
- **Android 1.0.4 (37) Native Build & Play `production` Promotion (`release/kivilo-android-104-37`, `.worktrees/release-android-104-37`):** Archived [app-release.aab](build/release-artifacts/android/build37/app-release.aab) (`72,660,835` bytes, `sha256: eff98e0e03e5fa803cc804d6e27a4266f87f5da21177306122f7e6bb74523b5e`, `libapp.so` verified embedding `kivilo.nottoosweetlabs.com` + `Shared with Kivilo`). Uploaded and promoted to `internal` and `production` (`Kivilo 1.0.4 (37)`, `versionCodes: ["37"]`, `status: "completed"`) in Android Publisher v3 `editId 04461929664331220437` with fresh read-back saved in [play-production-track.json](store/submission/play-production-track.json).

## Rounds 3-6 Multi-Model Clean-Convergence Hardening (Claude Opus + OpenAI GPT-6.3-Astra), 18 December 2026
Shipped [main `fd98ecb3`](https://github.com/chew-yuxi/kivilo/commit/fd98ecb3) + [`25c77a08`](https://github.com/chew-yuxi/kivilo/commit/25c77a08) across PlanetScale Postgres (`20261218110000_cea_cdd_round3_immutability`, 78/78 migrations up to date), Vercel Production (`https://kivilo-a2ne5axht-chewyuxis-projects.vercel.app`), and both active `1.0.3 (36)` Shorebird builds (`0` non-Dart/asset/l10n/icon diffs) after iterative cross-model adversarial audits with **Claude Opus** and **OpenAI GPT-6.3-Astra** until **both models returned `CONVERGED (0 P0, 0 P1)`**.
- **Vercel Serverless PDF Tracing & Pack 1/2 Statutory Accuracy (`fd98ecb3`):**
  - Added `pdfkitFonts` in `next.config.ts` `outputFileTracingIncludes` for all 8 Pack 1 & Pack 2 PDF/signing routes so Vercel serverless PDF generation never hits `ENOENT`.
  - Formatted all signature/verification/upload timestamps in `Asia/Singapore` (SGT) via `formatSgtCeaDate()`, removed pre-sign fabricated initials (blank boxes until signed), added `[DRAFT]`/`[VOID]` PDF badges, prevented orphan `(b)` and `Mediation First (i)` page breaks across Forms 3 & 4, and reordered Annex A PDF to official sequence with a dedicated page-broken Appendix.
  - Enforced mandatory salesperson ID/UEN + rename ID guard, duplicate client email rejection, agent self-signing block, `expectedUpdatedAt` concurrency check on in-person signing, strict positive thousands-grouped SGD validation (`cleanPositiveMoneyAmount`), structured `{ ok, error }` remote signing Server Actions, and `recordServerError` on completion copy delivery.
  - Enforced strict `YES` answers + occupier cross-checks on Pack 2 signing (`signRentalChecklist` & `signRentalChecklistOwn`), froze `CeaRentalChecklist.frozenSnapshot` into the hash & remote signer resolution, locked tenancy date/party edits while CEA forms are awaiting signature or completed, and computed authoritative `canRecall` on `serializeRentalChecklist()`.
- **Pack 3 CDD/UCPDD, Screening & Lifecycle (`fd98ecb3`):**
  - Invalidated higher-risk approvals & Form D `eaReview` on every reassessment (`assessmentRevision`), enforced `expectedAssessmentRevision` / `expectedSubmissionSeq` concurrency guards on approval and `POST /api/v1/cdd/[id]/ongoing-review`, blocked erasing `RISK_NOT_APPROVED` refusals via downgrade, invalidated pending personal approvals on agency moves, and froze `declaringResSnapshot` + `completionSnapshot` (including all `actorNames`) + canonical `CddCase.pdfPath`.
  - Validated strict 29 red-flag keys (`rf_1`..`rf_29`), preserved `redFlags` on partial reassessment, reconciled declared/BO PEPs, unified canonical `ENTITY_TYPES` / `SELECTABLE_ENTITY_TYPES`, enforced 2-decimal BO ownership & Singapore civil dates, stored BO `ordinal`/`address`/`occupation`/`submissionSeq`, bound tenancy-linked `startDeal()` to the actual landlord/tenant, enforced dual-`CLIENT` guard under tenancy lock, auto-linked renewal CDD lineage from `tenancy.renewedFromId` (enabling Form D + fresh `skipCache: true` Dilisense screening), upgraded Dilisense to documented `includes=dilisense_pep` + strict truncation rejection + nested cache validation, parsed UN `NAME_ORIGINAL_SCRIPT`, fixed `overallReady` on escalated/pending CDD, and matched `verifiedParties` by role + `clientId`.
- **Web & Mobile Parity (`fd98ecb3`, `25c77a08`):** Built full 29 Red Flags (with 1-tap `Mark all 29 indicators: No`) + Form C/U6 ECDD + Form D Ongoing Review in Mobile `CddRiskScreen` (using MaterialIcons-safe `ChoiceChip`), fixed Mobile `Start a deal` `agencyId` + explicit `personal: true`, added explicit `Approve` / `Do not approve` + RES alignment + revision concurrency to Mobile & Web approval drawers, added `representedRole` & `counterpartyUnrepresented` (persisted in drafts) on `NewInspectionScreen`, added Pack 1 `leaseRecord` + dynamic `additionalTermsDate` + `initialsText` confirmation, added Pack 2 Verification Portal picker + `PopScope`, added non-destructive Malaysia/Singapore TA country-switch banners, and added Web `"Renew lease"` CTA + `?goal=renewal` redirect + `CHECK_IN` starter rooms.
- **Verified:** `pnpm typecheck`, `pnpm lint` (`0`), `97/97` Vitest unit suites, `54/54` Postgres integration tests, `pnpm build`, `flutter analyze` (`0`), `957/957` Flutter tests, all 8 statutory PDFs pixel-inspected, Claude Opus `CONVERGED (0 P0, 0 P1)`, OpenAI GPT-6.3-Astra `CONVERGED (0 P0, 0 P1)`.
- **Stable patches (`100.0%`, 0 asset diffs, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#39` (`release/kivilo-android-103-36` `92b59721`); iOS `1.0.3+36` patch `#40` (`release/kivilo-ios-103-36` `f5714ff1`, Xcode 27.2).

## Round 2 CEA Compliance, CDD Screening Lifecycle & PDF Hardening, 18 December 2026
Shipped [main `fba83731`](https://github.com/chew-yuxi/kivilo/commit/fba83731) across PlanetScale Postgres (`20261218100000_cdd_bo_archived_at`, 77/77 migrations up to date), Vercel Production (`https://kivilo-px8p6flpw-chewyuxis-projects.vercel.app`), and both active `1.0.3 (36)` Shorebird builds (`0` non-Dart/asset/l10n/icon diffs) after a Round 2 3-angle adversarial audit (pixel-level rasterized PDF audit, Security/Lifecycle red-team, and E2E Mobile/Web UX contract audit).
- **Backend, Statutory PDFs & Security (`fba83731`):**
  - **Immutable Completed PDFs (P0):** Prevented draft/awaiting PDF previews on Pack 1 agreements and Pack 2 checklists from persisting `pdfPath` onto DB rows (draft previews now queue 3-hour `StoragePurge` tombstones), and cleared `pdfPath: null` on all draft edits and signing transitions so completed copies always reflect final signatures.
  - **Rendered Statutory PDF Fidelity (P0/P1):** Fixed Form 3/4/7/8 Clause 6(a) GST checkbox clipping with crisp SVG checkmarks and vertical alignment, added both-party initials (`[client / agent]`) on struck-through `*` choices, tightened Schedule 1 so all 14 notes fit cleanly on Page 6 (exact 8-page Form 7 with Pink Sheet), spaced Annex A Occupier Verification Summary columns, and added clean page breaks before CDD Form B/U5.
  - **Post-Correction CDD Screening & BO Lifecycle (P0/P1):** Enforced `ranAt >= particulars.submittedAt` across all screening/completion/PDF reads, added `CddBeneficialOwner.archivedAt` stamped on `requestCorrection()` so stale corporate BOs can never resurface on Individual resubmissions, and returned `canApproveHighRisk` / `isSoleProprietor` on `caseForAgent()`.
  - **Storage, Lifecycle, Rate-Limiting & Security:** Eliminated Pack 2 staging-to-immutable TOCTOU by checking `captureInfo` pre-download and writing verified bytes directly via `uploadBytes`, added staging/rollback `StoragePurge` tombstones and CEA `inUse()` guards, added `Cache-Control: private, no-store` on `/sign/cea/[id]/pdf` and `/sign/checklist/[id]/pdf`, added Pack 1/2 send cooldowns (2 min same round, 8/24h cap), preserved 5-year CEA/CDD names/branding/tenancy links across account deletion, fixed AB-BA lock order in `assignTenancy()`, expanded `redactSecrets()` for R2 SigV4 URLs + Singapore NRIC/FIN + API keys, closed Free-plan parallel/AGENT-role property quota bypasses, made `DilisenseCache` upserts atomic/non-fatal, and added `trashedAt: null` guards on client CDD routes.
  - **Verified:** `pnpm typecheck`, `pnpm lint` (`0`), `97/97` Vitest unit suites, `62/62` targeted integration tests against real Postgres, `pnpm build`, and pixel-inspected re-rendered Form 7, Annex A, and CDD PDFs.
- **Web & Mobile UX (`fba83731`):** Fixed Mobile `CddCase` multi-subject screening (`latestRunsBySubject` across Entity + all Beneficial Owners), corporate `ENTITY` particulars & BO ID sighting, mandatory `HIGHER` risk approval gating before Complete, Malaysia renewal TA scan auto-switching country in `NewPropertyScreen`, dismissing stale `"Renewal due"` cards after `ONGOING` renewals, Pack 1 saved-ID reuse guards when switching roles/renaming clients, blank rent `'0'` prefill guard, and Web Pack 1 in-person signer auto-advancement + Pack 2 RES signature blocking + Pack 3 status gating & completion. Verified `flutter analyze` (`0`), `944/944` Flutter tests, and `ADDED_IN_PATCH_ICONS: []`.
- **Stable patches (`100.0%`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#37` (`release/kivilo-android-103-36` `91bb9b83`); iOS `1.0.3+36` patch `#38` (`release/kivilo-ios-103-36` `ad275057`, Xcode 27.2).

## Explicit Renewals & Singapore CEA Compliance Packs 1, 2, and 3, 18 December 2026
Shipped [main `939c2507`](https://github.com/chew-yuxi/kivilo/commit/939c2507) across PlanetScale Postgres (`20261218080000_cea_forms_and_compliance`), Vercel Production (`dpl_61npPZHvQXFRV47jPZaToYG1ny8z`, `KIVILO_CLIENT_CHECKS_ENABLED=true`, live UN 1,008 + SG TSOFA 33 sanctions lists verified), and both active `1.0.3 (36)` Shorebird builds (`0` non-Dart/asset/l10n/icon diffs, hardened across a 3-angle blind adversarial audit: Singapore CEA legal/statutory word-for-word verification, Security/Auth/Locks, and Mobile/Web UX + API contract).
- **Backend, Statutory PDFs & Public OTP Signing (`939c2507`):**
  - **Pack 1 (CEA Prescribed Estate Agency Agreements Forms 3, 4, 7, 8):** Verbatim statutory clauses, Schedule 1 notes `(1)` to `(14)`, Schedule 2 duties `(a)` to `(k)`, exact UTC 3-calendar-month exclusivity cap on Forms 7 & 8, struck-through unselected `*` choices with initialing, pink-tinted `#FCE7F3` overflow sheet for Additional Terms, up to 4 clients + optional interpreters, AES-256-GCM encrypted ID numbers, immediate signed PDF copy email on completion, and public OTP signing + client PDF download at `/sign/cea/[agreementId]`.
  - **Pack 2 (CEA Annex A Occupier & Pass Verification Checklist, Women's Charter 1961 & Immigration Act 1959):** Lazy write creation, structured Occupier Roster, 6 verbatim Annex A checks, Footnote 2 (Digital LTPs from 27 Feb 2023), Important Notes 1 to 4 (PDPA Section 24), private R2 staging-to-immutable proof uploads with magic-byte + SHA-256 binding, durable `StoragePurge`, strict `DRAFT` freeze + recall + immutable signatures, ICA/FileSG/SGWorkPass verification links, and public OTP acknowledgement + client PDF download at `/sign/checklist/[checklistId]`.
  - **Pack 3 (CEA PMLPFTF 30 June 2025 CDD & UCPDD + 24-hour Dilisense Cache):** Unpaused client checks (`KIVILO_CLIENT_CHECKS_ENABLED=true`), added 24-hour normalized `(name, dob)` `DilisenseCache` (0 extra HTTP calls within 24h; fresh live screening on annual renewals and explicit `rescreen`), added `partyRelation` (`CLIENT` / `UNREPRESENTED_COUNTERPARTY`), Form A1/U1 `occupation` + `actingCapacity` + verbatim 2-paragraph Acknowledgement + signature, Form A2/U2 corporate + Beneficial Owners screening, Form B/U5 6-question Section 1 + all 29 red flags + SONAR link, Form C/U6 Enhanced CDD with mandatory designated-officer approval gate (`POST /api/v1/cdd/[id]/approve`), and Form D ongoing/renewal review.
  - **Explicit Renewals:** Added `isRenewal` on `Tenancy` and `mode: 'ONGOING' | 'CHECK_IN'` on `createRenewal` so Singapore renewals open the CEA Compliance Pack without forcing a new check-in inspection.
  - **Verified:** `pnpm typecheck`, `pnpm lint` (`0` warnings), `94/94` Vitest unit suites (including `37/37` CEA statutory & PDF tests and `62/62` CDD/screening tests), `20/20` CDD + `18/18` agency + `31/31` property integration tests against real Postgres, `pnpm build`, and live Vercel Production probes.
- **Web & Mobile UX (`939c2507`):** Added explicit `Renew a tenancy` goal card, 2-option renewal mode selector (SG vs MY aware), `/properties/[id]/cea` web workspace, and borderless OLED Dark & Light `CeaComplianceScreen` + `CeaAgreementEditorScreen` + `CeaChecklistScreen` + upgraded `CddCaseScreen`. Verified `flutter analyze` (`0`), `938/938` Flutter tests (including `320x640` at `1.5x` Dark & Light zero overflow), `ADDED_IN_PATCH: []` Material icons, and pixel-inspected proof board (`docs/ux/kivilo-cea-compliance-20261218.png`).
- **Stable patches (`100.0%`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#35` (`release/kivilo-android-103-36` `53510bf3`); iOS `1.0.3+36` patch `#36` (`release/kivilo-ios-103-36` `a69e5044`, Xcode 27.2).

## Cloud-Drive Upload Help Drawer & Renewal Copy Polish, 18 December 2026
Shipped [main `6d78f1a5`](https://github.com/chew-yuxi/kivilo/commit/6d78f1a5) (on top of `2fff44b0`) across Vercel Production and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs).
- **UX polish (`new_property_screen.dart`, `new-property-form.tsx`):** Added `Renewals` to the `Track an active tenancy` subtitle, added a quiet 1-line cloud-drive note (`Works with iCloud, OneDrive, Google Drive and Dropbox.`) under `Upload PDF`, and added a `Can't find OneDrive or Google Drive?` link opening a borderless 3-step `KiviloDrawer` (platform-accurate for iOS and Android) with a 1-tap `Open Files now` CTA launching the Files picker directly. Verified `flutter analyze` (`0`), `17/17` `new_property_screen_test.dart` (including `320x640` at `1.5x` text scale), and OLED Dark & Light proof board (`docs/ux/kivilo-cloud-drive-help-20261218.png`).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#33` (`release/kivilo-android-103-36` `5a50897b`); iOS `1.0.3+36` patch `#34` (`release/kivilo-ios-103-36` `5fc67ac2`, Xcode 27.2).

## Track A: Intent-First Creation, Opt-In AI Tenancy Agreement Auto-Fill & Chained Marketing Credit Gate, 18 December 2026
Shipped [main `5f1f6656`](https://github.com/chew-yuxi/kivilo/commit/5f1f6656) across Vercel Production (`dpl_5NrkBprqVBFdujZfwzhLBMje4B6x`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`) and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs, hardened across a 3-angle blind adversarial audit).
- **Backend & Web (`5f1f6656`):** Added `POST /api/v1/agreements/extract` (`maxDuration = 60`, `src/lib/agreement-ai-extract.ts`) using `gemini-3.5-flash` with strict Zod validation, `thought: true` part filtering, `Content-Length`/file-count/sequential 4 MB DoS guards, strict PDF BOM/whitespace and HEIC ISO BMFF `ftyp` box-size sniffing, agent-only & account-deletion checks, SG/MY postal-code and currency reconciliation, control-char/BiDi stripping, and up to 4 amber "Heads up" clause flags (`19/19` unit tests). Updated `/privacy` (main + EN/BM `#malaysia-pdpa`, `Last updated 17 December 2026`) disclosing transient AI TA scanning while keeping signed condition reports AI-free. Upgraded web `NewPropertyForm`, `NewInspectionForm`, `NewTenancyCard`, `MarketingStudio`, `MarketingBatchModals`, and `BillingPanel` with intent-first setup, `sessionStorage` TA handoff (`src/lib/agreement-handoff.ts`), `?promptUpload=1` chaining, Team `?agencyId` billing links (`#pro-plan`), new-tab modal upgrades + `Refresh credits`, and React StrictMode/closure fixes. Verified `pnpm typecheck`, `pnpm lint` (`0` warnings), `88/88` Vitest, `pnpm build`, and live Vercel probes (`200` `/privacy` & `/api/v1/app-config`, `401` `POST /api/v1/agreements/extract`).
- **Mobile (`86c2c6c4` iOS, `60c2f344` Android):** Reordered `NewPropertyScreen` to intent-first ("What are you doing today?"), fixed Malaysia mobile Google Places autocomplete (`country=MY`), added TA upload (PDF or up to 6 compressed photos, 4 MB check, cancelable `CancelToken`, stale-field reset on Replace file/goal switch, cross-country warning, human-readable dates/currency, amber Heads-up flags, and all-clear confirmation), pre-filled `NewInspectionScreen`/`NewTenancyScreen`/`MoveOutScreen` with honest multi-page TA handling and date-picker clamp, chained `MarketingPhotosScreen(promptUploadOnOpen: true)` with a focused borderless photo launch card, upgraded `BatchStagingComposerScreen` with a compact shortfall footer (preserving labeled photo tiles above the fold), Team-aware inline `Upgrade to Pro` without losing uploads, `Keep originals only (free)` failure protection, and `PopScope` upload protection (also bundling `cd4c1a23` empty-cache fix). Verified `flutter analyze` (`0` issues), `918/918` Flutter tests on `main`, `0` protected-path/icon-glyph/Apple 3.1.1 diffs, and OLED Dark & Light proof board (`docs/ux/kivilo-track-a-20261217.png`).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#31` (`release/kivilo-android-103-36` `60c2f344`, `0` native/asset diffs); iOS `1.0.3+36` patch `#32` (`release/kivilo-ios-103-36` `86c2c6c4`, Xcode 27.2, known Runner/host dylib noise only).

## Full-Width Adjust Pin Precision, WhatsApp OG Previews & Borderless Secondary Screens, 15 December 2026
Shipped [main `befeea89`](https://github.com/chew-yuxi/kivilo/commit/befeea89) across Vercel Production (`dpl_Hc9YABLX5iY5KXnuno8dVhPmrgzb`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`) and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs).
- **Adjust Pin Precision & WhatsApp OG (`befeea89`):** Upgraded `Adjust this look` preview on mobile (`photo_studio_editor_screen.dart`) and web (`marketing-studio.tsx`) to a full-width `16:10` interactive pin canvas (>2x touch target) with an instant `Original` / `Staged` flip pill preserving pinned coordinates. Added shared `buildListingShareMetadata` in `src/lib/listings.ts` wired into `/l/[slug]/page.tsx` and `/l/cb/[token]/page.tsx` for rich WhatsApp/social cards (`summary_large_image`, SG/MY price formatting, hero image or floor-plan fallback) with strict zero-leakage guarantees on `/l/cb/[token]`. Verified `pnpm typecheck`, `pnpm lint` (`0` warnings), `87/87` Vitest (`576/576`), `pnpm build`, and live Vercel probes (`200` `/login` & `/api/v1/app-config`, `404` `/l/invalid-probe` & `/l/cb/invalid-probe`).
- **Secondary Mobile Screens (`1109b6f0` iOS, `7ebeb894` Android):** Polished `MaintenanceHubScreen`, `MaintenanceCaseScreen`, `SupportingDocumentsScreen`, `PropertySettingsScreen`, and `TeamScreen`: replaced the Light-mode footer elevation seam with a hairline `DecoratedBox`, grouped rows into borderless OLED Dark (`#141416`) / Light (`#F5F5F7`) cards with quiet inset dividers, replaced harsh disabled red outlines with tonal surfaces, and added `tabularFigures` across counts/dates/costs (`0` overflow at `320px` + `1.5x` text scale). Verified `flutter analyze` (`0` issues), `893/893` Flutter tests on `main`, `107/107` targeted tests per release branch, and proof boards (`docs/ux/kivilo-adjust-precision-20261215.png`, `docs/ux/kivilo-secondary-screens-ux-20261215.png`).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#29` (`919603`, `release/kivilo-android-103-36` `7ebeb894`, `0` native/asset diffs); iOS `1.0.3+36` patch `#30` (`919605`, `release/kivilo-ios-103-36` `1109b6f0`, Xcode 27.2, known Runner/host dylib noise only).

## Virtual Staging Refinement v2 (Tap-to-Pin Focus, Toggle Chips & Slim 2-Row Dock), 15 December 2026
Shipped [main `2d6bdf16`](https://github.com/chew-yuxi/kivilo/commit/2d6bdf16) across Vercel Production (`dpl_9T2d69tZCExC5HCybMWuYPmaUqjc`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`) and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs).
- **Backend & Web (`2d6bdf16`):** Added optional `focusPoint: { x, y }` (`0..1`) to `POST /api/v1/properties/[id]/marketing/[assetId]/stage`, server-side `renderFocusPointGuide` (`sharp` SVG magenta target ring overlay passed as labeled IMAGE 3 location guide alongside clean Original IMAGE 1 and Staged IMAGE 2, explicitly forbidding marker artifacts in output), and spatial quadrant prompt anchoring (`src/lib/marketing-media.ts`). Upgraded Web Adjust modal (`src/components/marketing-studio.tsx`) with side-by-side Original + tappable Staged preview, toggle quick-fix chips, clean optional note input, 1-row segmented Standard / HD 2K toggle, and single credit caption. Verified `pnpm typecheck`, `pnpm lint` (`0` warnings), `87/87` Vitest (`574/574`), `pnpm build`, and live Vercel probes (`200` `/login` & `/api/v1/app-config`, `401` on `POST /api/v1/properties/probe/marketing/probe/stage`).
- **Mobile (`d9e4131e` iOS, `de782804` Android):** Upgraded `PhotoStudioEditorScreen` (`mobile/lib/screens/photo_studio_editor_screen.dart`, `mobile/lib/services/api.dart`) with side-by-side Original + tappable Staged preview (`Spot pinned` + `Clear`), toggleable quick-fix chips with pink checkmarks, clean inside-hint optional `TextField`, 1-row segmented quality toggle, single quiet credit line, slim 2-row darkroom dock (`[Adjust]` + `[Stage room]`), and numbered repeat style labels (`Modern condo 2`). Verified `flutter analyze` (`0` issues), `893/893` Flutter tests on `main`, `42/42` `marketing_studio_test.dart` tests per release branch, and matched before/after proof (`docs/ux/kivilo-staging-adjust-v2-20261215.png`).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#27` (`919349`, `release/kivilo-android-103-36` `de782804`, `0` native/asset diffs); iOS `1.0.3+36` patch `#28` (`919367`, `release/kivilo-ios-103-36` `d9e4131e`, Xcode 27.2, known Runner/host dylib noise only).

## Dual-Image Virtual Staging Refinement (Adjust This Look), 15 December 2026
Shipped [main `5abac568`](https://github.com/chew-yuxi/kivilo/commit/5abac568) across Vercel Production (`dpl_C6Hq5cCUWFQbwDkxXsFctRjoZRbw`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`) and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs).
- **Backend & Web (`5abac568`):** Extended `POST /api/v1/properties/[id]/marketing/[assetId]/stage` with optional `adjustmentNote` (`3` to `400` chars) so refining a staged look passes both Image 1 (original untouched room photo as architectural ground truth) and Image 2 (current staged look to preserve) to Gemini (`1` credit Standard / `2` credits Studio HD), verifies architecture against Image 1 via `verifyStagingArchitectureWithGemini`, commits `STAGE_ADJUST_COMMIT` (auto-refunded on failure), and saves the refined image as a new look beside the previous version. Added Web `Adjust` / `Adjust this look` modal with 4 quick-fix presets and quality toggle (`src/components/marketing-studio.tsx`). Verified `pnpm typecheck`, `pnpm lint` (`0` warnings), `87/87` Vitest (`573/573`), `pnpm build`, and live Vercel HTTP checks (`200` `/login` & `/api/v1/app-config`, `401` on `POST /api/v1/properties/probe/marketing/probe/stage`).
- **Mobile (`d8873a19` iOS, `edf00c5c` Android):** Added `Adjust this look` stadium pill in `PhotoStudioEditorScreen` darkroom dock when viewing a staged look, opening a borderless dark/light `KiviloDrawer` with quick-fix chips, freeform note input, and Standard / HD (2K) cards (`mobile/lib/services/api.dart`, `mobile/lib/screens/photo_studio_editor_screen.dart`). Verified `flutter analyze` (`0` issues), `893/893` Flutter tests on `main`, `42/42` `marketing_studio_test.dart` tests per release branch, and visual proof (`docs/ux/kivilo-staging-adjust-20261215.png`).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#25` (`919233`, `release/kivilo-android-103-36` `edf00c5c`, `0` native/asset diffs); iOS `1.0.3+36` patch `#26` (`919251`, `release/kivilo-ios-103-36` `d8873a19`, Xcode 27.2, known Runner/host dylib noise only).

## Malaysia Phase 1-2A/3, Marketing UI/UX Polish, Listing Tab Split & Co-broke Links, 15 December 2026
Shipped [main `28c36314`](https://github.com/chew-yuxi/kivilo/commit/28c36314) (and [`a6f857cd`](https://github.com/chew-yuxi/kivilo/commit/a6f857cd)) across Vercel Production (`https://kivilo-hzr17vjp7-chewyuxis-projects.vercel.app`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`), Cloudflare (`kivilo.app` version `1130c1e4-2e42-49d6-945f-4a939bf41b66`, `58/58` static pages), and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs).
- **Backend, Web & Marketing:** Added Malaysia/KL Phase 1-2A/3 (`my-postcodes.json`, `my-landmarks.json`, `my-nearby.ts`, `my-address-lookup.ts`, MYR S$49 / RM 149.90 Airwallex parity billing, LHDN Finance Act 2024 Item 49(a) `/tools/malaysia-stamp-duty-calculator`, `/guides/malaysia-rental-handover-checklist-guide`, `kivilo.app` UI/UX upgrades); dropped `PropNex` from active listing channels; split `Share links` vs URL-free, contact-free `Portal copy kit` (`trackedUrl: null` on PropertyGuru SG/MY, 99.co, EdgeProp SG/MY, iProperty, Mudah.my); added deterministic AES-256-GCM zero-migration unbranded co-broke pages (`/l/cb/[token]`, `noindex`, plus `POST /api/public/listings/cb/[token]/events`) stripping `slug`, agent identity, and contact controls. Live verified on both `my.kivilo.app` and `kivilo.nottoosweetlabs.com` (`200` `/login` & `/api/v1/app-config`, `404` `/l/cb/invalid-probe`, `401` `/api/v1/addresses?q=50480&country=MY`, `200` `/api/public/listings/cb/invalid-probe/events`) and on `kivilo.app` (`200` across `/`, `/virtual-staging`, `/tools`, `/tools/malaysia-stamp-duty-calculator`, `/guides/malaysia-rental-handover-checklist-guide`).
- **Mobile (`e8172cec` iOS, `9cf032bb` Android):** Shipped borderless OLED Dark (`#141416`) and Light (`#F5F5F7`) Marketing UI/UX polish across `StudioScreen`, `MarketingPhotosScreen` (quiet status + `Save all` row, secondary actions in `...` menu), `ListingBlastSection` (borderless top card + original 4 rounded Analytics stat tiles), and `BatchStagingComposerScreen`, Malaysia copy/style labels, renamed tab 2 from `Listing & blast` to `Listing`, split `Share links` vs `Portal copy kit` (`Copy clean text`, no `Copy link` on portals), and added 1-tap `Copy co-broke link (unbranded)`. Verified `flutter analyze` (`0` issues), `892/892` Flutter tests on `main`, and `78/78` targeted tests on both release branches.
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** Android `1.0.3+36` patch `#23` (`918978`, `release/kivilo-android-103-36` `9cf032bb`, `0` native/asset diffs); iOS `1.0.3+36` patch `#24` (`918994`, `release/kivilo-ios-103-36` `e8172cec`, Xcode 27.2, `Runner` linker + host `libSystem.B.dylib` noise only).

## Auto-Stacking Long Drawer CTAs & Stadium-Pill Staging Actions, 13 December 2026
Shipped [main `789dca48`](https://github.com/chew-yuxi/kivilo/commit/789dca48) to both active `1.0.3 (36)` Shorebird builds (zero web/DB changes, zero non-Dart/asset diffs).
- **Auto-stacking drawer actions (`kivilo_components.dart`):** `KiviloButtonRow` now measures button labels via `TextPainter` against half-width and automatically stacks full-width whenever any sibling label would wrap (such as dynamic credit CTAs like `Regenerate (+1 credit)` or `Regenerate Scandinavian (2 credits)` and longer Thai labels), placing the primary `FilledButton` on top and `Cancel` below in `KiviloDrawer`, while short pairs like `Cancel` + `Delete` remain equal-width 50/50 side by side.
- **Stadium-pill staging actions (`photo_studio_editor_screen.dart`, `batch_staging_composer_screen.dart`):** Replaced the square `_StudioDockTool` tiles on `PhotoStudioEditorScreen` with a 3-up equal-width row of stadium pills (`Lighting`, `Export`, `Delete`) above a full-width dark-rose stadium pill primary CTA (`Stage room` with inline `Unlimited` / `N left` pill badge), and switched `_StylePillButton` on `BatchStagingComposerScreen` from `BorderRadius.circular(12)` to `StadiumBorder`. Verified `flutter analyze` (`0` issues) and `891/891` Flutter tests (`kivilo_button_row_test.dart` updated for both side-by-side and auto-stacked dynamic credit CTAs).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** iOS `1.0.3+36` patch `#21` (`910317`, `release/kivilo-ios-103-36` `3c4367b6`, Xcode 27.2); Android `1.0.3+36` patch `#22` (`910321`, `release/kivilo-android-103-36` `4f01ecfb`).

## Side-by-Side Button Width & Mobile Overflow Rollout, 13 December 2026
Shipped [main `051b1f55`](https://github.com/chew-yuxi/kivilo/commit/051b1f55) across Vercel Production (`https://kivilo-axrl84cn8-chewyuxis-projects.vercel.app`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`), Cloudflare (`kivilo.app` version `95847356-296c-49bf-ba9a-2306069862e4`), and both active `1.0.3 (36)` Shorebird builds (zero DB migrations, zero non-Dart/asset diffs).
- **Mobile (`051b1f55`):** Added reusable `KiviloButtonRow` (`IntrinsicHeight` + `Row(crossAxisAlignment: CrossAxisAlignment.stretch)` + equal-width `Expanded` + compact `horizontal: 12` button padding + automatic stacking on narrow widths / large text scales); removed `KiviloDrawer`'s unequal 40/60 button split in favor of equal-width, equal-height pairs; replaced raw `AlertDialog`s in `FindingEditorScreen` with `KiviloDrawer`; fixed unequal widths, colliding pills, and ragged `Wrap`s across 17 screens (`MarketingPhotosScreen`, `FindingEditorScreen`, `ListingBlastSection`, `AddendaScreen`, `ResponsibilityCard`, `RoomScreen`, `SupportingDocumentsScreen`, `ReportScreen`, `MoveOutScreen`, `PropertyScreen`, `InspectionScreen`, `BatchStagingReviewScreen`, `MaintenanceCaseScreen`, `PhotoMarkScreen`, `PropertiesScreen`, `PhotoStudioEditorScreen`, `BatchStagingComposerScreen`). Verified `flutter analyze` (`0` issues) and `891/891` Flutter tests (including 4 new widget tests in `mobile/test/kivilo_button_row_test.dart`).
- **Web & Marketing (`051b1f55`):** Fixed 34 mobile-viewport (`360px` to `390px`) side-by-side button overflow, touching-border, and unequal-width issues across 31 web files (batch modals, photo markup/viewer bars, empty-room review footer, addenda/team action groups, support chat composer, inspection header, global app header, share/signing/billing/studio/properties action rows) and 4 marketing CSS defects (`/virtual-staging` primary CTA `white-space: nowrap` clipping, landing hero mobile CTA equal-width stack, walkthrough `.markTools` 3-up fit, staging showcase `.presetButtons` equal height). Verified `pnpm typecheck`, `pnpm lint` (`0` warnings), `84/84` Vitest (`551/551`), `pnpm build`, and `pnpm marketing:build` (`55/55`).
- **Stable patches (`100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com`):** iOS `1.0.3+36` patch `#19` (`910248`, `release/kivilo-ios-103-36` `13182ab6`, Xcode 27.2); Android `1.0.3+36` patch `#20` (`910258`, `release/kivilo-android-103-36` `495769b1`).

## Google Play 1.0.3 (36) Public Rollout & Minimum Build Floor (1.0.3), 13 December 2026
Published all 8 pending Google Play Managed Publishing changes (`Kivilo 1.0.3 (36)` full production rollout plus the updated `Kivilo: Handover & AI Staging` listing, descriptions, icon, screenshots, feature graphic, and video) and verified `"1.0.3"` live on both SG and US Google Play storefronts (iOS `1.0.3 (36)` was already live on App Store SG since 11 December 2026).
- **Production `app-config` (`https://kivilo-dzlnb69g2-chewyuxis-projects.vercel.app`, verified on `my.kivilo.app` and `kivilo.nottoosweetlabs.com`):**
  - iOS: `KIVILO_MIN_BUILD_IOS=36` (`1.0.3`), `KIVILO_LATEST_BUILD_IOS=36` (`1.0.3`)
  - Android: `KIVILO_MIN_BUILD_ANDROID=36` (`1.0.3`), `KIVILO_LATEST_BUILD_ANDROID=36` (`1.0.3`)
- **Effect:** All pre-`1.0.3` builds (`1.0.0`, `1.0.1`, and `1.0.2`: iOS `26`/`31`/`34` and Android `25`/`31`/`35`) are now retired behind the hard update wall and directed to App Store / Google Play for `1.0.3 (36)`. Future Shorebird OTA rollouts only need to target the 2 active `1.0.3 (36)` release builds (`release/kivilo-ios-103-36` and `release/kivilo-android-103-36`).

## Staging Window-Hallucination Fix & App-Wide Typography Lift, 13 December 2026
Shipped [main `c1bde798`](https://github.com/chew-yuxi/kivilo/commit/c1bde798) and [main `612848d6`](https://github.com/chew-yuxi/kivilo/commit/612848d6) across Vercel Production (`https://kivilo-6k9dmona5-chewyuxis-projects.vercel.app`, `my.kivilo.app` and `kivilo.nottoosweetlabs.com`) and all seven active Shorebird builds (zero DB migrations).
- **Backend & Web:** Raised `verifyStagingArchitectureWithGemini` `maxOutputTokens` from `220` to `2048` (`512` on `detectRoomClassificationFromImage`) so Gemini 3.5 thinking tokens no longer truncate JSON and silently fail open; added explicit `originalWindowCount`, `stagedWindowCount`, and `noAddedWindows` wall-by-wall checks plus a `2b. SOLID WALL LOCK (NEVER INVENT WINDOWS)` prompt rule covering occluded walls behind removed people/furniture (live-verified catching a hallucinated right-wall window). Raised web generated listing descriptions to `15px` (`campaign-copy-kickoff.tsx`, `listing-public-view.tsx`) and lifted `9px`/`10px`/`11px` labels/pills to `11px`/`12px` (`listing-blast-panel.tsx`, `marketing-batch-modals.tsx`). Verified `pnpm typecheck`, `pnpm lint`, `84/84` Vitest, and `pnpm build`.
- **Mobile (`c1bde798`, `612848d6`):** Raised theme `bodySmall` and `listTileTheme.subtitleTextStyle` from `12px` to `13px` (`height: 1.4`) and `labelSmall` from `11px` to `12px` across Light and Dark; bumped generated listing description preview in `CampaignCopyKickoffDrawer` from `12px` to `16px` (`bodyLarge`, borderless Phantom card) and MRT/schools to `14px`; eliminated all `8px`/`9px` text and raised `10px`/`11px` readable labels across `PhotoStudioEditorScreen`, `BatchStagingComposerScreen`, `BatchStagingReviewScreen`, `MarketingPhotosScreen`, `SignInScreen`, and `ReportScreen`; tightened `MarketingWalkthroughSheet` spacing for `844px` screens. Verified `flutter analyze` (`0` issues), `887/887` Flutter tests on `main`, and `52/52` targeted tests + `0` non-Dart diffs on each release branch.
- **Stable patches, `100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#93` (`909997`, `release/kivilo-next-android31` `3bed98d4`); iOS `1.0.1+31` patch `#94` (`910014`, `release/kivilo-next-ios31` `ef3ecb7c`); iOS `1.0.0+26` patch `#60` (`910028`, `release/kivilo-next-ios26` `1134318f`); iOS `1.0.2+34` patch `#13` (`910043`, `release/kivilo-ios-102-34` `d552082b`); Android `1.0.2+35` patch `#12` (`910046`, `release/kivilo-android-102-35` `afda98b3`); iOS `1.0.3+36` patch `#17` (`910056`, `release/kivilo-ios-103-36` `1a2af2ba`, Xcode 27.2); Android `1.0.3+36` patch `#18` (`910060`, `release/kivilo-android-103-36` `ffd448b5`).

## Mobile Visual Polish & Phantom-Esque Borderless OLED/Light Rollout, 13 December 2026
Shipped [main `9d88bae8`](https://github.com/chew-yuxi/kivilo/commit/9d88bae8) and [main `39039d1a`](https://github.com/chew-yuxi/kivilo/commit/39039d1a) across all seven active Shorebird builds after multi-pass real-font headless Flutter pixel audits (Dark, Light, `390x844`, and `320x700` Thai) and independent blind before/after critiques (Phantom borderless restraint 5.5 -> 9.3, overall Mobile UI/UX 6.5 -> 9.1, zero actionable defects remaining; zero web/DB changes).
- **Polish & Verification (`9d88bae8`, `39039d1a`):** Verified on `main`: `flutter analyze` (`0` issues), `flutter test` (`887/887`), `0` `pubspec.*`/`ios/`/`android/` diffs, `0` new Material icon glyphs. Raised Light `inkSecondary` to `#64646D` (`5.11:1` WCAG AA on `#EFEFF3` inputs and `5.02:1` on `#FDE8F1`) and `KiviloColors.disabled` to `#E5E7EB`; removed all 6 manual `Border.all` outlines on `BillingScreen`, flattened the nested referral stats box, and lifted Light referral pills/input to `#FFFFFF`; removed Light `KiviloNotice` border and added a quiet footer divider to `KiviloDrawer` with 2:3 Cancel/Primary flex and centered labels; switched Virtual Staging options to borderless tonal tiles with border-only active selection and aligned the 4-tool Photo Studio dock onto one horizontal baseline using OLED `darkRose` + dark ink; grouped `InspectionScreen` signers into one borderless card with inset divider; promoted `Share on WhatsApp` to primary CTA on completed reports and published listings, added responsive `ReportScreen` metadata columns with `letterSpacing: 0` for non-Latin scripts, replaced `Copy text` share icon with `KiviloCopyIcon`, updated referral copy to `"bonus"` credits and awaiting-signature banner to include WhatsApp (`en`/`zh`/`th`), and localized `ListingBlastSection` summary/portal kit (`en`/`zh`/`th`). Each release branch passed `flutter analyze` (`0` issues) and `34/34` targeted tests.
- **Stable patches, `100.0%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#91` (`909849`, `release/kivilo-next-android31` `9e26dff6`); iOS `1.0.1+31` patch `#92` (`909854`, `release/kivilo-next-ios31` `a811d1fa`); iOS `1.0.0+26` patch `#59` (`909870`, `release/kivilo-next-ios26` `58a630de`); iOS `1.0.2+34` patch `#12` (`909879`, `release/kivilo-ios-102-34` `260ac0d1`); Android `1.0.2+35` patch `#11` (`909882`, `release/kivilo-android-102-35` `a7f5e227`); iOS `1.0.3+36` patch `#15` (`909896`, `release/kivilo-ios-103-36` `ee364246`, Xcode 27.2); Android `1.0.3+36` patch `#16` (`909898`, `release/kivilo-android-103-36` `38fe2786`).

## Blind Audit #3 Clean Convergence Rollout (0 P0s, 10 Surgical P1s Cleared), 13 December 2026
Shipped [main `ad2fb965`](https://github.com/chew-yuxi/kivilo/commit/ad2fb965) across Vercel (`my.kivilo.app` and `kivilo.nottoosweetlabs.com`), Cloudflare (`kivilo.app`), and all seven active Shorebird builds after Blind Audit #3 returned 0 P0 bugs across security, payments, mobile, marketing, and live Playwright QA (18/18 passed) and surfaced 10 surgical P1s (zero DB migrations).
- **Backend, Web & Marketing:** Vercel Production `dpl_9XottqXCBv8giYJ9MDVy9K1h4cN9` and Cloudflare `kivilo.app` version `7b84cd09-ade6-4053-89d1-d49a72b9e1b4`. Added `ResponseContentType` (`createDownloadUrl`) and immutable verified storage key copy (`copyCapture` -> `maintenance/<caseId>/verified-<uuid>.<ext>` + staging delete + rejected upload cleanup) in `registerMaintenanceEvidence` to eliminate Content-Type smuggling and 2-hour PUT overwrites; mapped maintenance evidence size/magic/deleted errors to HTTP 400/409 in `src/lib/api/route.ts`; removed duplicate `<RepairEvidenceUpload>` on `/repairs/[caseId]`, used `useId()`, derived `selectedVisitId` cleanly so after-repair uploads work immediately after recording the first completed visit, and surfaced `body.message`; reset `BillingPanel` `pendingAction` after successful seat/renewal updates, keyed `<BillingPanel key={agencyId ?? 'personal'} />`, and enforced `effectiveSeats`; passed `request_id` on `cancelCheckout` and explicit `processedAt` on webhook claim; exposed `allowanceRemaining` on `stagingUsageForActor`; fixed dark-scroll active nav pill (`#f9a8d4` on dark frosted surface) and footer wordmark (`#141118` on white) on `/virtual-staging` (live Playwright verified), print `.roomCard { overflow: visible; }`, and cross-tab `localStorage.clear()` handling.
- **Mobile & Verification:** Verified on `main`: `pnpm typecheck`, `pnpm lint` (`0` warnings), `pnpm test` (`84/84`, `551/551`), `pnpm build`, `pnpm marketing:build` (`55/55`), `flutter analyze` (`0` issues), `flutter test` (`886/886`). Cleared stale `_sharedUrl`/`_shareUrl` on refresh in `InspectionScreen` and `ReportScreen` (preferring server `shareUrl`); added `credit pack` to `_storeRestrictedCopy` for Apple 3.1.1 compliance; fixed `BillingScreen` pull-to-refresh and `planChanges` cold-start recovery; updated default Free fallback from 1 to 3; replaced `"Pro plan"` HD subtitle on trial shortfall with `t.stagingQualityHdNeedsCredits`; downgraded HD to Standard at 0 credits; refreshed workspace after `BatchStagingReviewScreen` upgrade (`0` native/pubspec/icon-glyph diffs, `70/70` targeted tests passing per branch).
- **Stable patches, `100%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#89` (`909206`, `release/kivilo-next-android31` `4969b912`); iOS `1.0.1+31` patch `#90` (`909224`, `release/kivilo-next-ios31` `357953ea`); iOS `1.0.0+26` patch `#58` (`909245`, `release/kivilo-next-ios26` `93391b37`); iOS `1.0.2+34` patch `#11` (`909252`, `release/kivilo-ios-102-34` `06b4835e`); Android `1.0.2+35` patch `#10` (`909257`, `release/kivilo-android-102-35` `eb2362ed`); iOS `1.0.3+36` patch `#13` (`909265`, `release/kivilo-ios-103-36` `98d2e1b1`, Xcode 27.2); Android `1.0.3+36` patch `#14` (`909267`, `release/kivilo-android-103-36` `e000528b`).

## Second Blind-Audit Hardening Rollout (Airwallex, Referrals, Unedited SG Sample PDF, SignedReport Contract, Web Repairs & Mobile Polish), 12 December 2026
Shipped [main `528a7be9`](https://github.com/chew-yuxi/kivilo/commit/528a7be9) across PlanetScale (`75/75`), Vercel (`my.kivilo.app` and `kivilo.nottoosweetlabs.com`), Cloudflare (`kivilo.app`), IndexNow (`28/28`), and all seven active Shorebird builds after a second completely independent 3-angle blind audit.
- **Database:** Applied PlanetScale migration `20261212230000_referral_canonical_email_lock` (`75/75` up to date; `AgentReferral.refereeCanonicalEmailHash` unique index blocking Gmail `+alias`/dot referee reuse, `SET lock_timeout = '3s'`).
- **Backend, Payments & Web:** Vercel Production `dpl_7xAELV2XXCh1EmscyiUhZJT1jLkD`. Reclaimed stale `RECEIVED` Airwallex webhook rows (>120s) and returned HTTP `503` while in-flight; prevented duplicate `COMPLETED` Pro checkouts and unbounded recursion; added refund credit revocation, proration renewal handling, account-deletion guards, and non-swallowed `retireAirwallexBilling` errors; removed referral rewards from free `enhanceMarketingAsset`, required remote-verified party signatures on `recordSignature`, and added canonical email lock; added `viewerRole`, `isAgent`, `shareToken`, and `shareUrl` to `signedReport`; added `/repairs/:path*` to `src/proxy.ts`, kept landlord/tenant agency repairs visible on `/repairs`, added web `"Log a repair"` and `"Attach photo or receipt"` (with `captureInfo` size + magic bytes + `downloadAs`), hardened `maintenance-actions.ts` with Zod + safe error allowlist, fixed `/studio` allowance vs credit-pack balance display, and put `<KiviloMark />` + `"Start free"` CTA on `/verify`.
- **Marketing & Unedited Sample PDF:** Cloudflare `kivilo.app` version `8b38893e-0cd0-4112-9c70-15d852fcad53` (IndexNow `28/28` received). Rebuilt the 7-page sample PDF with real unedited Singapore condo `*-before.jpg` photos and SG CEA sample details (`Harbourline Realty Pte Ltd`, Licence `L3000000X`, Rachel Tan `CEA R000000X`, SHA-256 `2c0fd09fe783dd5a2b3b65eabd2bec80acabfa17e2b11005f7902f3490bae48d`, fingerprint `1725 27DA ECF4 A4F5`, live `/verify` match confirmed); added mobile hero `"Start free on web"`, removed `"PropNex"` from portal lists, unified `1360px` `.wrap`, added `Pricing` nav everywhere, clarified GST and `3 one-time trial` credits, added `localStorage` autosave + 1-tap WhatsApp share on `/tools`, `FAQPage`/`HowTo` JSON-LD, and inline SVGs.
- **Mobile & Verification:** Verified on `main`: `pnpm typecheck`, `pnpm lint` (`0` warnings), `pnpm test` (`84/84`, `546/546`), `pnpm build`, `pnpm marketing:build` (`55/55`), `pnpm marketing:indexnow:test` (`11/11`), `flutter analyze` (`0` issues), `flutter test` (`881/881`). Fixed Round-0 `?round=0` recall invalidation, eliminated `"4 of 1"` / `"105 of 100"` / raw `PRO` credit copy, made `InspectionScreen` WhatsApp launch offline-safe, added HD->Standard auto-fallback at 1 credit, removed Apple 3.1.1 `"on the web"` copy, fixed Build 26 `StateError` -> `ApiFailure`, and unified `zh`/`th` credit classifiers (`0` native/pubspec/icon-glyph diffs, `31/31` targeted tests per branch).
- **Stable patches, `100%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#87` (`909018`, `release/kivilo-next-android31` `4310a42d`); iOS `1.0.1+31` patch `#88` (`909043`, `release/kivilo-next-ios31` `6c0fac31`); iOS `1.0.0+26` patch `#57` (`909070`, `release/kivilo-next-ios26` `0150dc54`); iOS `1.0.2+34` patch `#10` (`909082`, `release/kivilo-ios-102-34` `884a73b0`); Android `1.0.2+35` patch `#9` (`909088`, `release/kivilo-android-102-35` `e02cdd92`); iOS `1.0.3+36` patch `#11` (`909100`, `release/kivilo-ios-103-36` `d18cc06f`, Xcode 27.2); Android `1.0.3+36` patch `#12` (`909102`, `release/kivilo-android-103-36` `8b178a69`).

## Real SG Sample PDF, WhatsApp Share, Agent Referrals, Web Repairs Parity, Free SG Tools & zh/th Localization, 12 December 2026
Shipped [main `1e507b6d`](https://github.com/chew-yuxi/kivilo/commit/1e507b6d) across PlanetScale production, Vercel (`my.kivilo.app` and `kivilo.nottoosweetlabs.com`), Cloudflare (`kivilo.app`), IndexNow (`28/28` URLs), and all seven active Shorebird builds after a 3-angle blind adversarial audit and full P0/P1/P2 remediation pass.
- **Database:** Applied PlanetScale migrations `20261212220000_agent_referrals` and `20261212220100_agent_referrals_ledger_index` (`74/74` up to date; `AgentReferral` RLS enabled with `REVOKE ALL` from `PUBLIC`, `anon`, and `authenticated`; `StagingCreditLedger_referral_reason_key` partial unique index using `left("reason", 9) = 'REFERRAL_'`; `SET lock_timeout = '3s'`).
- **Server, Web & Marketing:** Vercel Production `dpl_AaDh2MV9gudX36JGR4acvbJGGEDF` (`sin1`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`; `KIVILO_LATEST_BUILD_IOS=36` active on both hosts). Added agent referral loop (`Give 3 bonus staging credits, get 5`, anti-farming canonical email and disposable domain checks, countersigned inspection and staging triggers, `GET /api/v1/referrals`, `POST /api/v1/referrals/claim`, `?ref=` login auto-claim, `/account` referral card), web `/repairs` queue and interactive `/repairs/[caseId]` detail/action page, 3-pillar web navigation (`Properties`, `Repairs`, `Studio`), editorial 4:3 `/properties` rows, 1-tap WhatsApp share across signing invites, reports, party invites, and listing blasts, and synced `SAMPLE_REPORT_SHA256` (`0b7e057a749aee07b839afbc9499dacfe16959f51e28a28d1b7e0dda75d3e0b9`, fingerprint `9E63 72F0 8D24 683B`). Cloudflare `kivilo.app` version `6c63f126-12d0-4a23-9f1b-13cb37f996f8` (`55/55` static routes, IndexNow `28/28` received): rebuilt the 7-page sample PDF with 8 real SG condo photos and numbered mark annotations, launched `/tools` (SG Rental Inventory Checklist Builder, Fair Wear vs Damage Checker, CEA Virtual Staging Disclosure Helper) and the 4-room interactive Virtual Staging Playground. Verified live across `/verify`, all 4 `/tools` routes (`200`), `/reports/property-condition-report.pdf` (exact SHA-256 + CORS `*`), `/api/v1/referrals` (`401`), `/repairs` (`307`), `/api/airwallex/webhook` (`400`), and `/api/v1/app-config` (`ios.latestBuild: 36`).
- **Mobile & Verification:** Verified on `main`: `pnpm typecheck`, `pnpm lint` (`0` warnings), `pnpm test` (`83/83`, `538/538`), `pnpm build`, `pnpm marketing:build` (`55/55`), `pnpm marketing:indexnow:test` (`11/11`), `flutter analyze` (`0` issues), `flutter test` (`874/874`). Mobile ships 1-tap WhatsApp share (`KiviloWhatsAppIcon` `CustomPaint`, `https://my.kivilo.app` origin, `signingRound`, role/email guards, WhatsApp `trackedUrl` attribution), mobile Referral Card in `BillingScreen`, and complete `zh`/`th` paywall/referral localization (`0` `pubspec.*`/`ios/`/`android/`/`capture_screen.dart` diffs, `0` new Material icon code points, `24/24` targeted tests passing on each branch).
- **Stable patches, `100%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#85` (`908816`, `release/kivilo-next-android31` `eaaaef67`); iOS `1.0.1+31` patch `#86` (`908834`, `release/kivilo-next-ios31` `5da3b73c`); iOS `1.0.0+26` patch `#56` (`908851`, `release/kivilo-next-ios26` `a39a8cf7`); iOS `1.0.2+34` patch `#9` (`908863`, `release/kivilo-ios-102-34` `a6966395`); Android `1.0.2+35` patch `#8` (`908868`, `release/kivilo-android-102-35` `131baa8d`); iOS `1.0.3+36` patch `#9` (`908894`, `release/kivilo-ios-103-36` `4652afce`, Xcode 27.2); Android `1.0.3+36` patch `#10` (`908897`, `release/kivilo-android-103-36` `644544d4`).

## Monetization, Airwallex Web Checkout, Trust & Growth Audit Rollout, 12 December 2026
Shipped [main `39be9fd`](https://github.com/chew-yuxi/kivilo/commit/39be9fd) across PlanetScale production, Vercel (`my.kivilo.app` and `kivilo.nottoosweetlabs.com`), Cloudflare (`kivilo.app`), and all seven active Shorebird builds after two full adversarial review passes. Web and backend: added Airwallex web checkout and webhooks for Pro, Team (web-only), and pay-as-you-go staging credit top-ups (`AirwallexOrder`, `AirwallexCatalogCache`, `AirwallexWebhookEvent` with RLS enabled and updated `Subscription_payment_provider_check`); closed the Free-tier archive-and-create active-property loophole; added sample report verification on `/verify` (`5fb5363c...`) and viral recipient banners on shared reports; added a 5-tier pricing/value alignment on `kivilo.app` (`51/51` static pages) with updated OG card and CORS headers on the sample PDF. Mobile: added in-app Pro paywall value breakdown, credit top-up visibility, Free-tier loophole messaging, and country-aware currency formatting (`0` `pubspec.*`/`ios/`/`android/` diffs). Verified on `main`: `pnpm typecheck`, `pnpm lint` (`0` warnings), `pnpm test` (`80/80`, `502/502`), `pnpm build`, `pnpm marketing:build` (`51/51`), `flutter analyze` (`0` issues), `flutter test` (`857/857`).
- **Database:** PlanetScale production migration `20261212133000_airwallex_billing` (`72/72` migrations up to date; RLS verified on all three Airwallex tables and updated `Subscription_payment_provider_check`).
- **Server & Marketing:** Vercel Production `dpl_2rzdknBJfTQRKhe29kFsPiifmpHD` (`sin1`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`; live probes verified `200` on `/login`, `/verify`, `/api/v1/app-config`, `POST /api/verify` sample match, `401` on `/api/v1/me/plan`, and `503 airwallex_unconfigured` on `POST /api/airwallex/webhook` pending production `AIRWALLEX_*` env vars). Cloudflare `kivilo.app` version `91e209b6-a715-4104-99bf-72ac034d66b2` (`51/51` static pages, `200` across `/`, `/virtual-staging`, `/llms.txt`, updated OG image, and `/reports/property-condition-report.pdf` with `access-control-allow-origin: *`).
- **Ports:** each release branch received the Dart/test/store-listing patch (`0` native or `pubspec` diffs, `flutter analyze` clean, `88/88` targeted tests passing, `0` new Material icon code points; Build 26 preserves no-`gal` and no-`videocam_outlined` compatibility).
- **Stable patches, `100%`, `is_rolled_back: false`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#83` (`908070`, `release/kivilo-next-android31` `7b3da72`, icon font subset only); iOS `1.0.1+31` patch `#84` (`908082`, `release/kivilo-next-ios31` `adeaa2c`, `42.4%` Dart share); iOS `1.0.0+26` patch `#55` (`908100`, `release/kivilo-next-ios26` `6f95745`, `35.9%` Dart share); iOS `1.0.2+34` patch `#8` (`908116`, `release/kivilo-ios-102-34` `6c6153b`, `78.9%` Dart share, `0` asset diffs); Android `1.0.2+35` patch `#7` (`908117`, `release/kivilo-android-102-35` `d87c223`, `0` native or asset diffs); iOS `1.0.3+36` patch `#7` (`908132`, `release/kivilo-ios-103-36` `7d38694`, Xcode 27.2, `89.4%` Dart share, `0` asset diffs); Android `1.0.3+36` patch `#8` (`908135`, `release/kivilo-android-103-36` `60dbff6`, `0` native or asset diffs). iOS 26 and 31 carried the known Runner `__TEXT,__const`, `FirebaseCoreInternal.HeartbeatController` constant, and icon font subset diffs; iOS 34 and 36 carried only the Runner constant.

## UX audit bug batch and New property form tidy, 11 December 2026
Shipped [main `04b2d16`](https://github.com/chew-yuxi/kivilo/commit/04b2d16) to the web and all seven builds. New property: the property type is the shared select field, the landlord helper says nothing is sent, the contacts button fills the form (also on New tenancy and Edit property), and the dark chip check matches its label. Audit bugs: Home keeps Archived and Recently deleted reachable with no active properties; the speed dial keeps Start check-out when client checks are on; Renew tenancy on the property page (`canRenew` on overview terms); the welcome tour skips landlord and tenant accounts; Repairs empty copy; Marketing check-out reuses the new property instead of creating a duplicate; upgrade copy points to Account; findings copy while awaiting signature; rooms with photos after review are named before Send (`hasUnstampedCaptures` per room) and reopening a finished check-out sends them back to review; the room guide follows the Inventory order. Verified on `main`: `flutter analyze` clean, `841/841` Flutter tests, typecheck, lint, `486/486` unit and `493/493` integration tests. Evidence: `docs/ux/new-property-details-20261211/`, `docs/ux/bugfix-20261211/`.
- **Server:** Vercel Production `dpl_GNbAN8qmTKBmpvQNPBVFtedM7dSG` (`sin1`); both hosts `200` on `/login` and `/api/v1/app-config`, `401` on signed-in routes. No migration.
- **Ports:** each release branch got the same 35 `mobile/` files (Dart, tests and translations only, no native or `pubspec` change), then `flutter analyze` clean, full suite passing (825 to 839 tests by branch) and no translation drift. Every icon the batch uses is in the oldest base sources (`9a06bbd`, `89a8534`, `b7f897f`).
- **Stable patches, `100%`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#81` (`902860`, `release/kivilo-next-android31` `1e1b6be`, icon font subset only); Android `1.0.2+35` patch `#6` (`902867`, `27ba729`); Android `1.0.3+36` patch `#5` (`902873`, `bce1743`); iOS `1.0.2+34` patch `#7` (`902888`, `6cc5042`); iOS `1.0.3+36` patch `#6` (`902903`, `06bf1fa`, Xcode 27.2); iOS `1.0.0+26` patch `#54` (`902918`, `7c8f738`); iOS `1.0.1+31` patch `#82` (`902944`, `7b61f64`). iOS 26 and 31 stopped first on the known Runner `__TEXT,__const` and `FirebaseCoreInternal.HeartbeatController` constant, then shipped with `--allow-native-diffs` as in earlier rollouts; 34 and 36 showed only the Runner constant.

## Store update prompt for every build, 11 December 2026
`GET /api/v1/app-config` now names `latestBuild` per platform, and every patched build below it gets the existing optional **Update Kivilo** screen with **Open App Store** or **Open Google Play** and **Not now** ([main `f5e15ad`](https://github.com/chew-yuxi/kivilo/commit/f5e15ad), runbook under "Offering the newest build" below). Before this, the prompt depended only on the phone asking its store, which Android `1.0.1 (31)` cannot do. Verified on `main`: `flutter analyze` clean, `829/829` Flutter tests, `486/486` web unit tests, typecheck, lint and production build. Each release branch: `0` pubspec or native source diffs, `flutter analyze` clean, `25/25` in `app_update_test.dart`.
- **Server:** Vercel Production `dpl_FUioxRdbeoz849MsE1YADrvdajct`. `KIVILO_LATEST_BUILD_IOS=34` (1.0.2 is live on the Singapore App Store). `KIVILO_LATEST_BUILD_ANDROID` is deliberately unset: on 11 December the public Play listing still showed `1.0.1`, so neither 35 nor 36 had been published. Both hosts return `ios.latestBuild: 34`, `android.latestBuild: 0`.
- **Stable patches, `100%`, AOT snapshot verified for `kivilo.nottoosweetlabs.com` on each:** Android `1.0.1+31` patch `#79` (`902478`, `release/kivilo-next-android31` `9ae5c34`, icon font subset only); iOS `1.0.1+31` patch `#80` (`902486`, `044eff1`); iOS `1.0.0+26` patch `#53` (`902501`, `7076008`); iOS `1.0.2+34` patch `#6` (`902517`, `c53c5a9`); Android `1.0.2+35` patch `#5` (`902522`, `32c40de`); iOS `1.0.3+36` patch `#3` (`902533`, `7411041`, Xcode 27.2); Android `1.0.3+36` patch `#4` (`902534`, `03796bc`). iOS native differences are the known Runner linker noise and, on 26 and 31, the Firebase heartbeat constant and icon font subset.
- **Next:** once Play publishes `1.0.3 (36)`, set `KIVILO_LATEST_BUILD_ANDROID=36` and redeploy; once Apple releases `1.0.3`, set `KIVILO_LATEST_BUILD_IOS=36` and redeploy.

## External Web URL In-App Fallback & Failure Handling, 10 December 2026
Replaced bare `LaunchMode.externalApplication` calls and `StateError` throws across mobile web links with shared [external_url.dart](lib/services/external_url.dart) (`kiviloWebUri` and `openWebUrl`) across `SettingsScreen`, `HomeScreen`, `SignInScreen`, `BillingScreen` (`allowInAppFallback: false` retained for store subscription management), `OwnedHomeCard`, `ListingBlastSection`, and `SupportingDocumentsScreen`: prevents overlapping taps, falls back to `LaunchMode.inAppBrowserView` for HTTP(S) URLs on `false` or `PlatformException`, and raises `ApiFailure` (`t.couldNotOpenLink` / localized page failure) instead of queuing a caught `StateError` crash alert. Verified on `main` `e6007da` (`flutter analyze` `0` issues, `826/826` Flutter tests passing including `13/13` in [external_url_test.dart](test/external_url_test.dart)) and zero `pubspec.*`/`ios/`/`android/`/`l10n` source diffs.
- **Live Shorebird `stable` `100.0%` OTA Patches (`0` native/pubspec/l10n source diffs, `flutter analyze` `0` issues + `13/13` `external_url_test.dart` per branch, all 7 compiled AOT snapshots verified embedding `kivilo.nottoosweetlabs.com`):**
  - iOS `1.0.3+36` (`release/kivilo-ios-103-36` `01c732f`, Xcode `27.2`): Shorebird patch `#1` (`id: 899396`, `aarch64` `801,537` bytes, `97.2%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `Runner` `LC_UUID`/alignment/`__TEXT,__const` linker noise only (`0` asset diffs).
  - Android `1.0.3+36` (`release/kivilo-android-103-36` `17b562b`): Shorebird patch `#2` (`id: 899403`, `arm` `1,503,249` bytes, `aarch64` `1,575,574` bytes, `x86_64` `1,502,080` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `0` native or asset diffs.
  - Android `1.0.2+35` (`release/kivilo-android-102-35` `7aeac8f`): Shorebird patch `#4` (`id: 899413`, `arm` `1,720,553` bytes, `aarch64` `1,625,221` bytes, `x86_64` `1,702,480` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `0` native or asset diffs.
  - iOS `1.0.2+34` (`release/kivilo-ios-102-34` `302e6be`): Shorebird patch `#5` (`id: 899437`, `aarch64` `1,605,395` bytes, `80.1%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `Runner` `LC_UUID`/alignment/`__TEXT,__const` linker noise only (`0` asset diffs).
  - Android `1.0.1+31` (`release/kivilo-next-android31` `3b4778f`): Shorebird patch `#77` (`id: 899449`, `arm` `3,083,975` bytes, `aarch64` `2,907,677` bytes, `x86_64` `2,926,214` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `MaterialIcons-Regular.otf` subset diff only (`0` native diffs, `0` added icon code points).
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` `9ab6d74`): Shorebird patch `#78` (`id: 899471`, `aarch64` `2,901,957` bytes, `42.6%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` `95a479c`): Shorebird patch `#52` (`id: 899490`, `aarch64` `3,433,253` bytes, `36.0%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `MaterialIcons-Regular.otf` subset only (preserving no-`gal` compat).

## iOS & Android 1.0.3 (36) Submitted (Xcode 27.2, In-App Review & ASC en-US), 10 December 2026
Added contextual native store review prompts (`in_app_review` `2.0.12`, `AppReviewPrompt` 60-day local cooldown in `review_prompt_v1.json`, triggered strictly after completed report countersignatures on `ReportScreen` / `InspectionScreen` and clean watched Drop & Go staging batch completions on `MarketingPhotosScreen`, wired on `main` `36c5e8c` with `flutter analyze` `0` issues and `813/813` Flutter tests passing), built and uploaded native **1.0.3 (36)** binaries for both platforms under Shorebird release `1059413` (`1.0.3+36`, `ios: active`, `android: active`, Flutter `3.47.2`, managed patch signing), submitted iOS **1.0.3 (36)** for App Store Review (`WAITING_FOR_REVIEW`, global `en-US` secondary localization included), and promoted Android **1.0.3 (36)** to Google Play `production`.
- **iOS 1.0.3 (36) Xcode 27.2 Native Build & App Store Review Submission (`release/kivilo-ios-103-36`, `.worktrees/release-ios-103-36`):** Built with `DEVELOPER_DIR=/Users/liguro/Applications/Xcode-27.2.app/Contents/Developer` (`Xcode 27.2`, `27B52`, `iphoneos27.2` `24B8118`) and archived [kivilo.ipa](build/release-artifacts/ios/build36/kivilo.ipa) (`31,706,296` bytes, `sha256: 4bccd861b73bee6aad0efdd17911089b24ed236c2b1be32a16673fdcb2fe1c6d`, `one.kivilo.kivilo`, `MinimumOSVersion=15.0`, `codesign --verify --deep --strict` valid, `App.framework` embedding `kivilo.nottoosweetlabs.com`, zero legacy frameworks). Validated and uploaded via `xcrun altool` (`27.10.4 (2.2)`) with zero errors and zero `ITMS-90725` warnings (`delivery-uuid` / build ID `865c8323-672a-4ead-b1e5-ec5895393872`, `VALID`, `usesNonExemptEncryption: false`). Staged ASC `appStoreVersion` `1.0.3` (`cdd06bd3-bdfc-4e3a-b1e1-f24dae8b7711`, `releaseType: AFTER_APPROVAL`), attached build `36`, verified inherited `6` `APP_IPHONE_67` + `6` `APP_IPAD_PRO_3GEN_129` `en-GB` screenshots, updated `en-GB` `whatsNew` (`cabd1b06-70ca-415e-a8cf-e62b69d6f4b3`), created `en-US` `appInfoLocalization` (`dc9d6182-1b91-4d5c-9b8b-4754a06b6dd5`, subtitle `Lease Checklist, Sign & Decor`) on editable `appInfo` `db2216a3-f868-4de0-a737-ac732a86fee5`, updated `en-US` `appStoreVersionLocalization` (`eb6aff5a-886d-42d2-89b5-ca17bc84da5b`, non-overlapping `100/100` keywords `room,declutter,hdr,check-in,check-out,deposit,renter,tenant,maintenance,lidar,defect,home,cea,hdb,sg`), updated `appStoreReviewDetail` `10413546-13f0-44f4-b75b-b1c4f16f3dea` header (`Version 1.0.3 (36) for Kivilo.`), submitted via `reviewSubmission` `30c5772e-fbaf-477d-bc99-9974848303d1` (`WAITING_FOR_REVIEW` read-back confirmed on both submission and `1.0.3` version), and saved [apple-listing-en-US.json](store/submission/apple-listing-en-US.json) and [apple-listing-en-GB.json](store/submission/apple-listing-en-GB.json). Future Shorebird patches for iOS `1.0.3+36` must export `DEVELOPER_DIR=/Users/liguro/Applications/Xcode-27.2.app/Contents/Developer`.
- **Android 1.0.3 (36) Native Build & Play `production` Promotion (`release/kivilo-android-103-36`, `.worktrees/release-android-103-36`):** Archived [app-release.aab](build/release-artifacts/android/build36/app-release.aab) (`71,781,529` bytes, `sha256: 7166c706bae04068e9e45393f96fe055d7a7e63365be3563b4e5028392697897`, `sha1: 9825a92d5635f1c3124955ec3fa334d867fb06be`). Verified `jarsigner -verify` (`CN=Kivilo Upload`, `SHA256 6D:2B:E9:B2:74:5C:E9:8A:BD:AC:E4:16:2A:20:72:2A:57:30:5B:3C:D9:5D:F4:E7:39:58:EA:16:92:E8:36:E7`), binary manifest (`one.kivilo.kivilo`, `1.0.3`), and `libapp.so` embedding `kivilo.nottoosweetlabs.com` + `review_prompt_v1.json`. Uploaded to `internal` (`editId 08843663466601251310`) and promoted to `production` (`Kivilo 1.0.3 (36)`, `versionCodes: ["36"]`, `status: "completed"`) in Android Publisher v3 `editId 02421645876310512387` with fresh read-back confirming `internal` and `production` both hold `1.0.3 (36)` ([play-production-track.json](store/submission/play-production-track.json)).

## Tenant Invite Parity & Web Homes I Own / Homes I Rent, 10 December 2026
Shipped tenant invite parity and the web party homes portfolio across backend, web (`my.kivilo.app`), and all five active Shorebird builds (`main` `0c2d337`, zero DB migrations): parameterized `partyInviteEmail` / `sendPartyInvite` / `invitePropertyParty` (`src/lib/email.ts`, `src/lib/properties.ts`) to support `TENANT_INVITED` `PropertyEvent` records with a 5-minute cooldown; added `POST /api/v1/properties/[id]/tenant-invite` (`src/app/api/v1/properties/[id]/tenant-invite/route.ts`, `400 invalid_request` mapping in `src/lib/api/route.ts`); exposed `tenantName`, `tenantEmail`, `canInviteTenant`, and `tenantInvitedAt` in `propertyOverview` (`src/lib/property-work.ts`); added web `PartyInviteButton` + tenant status cues on `/properties/[id]` and `PartyHomesSection` (`Homes I own` & `Homes I rent` / `Your homes`) on `/properties`; and wired Flutter `PropertyOverview`, `Api.invitePropertyTenant`, and `PropertyScreen` tenant invite email/share controls using pre-existing icons (`Icons.mail_outline`, `Icons.share_outlined`). Verified `pnpm typecheck`, `eslint --max-warnings 0 src`, `77/77` Vitest (`486/486`), `pnpm build`, `flutter analyze` (`0` issues), `807/807` Flutter tests, `57/57` Postgres integration files (`489/489`), `41/41` Playwright E2E tests, and zero forbidden punctuation.
- **Web & API Production (`0c2d337`):** Deployed Vercel Production (`dpl_4ZmR4559HafV4v5NWADCbF56y23N`, `Ready`, `sin1`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`). Live checks across both hosts returned `200` on `GET /login` and `GET /api/v1/app-config`, and `401` unauthenticated on `POST /api/v1/properties/probe/tenant-invite`, `POST /api/v1/properties/probe/landlord-invite`, and `GET /api/v1/owned-properties`.
- **Live Shorebird `stable` `100%` OTA Patches (`0` `pubspec.*`/`ios/`/`android/` source diffs, `flutter analyze` `0` + `29/29` targeted tests per branch, all 5 AOT snapshots verified embedding `kivilo.nottoosweetlabs.com`):**
  - Android `1.0.2+35` (`release/kivilo-android-102-35` `b749ac0`): Shorebird patch `#3` (`id: 898607`, `arm` `1,652,368` bytes, `aarch64` `1,635,671` bytes, `x86_64` `1,645,633` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `0` native or asset diffs.
  - iOS `1.0.2+34` (`release/kivilo-ios-102-34` `12b5e86`): Shorebird patch `#4` (`id: 898606`, `aarch64` `1,574,913` bytes, `80.1%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `Runner` UUID/alignment/const only (`0` asset diffs).
  - Android `1.0.1+31` (`release/kivilo-next-android31` `02ad3b3`): Shorebird patch `#75` (`id: 898558`, `arm` `3,078,322` bytes, `aarch64` `2,918,173` bytes, `x86_64` `2,923,475` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `MaterialIcons-Regular.otf` subset diff only (`0` native diffs, `0` added icon code points).
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` `7883de8`): Shorebird patch `#76` (`id: 898583`, `aarch64` `2,895,449` bytes, `42.5%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/alignment/const and `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` `1a55c29`): Shorebird patch `#51` (`id: 898598`, `aarch64` `3,439,379` bytes, `36.0%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/alignment/const and `MaterialIcons-Regular.otf` subset only.

## Portfolio Filter View Tabs & Editorial Property Rows, 10 December 2026
Upgraded Home's Portfolio filter strip from duplicate pills to `KiviloViewTabs` (preserving the top `Properties` / `Repairs` / `Marketing` pill bar) and redesigned `PropertyCard` to editorial 4:3 (`72x54`) cover frames with subtle `1px` edge rings, street-first address titles (`propertyDisplayAddress`), compact stage badges, condensed inline status copy, tabular `mo left` lease countdowns, and subtle inset row hairlines across `HomeScreen` and `PropertiesScreen` (`main` `3da3f0c`, matched Dark & Light Before/After verified, zero DB or API changes).
- **Live Shorebird `stable` `100%` OTA Patches (`0` `pubspec.*`/`ios/`/`android/` source diffs, `flutter analyze` `0` + `82/82` targeted tests per branch, all 5 AOT snapshots verified embedding `kivilo.nottoosweetlabs.com`):**
  - Android `1.0.2+35` (`release/kivilo-android-102-35` `8dd2edd`): Shorebird patch `#2` (`id: 897636`, `arm` `1,689,171` bytes, `aarch64` `1,628,251` bytes, `x86_64` `1,636,122` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `0` native or asset diffs.
  - iOS `1.0.2+34` (`release/kivilo-ios-102-34` `25c482f`): Shorebird patch `#3` (`id: 897653`, `aarch64` `1,568,900` bytes, `80.1%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `Runner` UUID/alignment/const only (`0` asset diffs).
  - Android `1.0.1+31` (`release/kivilo-next-android31` `debb16c`): Shorebird patch `#73` (`id: 897661`, `arm` `3,084,924` bytes, `aarch64` `2,924,885` bytes, `x86_64` `2,929,458` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `MaterialIcons-Regular.otf` subset diff only (`0` native diffs, `0` added icon code points).
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` `1f81c41`): Shorebird patch `#74` (`id: 897668`, `aarch64` `2,885,871` bytes, `42.6%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `Runner` UUID/DWARF/alignment/const and `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` `47458b2`): Shorebird patch `#50` (`id: 897680`, `aarch64` `3,437,258` bytes, `36.1%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/alignment/const and `MaterialIcons-Regular.otf` subset only.

## Landlord Contacts Picker, Overview Status Cue & Rate-Limited Invite Flow, 9 December 2026
Shipped privacy-safe landlord contact reuse (`contactSuggestions` merging pre-lease standalone landlords with tenancy contacts, "Choose from your contacts" pickers across New Property, Property Details, and Add Ongoing Tenancy), post-save overview status cues (`Appears in their Homes I own when they sign in with <email>.` or missing-email prompt), and the 5-minute cooldown invite email / copy-or-share flow (`POST /api/v1/properties/[id]/landlord-invite`, `propertyOverview.canInviteLandlord` / `landlordInvitedAt`) across backend, web, and all 5 active Shorebird mobile targets (`main` `11ba8de`, zero DB migrations).
- **Web & API Production (`11ba8de`):** Deployed Vercel Production (`dpl_2JaqCG6s3X9mJsRA82Z41tsEajHf`, `sin1`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`). Live checks across both hosts returned `200` on `GET /login` and `GET /api/v1/app-config`, and `401` unauthenticated on `POST /api/v1/properties/probe/landlord-invite` and `GET /api/v1/contacts`.
- **Live Shorebird `stable` `100%` OTA Patches (`0` `pubspec.*`/`ios/`/`android/` source diffs, `flutter analyze` `0` + `32/32` targeted tests per branch, all 5 AOT snapshots verified embedding `kivilo.nottoosweetlabs.com`):**
  - Android `1.0.1+31` (`release/kivilo-next-android31` `f7f0090`): Shorebird patch `#71` (`id: 895131`, `arm` `3,074,517` bytes, `aarch64` `2,897,473` bytes, `x86_64` `2,924,147` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `MaterialIcons-Regular.otf` subset diff only (`0` added icon code points).
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` `ebb3d16`): Shorebird patch `#72` (`id: 895158`, `aarch64` `2,893,662` bytes, `42.6%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/alignment/const and `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` `2caddb9`): Shorebird patch `#49` (`id: 895181`, `aarch64` `3,428,495` bytes, `35.9%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/alignment/const and `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.2+34` (`release/kivilo-ios-102-34` `2ae3304`): Shorebird patch `#2` (`id: 895199`, `aarch64` `1,610,482` bytes, `82.2%` Dart link share), `stable`, `100.0%`, `is_rolled_back: false`, `Runner` UUID/alignment/const only (`0` asset diffs).
  - Android `1.0.2+35` (`release/kivilo-android-102-35` `55c04b4`): Shorebird patch `#1` (`id: 895206`, `arm` `1,496,130` bytes, `aarch64` `1,379,051` bytes, `x86_64` `1,484,782` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `0` native or asset diffs.

## Android 1.0.2 (35) Submitted on Google Play & Open Door Icons, 8 December 2026
Replaced Android's legacy pink-dot adaptive, monochrome, notification, and legacy mipmap icons with the Open Door brand mark (`main` `6fcbc1b`), synced the Google Play reviewer credential in PlanetScale production, and built, verified, and submitted Kivilo **1.0.2 (35)** to Google Play `internal` and `production` tracks (`release/kivilo-android-102-35`, `.worktrees/release-android-102-35`).
- **Icons & Verification (`6fcbc1b`):** Updated [colors.xml](android/app/src/main/res/values/colors.xml) (`#DB2777`), [ic_launcher_foreground.xml](android/app/src/main/res/drawable/ic_launcher_foreground.xml) (`108dp` safe-zone `scale=0.66`, Material You monochrome support), [ic_notification.xml](android/app/src/main/res/drawable/ic_notification.xml) (`24dp`), and all 5 legacy 24-bit opaque RGB `mipmap-*/ic_launcher.png` icons (`marketing/design/render-android-icons.mjs`); passed visual QA across Circle, Squircle, Rounded Square, Material You Dark/Light monochrome, `192px` PNG, and `24dp` status bar views, `eslint --max-warnings 0 marketing`, `flutter analyze` (`0` issues), and `802/802` Flutter tests.
- **Google Reviewer Login Check:** Read the 64-char password for `kivilo-google-review@nottoosweetlabs.com` from macOS Keychain (`kivilo-reviewer-google`), provisioned its hash into PlanetScale production via `scripts/provision-store-reviewer.ts`, live-verified `POST https://kivilo.nottoosweetlabs.com/api/auth/password` (`200`) and `GET /api/v1/property-work` (`200`, `3` items including `DEMO ONLY`), and immediately revoked the test session via `POST /api/auth/logout` (`200`).
- **Shorebird Release & Signed AAB:** Built and published Shorebird release `1052569` (`1.0.2+35`, `android: active`, Flutter `3.47.2`, managed patch signing) and archived [app-release.aab](build/release-artifacts/android/build35/app-release.aab) (`71,710,422` bytes, `sha256: 3f12c7e5f377a039069ebbcb636bf768dd34a95c582af1984e581c3b32a6a5c1`, `sha1: bc9d07c69d9a4c85560b0f5d0446b02328702519`). Verified `jarsigner -verify`, matching upload keystore certificate SHA-256 (`6D:2B:E9:B2:74:5C:E9:8A:BD:AC:E4:16:2A:20:72:2A:57:30:5B:3C:D9:5D:F4:E7:39:58:EA:16:92:E8:36:E7`), `bundletool dump manifest` (`one.kivilo.kivilo`, `1.0.2`, `versionCode 35`), `libapp.so` embedding `kivilo.nottoosweetlabs.com` + R59 + Pre-Lease Landlord strings, `NOTICES.Z` free of `supabase_flutter` and `app_links`, compiled `#db2777` + Open Door XMLs, and pixel-identical `192x192` mipmap output.
- **Google Play API Submission:** Uploaded AAB and updated `internal` and `production` tracks (`versionCodes: ["35"]`, `status: "completed"`, `en-US` release notes) in committed Android Publisher v3 `editId 06010618976859351074` with fresh read-back verification across both tracks and bundle `35`. Managed publishing controls final push live from Play Console Publishing overview once Google completes review.

## Pre-Lease Landlord Ownership, Ongoing Tenancies & Homes I Own, 8 December 2026
Shipped pre-lease landlord ownership (`Property.landlordId`), standalone ongoing tenancies without requiring a handover report first (`POST /api/v1/properties/[id]/tenancies`, web `NewTenancyCard`, Flutter `NewTenancyScreen` and `Ongoing tenancy` goal, plus optional `POST /api/v1/tenancies/[id]/inspections`), and immediate pre-lease visibility under `Homes I own` (`GET /api/v1/owned-properties` + `OwnedHomeCard`) across database, API/web, and all 4 active Shorebird mobile targets (`main` `aaeca04`).
- **Database & Web/API Production:** Applied PlanetScale migration `20261208100000_property_landlord` (`71/71` migrations up to date, `Property.landlordId` nullable with `Property_landlordId_idx`, `33` of `37` properties backfilled from newest tenancies). Deployed Vercel Production `dpl_E6WkuMEHhripgjUFHeigBYV5KiW1` (`sin1`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`); live probes returned `200` on `GET /login` and `GET /api/v1/app-config` and `401` unauthenticated on `GET /api/v1/owned-properties`, `POST /api/v1/properties/probe/tenancies`, and `POST /api/v1/tenancies/probe/inspections`.
- **Live Shorebird `stable` `100%` OTA Patches (`0` native/pubspec source diffs, all 7 icons pre-existing in every base release):**
  - Android `1.0.1+31` (`release/kivilo-next-android31` `02c3537`): Shorebird patch `#69` (`id: 890468`, `arm` `3,082,190` bytes, `aarch64` `2,895,725` bytes, `x86_64` `2,903,516` bytes), `stable`, `100%`, `is_rolled_back: false`, `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` `403c35c`): Shorebird patch `#70` (`id: 890508`, `aarch64` `2,886,292` bytes, `42.6%` Dart link share), `stable`, `100%`, `is_rolled_back: false`, `App.framework/App` embeds `kivilo.nottoosweetlabs.com`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/timestamp and `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` `e4bc2db`): Shorebird patch `#48` (`id: 890548`, `aarch64` `3,418,734` bytes, `35.9%` Dart link share), `stable`, `100%`, `is_rolled_back: false`, `App.framework/App` embeds `kivilo.nottoosweetlabs.com`, `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF/timestamp and `MaterialIcons-Regular.otf` subset only.
  - iOS `1.0.2+34` (`release/kivilo-ios-102-34` `c2decfb`): Shorebird patch `#1` (`id: 890594`, `aarch64` `1,586,151` bytes, `82.4%` Dart link share), `stable`, `100%`, `is_rolled_back: false`, `App.framework/App` embeds `kivilo.nottoosweetlabs.com`, `Runner` UUID/alignment/timestamp only (`0` asset diffs).

## iOS 1.0.2 (34) Submitted for App Store Review & 59-Review Production Rollout, 8 December 2026
Shipped the 59-review hardening sweep, `R25` Postgres schema hardening, production web/marketing deploys, Apple reviewer credential sync, iOS **1.0.2 (34)** App Store submission (`WAITING_FOR_REVIEW`), and Shorebird `stable` OTA patches across all 3 live store builds (`main` `842e415` -> `6e71f5a` -> `8d1b7fc`, plus release docs commit).
- **Backend, Web & Marketing Production:** Applied `20261207120000_listing_copy_daily_limit` and `20261208083000_staging_unique_tenancy_indexes_provider_check` (`70/70` Prisma migrations up to date on PlanetScale production); deployed `my.kivilo.app` and `kivilo.nottoosweetlabs.com` on Vercel Production (`dpl_4GzxU11aDVYWUn2E193VTpeQbeTD`, verified `200`/`401` routes and zero loopback in CSP); deployed `marketing/` (`51/51` static pages) to Cloudflare `kivilo.app` (version `42a5e896-ee62-4ae2-98bc-4abbc7a8b87f`, verified `200`, CSP, and HSTS); and provisioned + live-verified `kivilo-apple-review@nottoosweetlabs.com` (`18 Amber Grove`) via `scripts/provision-store-reviewer.ts` against `https://kivilo.nottoosweetlabs.com/api/auth/password` before revoking the test session.
- **iOS 1.0.2 (34) Native Build & ASC Submission:** Superseded staged `ecbf545` build `33` (`0342d845-9c8e-4721-8695-7bfb37b81650`, Shorebird `1051439`) with clean `8d1b7fc` build **34** (`release/kivilo-ios-102-34`, `.worktrees/release-ios-102-34`, Shorebird release `1051472`, `1.0.2+34`, Flutter `3.47.2`), including all 59 review fixes and R59 `RoomPlanBridge.swift` hardening while keeping `build32/` and `build33/` intact. Verified `flutter analyze` (`0` issues), `798/798` Flutter tests, and `mobile/build/release-artifacts/ios/build34/kivilo.ipa` (`32,876,513` bytes, `sha256: e86187a79e3f0285e449c9c63b683f32fac5dcb5cfe70fb074c4ba526d793619`, `one.kivilo.kivilo` `1.0.2 (34)`, `codesign --verify --deep --strict`, `aps-environment: production`, `get-task-allow: false`, `kivilo.nottoosweetlabs.com` + `Daily limit reached` in `App.framework`, `A room scan is already open.` in `Runner`, zero `supabase`/`app_links` frameworks). Uploaded via `xcrun altool` (`255b7724-d8a5-4a54-a716-d2e922c82d9f`, `VALID`, 0 errors, non-blocking `90725` iOS 26.1 SDK April 2027 notice), set `usesNonExemptEncryption: false`, attached build `34` to `appStoreVersion` `0f974e1d-caf6-4bf8-93c5-59de24a76a0b` (`AFTER_APPROVAL`), updated `appStoreReviewDetails` `804d5fe1-a41d-4192-92eb-ace822d431f0` notes (`"Sign in with password"`, `kivilo_pro_monthly`, S$49/mo), and submitted via `reviewSubmission` `507d092b-7f07-4361-886c-3015b8df3e59` (`appStoreState: WAITING_FOR_REVIEW`).
- **Live Shorebird `stable` `100%` OTA Patches (`0` native/pubspec diffs, `ADDED_IN_PATCH: []`):**
  - Android `1.0.1+31` (`release/kivilo-next-android31` `88c8fbe`): Shorebird patch `#67` (`id: 889383`, `arm` `2,978,309` bytes, `aarch64` `2,842,785` bytes, `x86_64` `2,862,140` bytes), `stable`, `100.0%`, `is_rolled_back: false`, `798/798` tests, `MaterialIcons-Regular.otf` `120` vs `121` (`ADDED_IN_PATCH: []`), `libapp.so` embeds `kivilo.nottoosweetlabs.com`. Held Android `1.0.2` store AAB until legacy `ic_launcher.xml` adaptive icon and Google Play reviewer password sync (`kivilo-google-review@nottoosweetlabs.com`) are addressed.
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` `20099e2`): Shorebird patch `#68` (`id: 889406`, `aarch64` `2,879,161` bytes, `42.1%` link share), `stable`, `100.0%`, `is_rolled_back: false`, `798/798` tests, `MaterialIcons-Regular.otf` `120` vs `121` (`ADDED_IN_PATCH: []`), `App.framework` embeds `kivilo.nottoosweetlabs.com`, `FirebaseCoreInternal.HeartbeatController` and `Runner` UUID/DWARF diff only.
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` `d5b0c51`): Shorebird patch `#47` (`id: 889425`, `aarch64` `3,405,472` bytes, `36.3%` link share), `stable`, `100.0%`, `is_rolled_back: false`, `790/790` tests (preserving no-`gal` / `Icons.photo_outlined` compat), `MaterialIcons-Regular.otf` `116` vs `119` (`ADDED_IN_PATCH: []`), `App.framework` embeds `kivilo.nottoosweetlabs.com`, `FirebaseCoreInternal.HeartbeatController` and `Runner` UUID/DWARF diff only.

## iOS 1.0.2 (33) Xcode 27.2 / iOS 27.2 SDK Rebuild Staged on App Store Connect (Not Submitted for Review), 8 December 2026
Rebuilt, verified, uploaded, and staged Kivilo **1.0.2 (33)** in App Store Connect from clean release branch `release/kivilo-ios-102-33` (`ecbf545`, worktree `.worktrees/release-ios-102-33` off shipped `main` `a940b88`) using Xcode 27.2 (`iOS 27.2 SDK`) so `1.0.2` clears Apple's `ITMS-90725` warning, while leaving `1.0.2` in `PREPARE_FOR_SUBMISSION` (`releaseType: AFTER_APPROVAL`, not submitted for review) and keeping system default `/Applications/Xcode.app` (`Xcode 26.1.1`) untouched.
- Toolchain & preflight: exported `DEVELOPER_DIR=/Users/liguro/Applications/Xcode-27.2.app/Contents/Developer` (`Xcode 27.2`, `Build version 27B52`, `iOS 27.2 SDK`), ran `flutter pub get` (locked dependencies) and `pod install` with zero `Podfile.lock` or git drift, and verified `flutter analyze` (`No issues found!`).
- Build & verification: published Shorebird release `1051439` (`1.0.2+33`, `ios: active`, Flutter `3.47.2`, managed patch signing) and archived signed IPA `mobile/build/release-artifacts/ios/build33/kivilo.ipa` (`30M`, `sha256: b88340de4eb5eb908f0387f61620a6b81cdf92dbb1f8d5c88a79716d426def8b`). Verified `Info.plist` (`one.kivilo.kivilo`, `1.0.2 (33)`, `DTSDKName=iphoneos27.2`, `DTSDKBuild=24B8118`, `DTPlatformVersion=27.2`, `DTXcode=2720`, `DTXcodeBuild=27B52`, `UIDeviceFamily=[1, 2]`, `MinimumOSVersion=15.0`), `shorebird.yaml` (`a0daf57d-bfa3-4ef5-8308-74e4167494e6`), `App.framework/App` embedding `kivilo.nottoosweetlabs.com`, zero `supabase` or `app_links` frameworks, strict deep `codesign` pass, and entitlements (`aps-environment: production`, `get-task-allow: false`, `application-identifier: 4N9TA3WSYM.one.kivilo.kivilo`).
- Apple validation & App Store Connect: `altool` validation (`27.10.4 (2.2)`), package upload (`delivery-uuid: 0342d845-9c8e-4721-8695-7bfb37b81650`, `31,652,839` bytes), and server build status wait all completed `VALID` (`APP_STORE_ELIGIBLE`) with zero errors and zero `ITMS-90725` or other ITMS warnings. Updated build `33` (`usesNonExemptEncryption: false`, `betaGroups: []`, `iconAssetToken` present), attached build `33` to `appStoreVersion` `0f974e1d-caf6-4bf8-93c5-59de24a76a0b` (`1.0.2`, `PREPARE_FOR_SUBMISSION`, `releaseType: AFTER_APPROVAL`, `submittedForReview: false`), and confirmed `1.0.1 (31)` remains `READY_FOR_SALE`.
- Patching note: future Shorebird patches targeting `1.0.2+33` must export `DEVELOPER_DIR=/Users/liguro/Applications/Xcode-27.2.app/Contents/Developer`, while keeping default `/Applications/Xcode.app` on Xcode 26.1.1 for legacy builds.

## iOS 1.0.2 (32) Native Build Staged on App Store Connect (Not Submitted for Review), 7 December 2026
Built, verified, uploaded, and staged Kivilo **1.0.2 (32)** in App Store Connect from shipped `main` commit `a940b88` on isolated release branch `release/kivilo-ios-102-32` (`ecbf545`), leaving production release untouched (`PREPARE_FOR_SUBMISSION`, `releaseType: AFTER_APPROVAL`, ready for owner review and Submit for Review).
- Native updates on `release/kivilo-ios-102-32` (`9e00b6e`, `d86fe1d`, `ecbf545`): replaced the legacy pink-dot iOS app icons with `15` flattened opaque 24-bit RGB Open Door `AppIcon.appiconset` PNGs and `3` rounded Open Door `LaunchImage.imageset` PNGs (`marketing/design/render-ios-icons.mjs`); resynced `ios/Podfile.lock` (`pod install`), dropping legacy `app_links` and `shared_preferences_foundation` pods; and fixed `ios/Runner/RoomPlanBridge.swift` (`import simd` inside `#if canImport(RoomPlan)` and removed redundant `, NSCoding` conformance on `RoomPlanScanViewController`).
- Verification: `flutter analyze` (`No issues found!`) and `flutter test` (`781/781` passed) in `.worktrees/release-ios-102-32/mobile`; IPA `mobile/build/release-artifacts/ios/build32/kivilo.ipa` (`31M`, `sha256: 3aa45babdb10b799de20e8cc2c85cfc636831610b7f9c88e18b2b92a4a990a1b`) verified with `App.framework` embedding `kivilo.nottoosweetlabs.com`, `one.kivilo.kivilo` `1.0.2 (32)`, `codesign --verify --deep --strict` valid on disk, `aps-environment: production`, `get-task-allow: false`, and zero `supabase` or `app_links` frameworks.
- Shorebird & App Store Connect: Shorebird release `1050131` (`1.0.2+32`, Flutter `3.47.2`, active, managed patch signing). Uploaded build `32` (`49643502-30b1-47fc-9d02-3bb7ace49bf5`, `VALID`, `usesNonExemptEncryption: false`), created `appStoreVersion` `0f974e1d-caf6-4bf8-93c5-59de24a76a0b` (`1.0.2`), attached build `32`, updated globalized `en-GB` copy (`mobile/store/submission/apple-listing-en-GB.json`) + editable `appInfoId` `6b38325c-17e2-4bd4-9410-b1d2b12c4d09` (`subtitle: "Rental Handovers & AI Staging"`), removed legacy `APP_IPHONE_61`, and uploaded `6/6` `APP_IPHONE_67` (`1290x2796`, set `ce511f1a-3a49-40ea-a2bf-3f5d5f967e7f`, `COMPLETE`) + `6/6` `APP_IPAD_PRO_3GEN_129` (`2064x2752`, set `13696507-ea10-4819-ab51-03e671197711`, `COMPLETE`) screenshots (`docs/ux/store-screenshots-ipad-20261207.png`), with `submittedForReview: false`.

## Welcome Tour, Marketing Demo, Guide & FAQ Image Speedup, 6 December 2026
Compressed all 32 static onboarding, marketing-demo, and guide JPEGs in place (`2,093.6 KB` to `1,288.9 KB`, `38.4%` saved via progressive LANCZOS optimization at the existing URL paths), added 30-day CDN `Cache-Control` headers (`public, max-age=604800, s-maxage=2592000, stale-while-revalidate=31536000`) on `/(onboarding|guides|marketing-demo)/:file`, preloaded the 4-room marketing demo pairs on web, and upgraded Flutter `PhotoCache` and tour/guide/FAQ screens so images warm in parallel ahead of user taps, read and decode concurrently without blocking `flush: true` calls, decode cleanly at device-pixel `cacheWidth`, display gallery thumbnails cleanly while full images resolve, and persist public static assets across sign-out in `public-media`.
- Source & deploys: `main` commit `1c5dd55`, deployed to Vercel Production (`dpl_976FHLcq6Bu1x8mRrYe5AXNtwkPi`, `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`, live `sin1` `HTTP/2 200` `x-vercel-cache: HIT` with `s-maxage=2592000` on `/onboarding/welcome-handover.jpg` `38,313 bytes`, `/guides/handover-check-in-out-thumb.jpg` `25,840 bytes`, and `/marketing-demo/bedroom-before.jpg` `70,969 bytes`).
- Verification: `pnpm typecheck`, `pnpm exec eslint --max-warnings 0 src`, `69/69` Vitest (`436/436` tests), `pnpm build`, `flutter analyze` (`0` issues), `781/781` Flutter tests on `main`, `50/50` targeted tests across each of the 3 release branches, `0` native/pubspec diffs, `0` newly added Material icons, and `0` forbidden punctuation.
- Android `1.0.1+31` (`release/kivilo-next-android31` `37714d2`): Shorebird patch `#65` (`id: 883554`, `arm` `3,072,377 bytes` / `2.93 MB`, `aarch64` `2,874,991 bytes` / `2.74 MB`, `x86_64` `2,900,696 bytes` / `2.77 MB`), `channel: stable`, `rollout_percentage: 100.0`, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs vs `121` base (`ADDED_IN_PATCH: []`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `4b0a27f`): Shorebird patch `#66` (`id: 883575`, `aarch64` `2,837,143 bytes`), `channel: stable`, `rollout_percentage: 100.0`, `is_rolled_back: false`, verified `App.framework/App` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs vs `121` base (`ADDED_IN_PATCH: []`), confirmed `FirebaseCoreInternal.HeartbeatController` and `Runner` UUID/DWARF diff only.
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `8b04fc2`): Shorebird patch `#46` (`id: 883592`, `aarch64` `3,400,362 bytes`), `channel: stable`, `rollout_percentage: 100.0`, `is_rolled_back: false`, verified `App.framework/App` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `116` glyphs vs `119` base (`ADDED_IN_PATCH: []`), confirmed `FirebaseCoreInternal.HeartbeatController` and `Runner` UUID/DWARF diff only.

## Clean Unobstructed Floor Plans, Separate Property Details & Urgency-Ordered Up Next, 6 December 2026
Delivered three coordinated upgrades across web (`my.kivilo.app`), backend, and all three Shorebird mobile builds: (1) removed all floor plan pin overlays, numbered dots, `Edit pins`, and pin-creation buttons across viewers, check-in/check-out (`Room list` default tab, `Floor plan` second as clean visual reference), room sheets, signed/shared reports, and public listings while keeping multi-level tabs, pinch-to-zoom, open full size, compact PDF launch cards, and backend pin compatibility (and clearing `36` test `FloorPlanPin` rows on prod dev properties so `6` real plans render clean immediately); (2) deduplicated the `Floor plans` heading and separated `Property details` (`PATCH /api/v1/properties/[id]/details`, `PropertyDetailsScreen`, `PropertyDetailsCard`) from `Tenancy details`; and (3) aligned Home `Up next` card borders with pills (`white @ 0.03` and `20px` radius in dark mode, borderless in light mode) and ranked `Up next` by true operational urgency (past-due check-outs/deadlines promoted first in red, then repairs and action items, time-sensitive deadlines/client checks/listing enquiries, drafts and seen maintenance, later items, and waiting).
- Source & deploys: `main` commit `5aa4ea2`, deployed to Vercel Production (`dpl_4AkTpNXkREzbmQvBFSozeNzK7CWt`, `https://my.kivilo.app`, live `sin1` checks returning `200` on `/login` and `/api/v1/app-config`, `401` on `/api/v1/home` and `PATCH /api/v1/properties/test/details`).
- Verification: `pnpm typecheck`, `pnpm exec eslint` with zero warnings on `src`, `69/69` Vitest (`436/436` tests), `pnpm build`, `flutter analyze` (`0` issues), `778` Flutter tests on `main`, `100/100` targeted tests across each of the 3 release branches, dark+light visual board (`docs/ux/kivilo-upnext-polish-20261206.png` and `docs/ux/kivilo-real-floorplans-20261206.png`), `0` native diffs, `0` newly added Material icons, and `0` forbidden punctuation.
- Android `1.0.1+31` (`release/kivilo-next-android31` `2e42680`): Shorebird patch `#63` (`id: 883269`, `arm` `2.92 MB`, `aarch64` `2.74 MB`, `x86_64` `2.76 MB`), `channel: stable`, `rollout_percentage: 100`, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs vs `121` base (`ADDED_IN_PATCH: []`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `86ff3e8`): Shorebird patch `#64` (`id: 883296`, `aarch64` `2.68 MB`), `channel: stable`, `rollout_percentage: 100`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs vs `121` base (`ADDED_IN_PATCH: []`), confirmed `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF diff only.
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `df0186b`): Shorebird patch `#45` (`id: 883309`, `aarch64` `3.24 MB`), `channel: stable`, `rollout_percentage: 100`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `116` glyphs vs `119` base (`ADDED_IN_PATCH: []`, `Icons.photo_outlined` preserved, `listing_blast_section.dart` adapted without `gal`), confirmed `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF diff only.

## S$49 Pro Plan, Unlimited Active Properties, 100 AI Staging Credits & 50 GB Storage, 5 December 2026
Upgraded Kivilo Pro to S$49/seat/mo with unlimited active properties (`unlimitedProperties: true` in `/api/v1/me/plan` and billing status endpoints, keeping positive integer `limit` for backwards compatibility with older builds), `100` monthly AI virtual staging credits, and `50 GB` workspace storage per seat (`5` active properties, `1` staging credit, unlimited HDR, and `1 GB` on Free remain unchanged), while removing user-facing Stripe checkout/copy across `/account`, `/terms`, and `/privacy` and removing the paused unlimited client-checks claim from `/terms` and mobile billing copy.
- Source & deploys: `main` commit `cc387ab`, deployed to Vercel Production (`dpl_2W6WA82igHV6cEQPkEzf7t9trNFs`, `https://my.kivilo.app`, live `200` on `/terms`, `/privacy`, `/login`, `https://kivilo.nottoosweetlabs.com/api/v1/app-config`) and Cloudflare (`https://kivilo.app`, version `21c1ed29-5552-46dd-91f5-b6bae31e2918`, live `200` with `100 credits monthly`).
- Verification: `pnpm typecheck`, `pnpm exec eslint --max-warnings 0 src marketing scripts` (`0` warnings), `68/68` Vitest (`427/427`), `pnpm build`, `pnpm marketing:build` (`35/35`), `flutter analyze` (`0` issues), `766/766` Flutter tests on `main`, `97/97` targeted tests across all 3 release branches, and zero added banned punctuation (em/en dashes or middle dots).
- Android `1.0.1+31` (`release/kivilo-next-android31` `249f6bc`): Shorebird patch `#61` (`id: 880421`, `arm` `2.89 MB`, `aarch64` `2.73 MB`, `x86_64` `2.75 MB`), `channel: stable`, `rollout_percentage: 100`, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs (`ADDED_ICONS: []`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `e20e7b4`): Shorebird patch `#62` (`id: 880432`, `aarch64` `2.70 MB`), `channel: stable`, `rollout_percentage: 100`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs (`ADDED_ICONS: []`), confirmed `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF diff only.
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `b7e8750`): Shorebird patch `#44` (`id: 880445`, `aarch64` `3.22 MB`), `channel: stable`, `rollout_percentage: 100`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `116` glyphs (`ADDED_ICONS: []`, `Icons.photo_outlined` preserved), confirmed `FirebaseCoreInternal.HeartbeatController` + `Runner` UUID/DWARF diff only.

## Drop & Go Mass Virtual Staging, Smart Room Defaults & Batch Review/Export, 5 December 2026
Delivered 3-pillar "Drop & Go" mass virtual staging across web (`my.kivilo.app`), backend (`/api/v1/properties/[id]/marketing/stage-batch`), and all 3 Shorebird mobile targets (`BatchStagingComposerScreen`, `BatchStagingReviewScreen`, `MarketingPhotosScreen`, `src/components/marketing-batch-modals.tsx`, `src/lib/marketing-batch-defaults.ts`, `src/lib/zip.ts`): zero pre-pick room dialogs, 4-concurrent background uploads with live arm-and-go submission, smart per-room style defaults (`DAY_TO_DUSK` on balconies/exteriors, auto-skip kitchens/baths/utility with all-skipped safety fallback and 1-tap override + credit shortfall cap), mixed-style batch deduplication (`items: [{ assetId, style }]`), darkroom batch comparison review with include/exclude + 1-tap regenerate, and 1-click ZIP download on web / bulk library export on mobile.
- Source & web deploy: `main` commit `3b3b688`, deployed to Vercel Production (`dpl_8xz56uHnnbFVz2feZiheozd1xzp4`, live `POST /api/v1/properties/test/marketing/stage-batch` `401`).
- Verification: `pnpm typecheck`, `pnpm exec eslint --max-warnings 0 src marketing scripts` (`0` warnings), `69/69` Vitest (`432/432`), `pnpm build`, `flutter analyze` (`0` issues), `771/771` Flutter tests on `main` (`36/36` studio + screenshot tests across all 3 release worktrees), 5-panel dark/light UX board (`docs/ux/kivilo-batch-staging-v2-20261205.png`), zero added banned punctuation (em/en dashes or middle dots).
- Android `1.0.1+31` (`release/kivilo-next-android31` `f4c7098`): Shorebird patch `#59` (`id: 879998`, `arm` `2.89 MB`, `aarch64` `2.73 MB`, `x86_64` `2.73 MB`), `channel: stable`, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs (`ADDED_ICONS: []`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `3fc0e32`): Shorebird patch `#60` (`id: 880009`, `aarch64` `2.69 MB`), `channel: stable`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs (`ADDED_ICONS: []`), confirmed `FirebaseCoreInternal.HeartbeatController` + `Runner` native diff only.
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `dc680b3`): Shorebird patch `#43` (`id: 880026`, `aarch64` `3.23 MB`), `channel: stable`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `116` glyphs (`ADDED_ICONS: []`, `Icons.photo_outlined` preserved), confirmed `FirebaseCoreInternal.HeartbeatController` + `Runner` native diff only.

## Batch Virtual Staging & Durable Background Queue, 5 December 2026
Added one-shot batch virtual staging (up to 30 photos per batch) and a durable Postgres background job queue (`MarketingStagingJob`, 4 concurrent workers with self-chaining + 1-min `/api/internal/staging-jobs` cron rescue) across mobile and web, with automatic per-photo credit commit/refund, live progress UI, `STAGING_COMPLETE` push notifications (`?tab=photos`), and Batch Staging Tray UX.
- Source, migration & web deploy: `main` commit `a75c8bf`, PlanetScale migration `20261205110000_marketing_staging_jobs` (RLS enabled, `StagingCreditLedger.stagingJobId`, `NotificationKind.STAGING_COMPLETE`), deployed to Vercel Production (`dpl_2X97h3mWxnrVUyQ5YaoCSBBZ3j77`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`).
- Verification: Before/After 5-panel UX board (`docs/ux/kivilo-batch-staging-20261205.png`), `pnpm typecheck`, `eslint --max-warnings 0`, `66/66` Vitest (`419/419`), `pnpm build`, `flutter analyze` (`0` issues), `763/763` Flutter tests on `main`, and `33/33` marketing studio + screenshot tests + `ADDED: []` icons on all 3 release branches.
- Android `1.0.1+31` (`release/kivilo-next-android31` `ee6ae4c`): Shorebird patch `#57` (`id: 879240`, `arm` `2.88 MB`, `aarch64` `2.71 MB`, `x86_64` `2.71 MB`), `stable` at `100.0%`, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs (`ADDED: []` vs `350a538`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `5f8e392`): Shorebird patch `#58` (`id: 879253`, `aarch64` `2.65 MB`), `stable` at `100.0%`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `120` glyphs (`ADDED: []` vs `f783b7e`).
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `d68be71`): Shorebird patch `#42` (`id: 879261`, `aarch64` `3.22 MB`), `stable` at `100.0%`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` `116` glyphs (`ADDED: []` vs `01fc228`, `Icons.photo_outlined` preserved).

## Sleek 6-Line OTP Input & Clean Properties-to-Marketing Tab Jump, 5 December 2026
Replaced the boxed OTP field on mobile and web with 6 centered underline digit slots and eliminated the `Repairs` flash and page-sweep artifact when tapping `Marketing` directly from `Properties`.
- Source & web deploy: `main` commit `f56c5a0` (`mobile/lib/screens/sign_in_screen.dart`, `mobile/lib/screens/home_screen.dart`, `mobile/test/sign_in_otp_input_test.dart`, `mobile/test/kivilo_redesign_test.dart`, `src/components/login-form.tsx`), deployed to Vercel Production (`dpl_ix34LfX8NHiN9rqWcvhPyEpyXfCy`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`).
- Verification: visual 4-panel proof (`kivilo-otp-lines-20261205.png` across OLED Dark, Light, and error states), `pnpm typecheck`, `eslint`, `65/65` Vitest (`410/410`), `pnpm build`, `flutter analyze` (`0` issues), `+758` Flutter tests on `main`, and `22/22` targeted tests + `Icons.*` `ADDED: []` (`Icons.lock_outline` removed) on each release branch.
- Android `1.0.1+31` (`release/kivilo-next-android31` `350a538`): Shorebird patch `#55` (`id: 878887`, `arm` `2.80 MB`, `aarch64` `2.66 MB`, `x86_64` `2.68 MB`), `stable` at `100.0%`, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` SFNT `cmap` `ADDED: []` (`120` vs `121` in `4585109`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `f783b7e`): Shorebird patch `#56` (`id: 878901`, `aarch64` `2.63 MB`, `48.2%` Dart link share), `stable` at `100.0%`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` SFNT `cmap` `ADDED: []` (`120` vs `121` in `4585118`), confirmed `FirebaseCoreInternal.HeartbeatController` CocoaPods diff only (`0` native source changes).
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `01fc228`): Shorebird patch `#41` (`id: 878920`, `aarch64` `3.18 MB`, `37.2%` Dart link share), `stable` at `100.0%`, `is_rolled_back: false`, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` SFNT `cmap` `ADDED: []` (`116` vs `119` in `4183824`), confirmed `FirebaseCoreInternal.HeartbeatController` CocoaPods diff only (`0` native source changes).

## PlanetScale, Cloudflare R2 & Self-Hosted Auth Cutover, 5 December 2026
Cut over Kivilo production from Supabase to PlanetScale Postgres (`kivilo`, PS-5 `ap-southeast-1`, Postgres 18.7), Cloudflare R2 (`kivilo-captures`, APAC private bucket with 5-origin CORS), and self-hosted email OTP / JWT session auth (`AUTH_SECRET`), with zero Supabase client dependencies remaining in `src/` or `mobile/lib/`.
- Backend deployment: `main` commit `b4fff43` deployed to Vercel Production (`dpl_6Gqr8qaHTSJqHbn8SFQQQRmP4UDX`, `chewyuxis-projects/kivilo`), verified across `my.kivilo.app` and `kivilo.nottoosweetlabs.com` (`/login`, `/privacy`, `/terms`, `/api/v1/app-config` returning `200`, authenticated APIs returning `401` unauthenticated, `/api/auth/otp/verify` validating input).
- Live data & storage parity: copied `1,710` / `1,710` objects (`480,449,949` bytes / `458.19 MiB`) from Supabase `captures` to Cloudflare R2 `kivilo-captures`, atomically migrated `5,643` rows across `72` tables (`24` `AuthUser` rows, `20` / `20` linked to `Stakeholder.authUserId`, `19` self-FK links, plus `8` `StagingCreditLedger` and `16` `MarketingAsset.sizeBytes` backfills), verified `72` / `72` canonical SHA-256 table digests and `1,661` / `1,661` active DB storage refs in R2.
- Android `1.0.1+31` (`release/kivilo-next-android31` `2902da0`): Shorebird patch `#53` (id `877983`, `arm` `2.80 MB`, `aarch64` `2.69 MB`, `x86_64` `2.69 MB`), `stable` at `100.0%` rollout, `is_rolled_back: false`, verified `libapp.so` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` SFNT `cmap` `ADDED: []` (`120` vs `121` in `4585109`).
- iOS `1.0.1+31` (`release/kivilo-next-ios31` `3d06dcc`): Shorebird patch `#54` (id `878007`, `aarch64` `2.62 MB`), `stable` at `100.0%` rollout, `is_rolled_back: false`, `48.6%` Dart link share across auth/SSE swap, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` SFNT `cmap` `ADDED: []` (`120` vs `121` in `4585118`), confirmed `FirebaseCoreInternal.HeartbeatController` CocoaPods diff only (`0` native source changes).
- iOS `1.0.0+26` (`release/kivilo-next-ios26` `13a723b`): Shorebird patch `#40` (id `878036`, `aarch64` `3.18 MB`), `stable` at `100.0%` rollout, `is_rolled_back: false`, `37.5%` Dart link share, verified `App.framework` embeds `kivilo.nottoosweetlabs.com`, `MaterialIcons-Regular.otf` SFNT `cmap` `ADDED: []` (`116` vs `119` in `4183824`), confirmed `FirebaseCoreInternal.HeartbeatController` CocoaPods diff only (`0` native source changes).
- Pending cleanups (kept active for rollback until phone check): legacy `SUPABASE_*` Vercel vars and Supabase Pro subscription; also run `scripts/provision-store-reviewer.ts` against production and ship fresh native store builds (to remove `supabase_flutter` / `app_links` native frameworks) on next release.

## Visual Guides, 3:4 Portrait Thumbnails, FAQs & Unified Typography, 4 December 2026

Source commit on `main`: `3863517`. Deployed to Vercel Production `https://kivilo-2644mtyg4-chewyuxis-projects.vercel.app` (`dpl_F5tr4PX12eNpm2UffCJms4bvYpMX`, `sin1`, aliases `https://my.kivilo.app` and `https://kivilo.nottoosweetlabs.com`) and Cloudflare `https://kivilo.app` (version `569695dc-c631-4ec8-8898-1680a7513247`). Visual proof boards: [kivilo-guides-faqs-typography-mobile-20261204.png](../docs/ux/kivilo-guides-faqs-typography-mobile-20261204.png) and [kivilo-guides-faqs-typography-web-20261204.png](../docs/ux/kivilo-guides-faqs-typography-web-20261204.png).

- **Real screen visuals & 3:4 portrait thumbnails (`public/guides/*.jpg`, `public/guides/*-thumb.jpg`, `scripts/prepare-marketing.mjs`):** Added 11 `1200x760` screen preview cards and 11 `600x800` `3:4` single-screen thumbnails rendered from Kivilo's real Light-mode screens, wired into mobile `GuidesScreen` (`66x88` list thumbs, `16:10` zoomable detail previews, and `Guides` / `FAQs` switcher + Home Support footer `FAQs`), web `/support` (`SupportGuidesClient` + `#faqs` + `KIVILO_SUPPORT_PLAYBOOK`), and `kivilo.app` (`3:4` `/guides` cards, article figures, and landing `#questions` FAQ screens).
- **Consistent integer typography & punctuation cleanup (`mobile/lib/ui/kivilo_theme.dart`, `src/app/support/`, `marketing/` CSS modules):** Unified Light/Dark Flutter `TextTheme` roles on clean integer sizes (`30, 24, 22, 20, 16, 15, 16, 14, 12, 14, 12, 11` plus `listTileTheme` `16`/`12`) and removed `.5` overrides across 13 mobile UI files; standardized web `/support` on `text-xl`/`text-base`/`text-sm`/`text-xs`; unified `kivilo.app` body copy at `18px` / `1.65` with consistent section `h2` scale (`clamp(32px, 3.5vw, 44px)`); zero em/en dashes or decorative middle dots.
- **Checks & verification:** `pnpm typecheck`, `pnpm exec eslint src marketing scripts` (`0` errors, `0` warnings), `61/61` Vitest (`396/396`), `pnpm build`, `pnpm marketing:build` (`35/35` routes), `flutter analyze` (`0` issues on `main` and all 3 release worktrees), `749/749` Flutter tests on `main` (`26/26` targeted tests on each of the 3 release worktrees), zero native/pubspec diffs, live HTTP `200` on `https://my.kivilo.app/support` and all `22` `/guides/*.jpg` files plus `https://kivilo.app`, `/guides`, and checklist guides, OpenType `cmap` audit (`ADDED_IN_PATCH: []`: `120` vs `121` on `android31` & `ios31`, `116` vs `119` on `ios26`), and AOT snapshot verification (`kivilo.nottoosweetlabs.com` & `ezisetpbwmentmdqvdjz.supabase.co`).
- **Live Shorebird `stable` patches (`100%` rollout, `is_rolled_back: false`):**
  - Android `1.0.1+31` (`release/kivilo-next-android31` at `0817a57`): Patch `#51` (`id: 875895`, `link_key: 0817a57f14f310a126c662472e8709b4fd1dd437`, `arm`/`aarch64`/`x86_64`)
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` at `63c8652`): Patch `#52` (`id: 875944`, `link_key: 63c865239ba4396ed697ab49e04cb7f30aadc019`, `aarch64`, `51.2%` shared Dart)
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` at `705e5ff`): Patch `#39` (`id: 876009`, `link_key: 705e5ff2c108647ca9edf19abf5150d4988e27a9`, `aarch64`, `39.1%` shared Dart)

## Campaign deletion, profile & branding, global search drawer & cleaner Home cards, 4 December 2026

Source commits on `main`: `ca301ac` (Android `1.0.1+31` previously patched at `#48`; now included on iOS `1.0.1+31` and `1.0.0+26` alongside `7b5887c`) and `7b5887c`. Deployed to Vercel Production `https://kivilo-n0iwbgpdj-chewyuxis-projects.vercel.app` (alias `https://my.kivilo.app`; live probes `GET /account/profile` HTTP `307`, `PATCH /api/v1/me` HTTP `401`, `DELETE /api/v1/properties/probe-id/marketing` HTTP `401`). Visual proof board: [kivilo-features-wave-20261204.png](../docs/ux/kivilo-features-wave-20261204.png).

- **Delete marketing campaigns (`src/lib/marketing-media.ts`, `DELETE /api/v1/properties/[id]/marketing`, `/studio`, `/properties/[id]/marketing`, `StudioScreen`, `MarketingPhotosScreen`):** Removes listing and campaign media, queues `StoragePurge`, and records `MARKETING_CAMPAIGN_DELETED` while preserving the property, tenancies, and handover reports.
- **Profile & branding management (`src/lib/account-profile.ts`, `PATCH /api/v1/me`, `/account/profile`, `ProfileBrandingScreen`, `SettingsScreen`, `KiviloAccountDrawer`):** Full-screen identity and report header management with live watermark/report preview card, allowing independent name, phone, and country edits without requiring an agency name.
- **Phantom-style global search & decluttered Home cards (`mobile/lib/ui/kivilo_search_sheet.dart`, `mobile/lib/screens/home_screen.dart`, `mobile/lib/screens/property_card.dart`, `src/lib/property-work.ts`):** Replaced the top-jumping inline search bar with a bottom-input search drawer filtering `All`, `Properties`, and `Campaigns` across addresses, landlords, tenants, teams, stages, and campaigns; removed the redundant tenant/team/agent line from Home `PropertyCard` rows.
- **Checks & verification:** `pnpm typecheck`, `pnpm exec eslint src/` (`0` warnings), `Vitest` (`58` files, `385` tests passed), `next build`, `flutter analyze` (`0` issues on `main` and all 3 release worktrees), `746` Flutter tests on `main` (`34/34` on `android31` & `ios31`, `61/61` on `ios26`), zero native/pubspec diffs, zero added middle dots or dashes, OpenType `cmap` audit (`ADDED_IN_PATCH: []`, font asset shrunk strictly as subset on all 3 binaries), and AOT snapshot verification (`kivilo.nottoosweetlabs.com` & `ezisetpbwmentmdqvdjz.supabase.co`).
- **Live Shorebird `stable` patches (`100.0%` rollout, `is_rolled_back: false`):**
  - Android `1.0.1+31` (`release/kivilo-next-android31` at `a48af9e`): Patch `#49` (`id: 875109`, `link_key: a48af9e6745cb2f8c36da296821db190edb18b1b`, `arm`/`aarch64`/`x86_64`)
  - iOS `1.0.1+31` (`release/kivilo-next-ios31` at `f09eb6d`): Patch `#50` (`id: 875143`, `link_key: f09eb6d52ca1ed13c81e0121b81a25284cc427d8`, `aarch64`, `51.5%` shared Dart)
  - iOS `1.0.0+26` (`release/kivilo-next-ios26` at `7692496`): Patch `#38` (`id: 875168`, `link_key: 7692496242f5843b1fb897650961906c21dac016`, `aarch64`, `39.3%` shared Dart)

## Dot-free filter pills, Up next counts & card copy, 4 December 2026

Source commit on `main`: `181426d`. Before and after visual proof board: [kivilo-dotfree-filters-20261204.png](../docs/ux/kivilo-dotfree-filters-20261204.png).

- **Muted tabular counts in pills and tabs (`mobile/lib/ui/kivilo_components.dart`, `mobile/lib/ui/kivilo_view_tabs.dart`, `mobile/lib/screens/property_screen.dart`, `mobile/lib/screens/properties_screen.dart`):** Added optional `counts` props rendering a 6px gap and muted `tabularFigures` count beside the pill or tab label instead of middle dots (e.g. `Maintenance log 2`, `In progress 2`). Routine pills stay word-only.
- **Dot-free Home cards, `PropertyCard` & Welcome eyebrows (`mobile/lib/screens/home_screen.dart`, `mobile/lib/screens/property_card.dart`, `mobile/lib/ui/app_welcome_drawer.dart`):** Separated `Up next` card counts (`Needs action 2`, `Maintenance log 2`, `Coming up 1`, `Waiting 1`, `Client checks 2`) cleanly from titles, replaced middle dots on `HomeScreen` subtitles and `PropertyCard` metadata/micro-pills with commas or parentheses, and updated Welcome slide eyebrows to spaced `01  HANDOVERS`, `02  MARKETING`, and `03  REPAIRS & HELP`.
- **Checks & verification:** `flutter analyze` (`0` issues), `flutter test` (`737` passed, `0` failed, `0` skipped), `RENDER_STAGE=1` screenshot suite (`4/4`), `63/63` targeted tests across all 3 release worktrees with zero native diffs, OpenType `cmap` audit (`ADDED_IN_PATCH: []` on all 3 releases), AOT host verification (`kivilo.nottoosweetlabs.com` & `ezisetpbwmentmdqvdjz.supabase.co`), and zero em/en dashes.
- **Live Shorebird `stable` patches (`100.0%` rollout, `is_rolled_back: false`):**
  - Android `1.0.1+31`: Patch `#46` (`id: 874499`, `link_key: 05316d6d30f74f4f8051f462c26c7c9b949008d3`, `arm`/`aarch64`/`x86_64`)
  - iOS `1.0.1+31`: Patch `#47` (`id: 874514`, `link_key: bdd547d3a30aef33fb2cb5e1fdb3bbb056a45367`, `aarch64`)
  - iOS `1.0.0+26`: Patch `#37` (`id: 874528`, `link_key: 6db974eb2dcd0ff7d94861cb43b227317836db37`, `aarch64`)

## Illustrated welcome slides, Maintenance log hub & Property section pills · 4 December 2026

Source commits on `main`: `951fdb0` and `f1045cb` (deployed to Vercel Production `https://kivilo-f21zk7kse-chewyuxis-projects.vercel.app`, alias `https://my.kivilo.app`, serving `public/onboarding/welcome-handover.jpg` and `public/onboarding/welcome-tenancy.jpg`). Visual proof board: [kivilo-welcome-maintenance-20261204.png](../docs/ux/kivilo-welcome-maintenance-20261204.png).

- **Illustrated Welcome Slides 1 & 3 + tighter copy (`mobile/lib/ui/app_welcome_drawer.dart`, `public/onboarding/welcome-handover.jpg`, `public/onboarding/welcome-tenancy.jpg`):** Replaced text-heavy icon-square cards with bespoke charcoal/rose editorial 3D illustrations hosted on `my.kivilo.app` (verified HTTP `200`, zero new Material icons, graceful gradient/icon offline fallback) and trimmed every slide to a short 2-line subtitle.
- **Maintenance log hub & rename (`mobile/lib/screens/maintenance_hub_screen.dart`, `mobile/lib/screens/home_screen.dart`, `mobile/lib/ui/kivilo_drawer.dart`, `mobile/lib/ui/kivilo_speed_dial.dart`, `mobile/lib/l10n/app_{en,zh,th}.arb`):** Renamed `Maintenance` to `Maintenance log` (`维修记录`, `บันทึกการซ่อมบำรุง`), surfaced `Maintenance log` with open-repair counts on Home (`Up next`), in the account drawer, and via `Log repair` in the `+` speed dial, backed by `MaintenanceHubScreen` (`tenancyWork`) to jump into any property's log or open `+ Log a repair`.
- **Property section-jump pills (`mobile/lib/screens/property_screen.dart`, `mobile/lib/screens/tenancy_screen.dart`):** Added a pinned top pill bar (`Overview`, `Reports`, `Floor plans`, `Maintenance log`, `Assets`, `More`) with scroll-spy highlighting and smooth `Scrollable.ensureVisible` section jumps.
- **Checks & verification:** `flutter analyze` (`0` issues), `flutter test` (`737` passed, `0` failed, `0` skipped), OpenType `cmap` audit (`ADDED_IN_PATCH: []` on all 3 releases), AOT host verification (`kivilo.nottoosweetlabs.com` & `ezisetpbwmentmdqvdjz.supabase.co`).
- **Live Shorebird `stable` patches (`100.0%` rollout, `is_rolled_back: false`):**
  - Android `1.0.1+31`: Patch `#44` (`id: 874305`, `link_key: 4114fa170786119340870e078f01afaa071fc4f2`, `arm`/`aarch64`/`x86_64`)
  - iOS `1.0.1+31`: Patch `#45` (`id: 874314`, `link_key: d2789338cff3e4baff4c8ff55b16ff3ac90f4eee`, `aarch64`)
  - iOS `1.0.0+26`: Patch `#36` (`id: 874403`, `link_key: 086472a6bc54d64386d26d246ba3bd9e1dc792ed`, `aarch64`)

## AI support desk, 10 agent guides, calm refresh & 4-room walkthrough · 4 December 2026

Source commit on `main`: `8154d47` (deployed to Vercel Production `https://kivilo-18dbfzovo-chewyuxis-projects.vercel.app`, alias `my.kivilo.app`, with migration `20261204000000_support_and_ai_insights` RLS-verified and `BASED_AI_API_KEY` set). Visual comparison: [kivilo-walkthrough-support-guides-20261204.png](../docs/ux/kivilo-walkthrough-support-guides-20261204.png).

- **Minimal UI shift on Home (`home_screen.dart`):** Removed the temporary `"Refreshing tasks..."` status strip during background refreshes so saved work never jumps while loading fresh data.
- **10 plain-English agent guides (`kivilo_guides.dart`, `guides_screen.dart`, `src/lib/guides-catalog.ts`, `/support`):** Added searchable step-by-step guides covering handovers, check-out evidence, virtual staging & portals, floor plans, offline capture, repairs & deposits, tenancy sharing & renewals, teams & branding, CDD/TSFA checks, and plans/billing across web and mobile (`"Welcome tour"` replay button + bottom support sheet entry).
- **Teasa-style AI Support Bot, Staff Inbox & Frontier Ops Reviews (`SupportCase`, `SupportMessage`, `AdminAiDigest`, `src/lib/support*.ts`, `src/lib/admin-ai-review.ts`, `support_chat_screen.dart`, `/admin/support`):** Ported Teasa's BM25 + Damerau-Levenshtein typo-tolerant guide retriever (`KIVILO_SUPPORT_PLAYBOOK` + 10 guides), added Kivilo AI chat responses with `AI` vs `Staff` chips, quiet post-handoff holding line, push/email reply notifications (`SUPPORT_REPLY`), Telegram/email owner alerts (`src/lib/support-alerts.ts`), anonymized daily `admin-ai-review` cron (`0 1 * * *`) & manual trigger on `/admin` via `anthropic/claude-opus-4.6` / `claude-sonnet-4.6` (`ai.based.one` primary, `GEMINI_API_KEY` `gemini-3.5-flash-lite` fallback), plus expanded mobile/web funnel tracking.
- **Original 4-room Singapore Demo & Pop-Up Walkthrough Drawers (`public/marketing-demo/*.jpg`, `marketing_walkthrough_drawer.dart`, `app_welcome_drawer.dart`, `studio_screen.dart`, `marketing-demo-showcase.tsx`):** Replaced real-unit demo photos with 4 synthetic pixel-locked Singapore pairs (`bedroom`, `living`, `kitchen`, `yard`), unified light/dark surface cards (removing the mismatched dark card on light canvas and permanent top-right `"See demo"` toggle), and presented interactive walkthroughs via one-time pop-up drawers (`AppWalkthrough` / `kivilo.marketingWalkthroughSeen`).
- **Verification at `8154d47`:** `pnpm typecheck`, `pnpm build`, `npx eslint src`, `57/57` Vitest files (`381/381` tests), `flutter analyze` (0 issues), `736/736` Flutter tests (plus `62/62` targeted tests in each isolated patch worktree), OpenType `cmap` check confirming `ADDED_IN_PATCH: []` across all 3 binaries, zero native iOS/Android diffs, 0 em dashes, live `my.kivilo.app` probes (`200` on all 8 demo JPEGs + `/support`, `401` on `/api/v1/support` + `/api/v1/admin/ai-review`), and Shorebird AOT checks verifying `kivilo.nottoosweetlabs.com` and `ezisetpbwmentmdqvdjz.supabase.co`.

| Build target | Branch commit / `link_key` | Shorebird patch | Channel & rollout |
| :--- | :--- | :--- | :--- |
| Android `1.0.1+31` (`release/kivilo-next-android31`) | `7a00e60` (`7a00e601ee9897340cabf65bd367f31ab7941475`) | `#41` (id `873081`) | `stable`, `100%`, not rolled back |
| iOS `1.0.1+31` (`release/kivilo-next-ios31`) | `67a6e90` (`67a6e904106a3dca409b0ee4eb0cef1f4eba0447`) | `#42` (id `873127`) | `stable`, `100%`, not rolled back |
| iOS `1.0.0+26` (`release/kivilo-next-ios26`) | `a74bab7` (`a74bab7250e70fd91f83ffc605256be30f8f4d6e`) | `#35` (id `873149`) | `stable`, `100%`, not rolled back |

## Building monograms & drawer z-order · 3 December 2026

Source commit on `main`: `c559a42`. Visual comparison: [kivilo-monograms-drawer-20261203.png](../docs/ux/kivilo-monograms-drawer-20261203.png).

- Replaced generic `Icons.home_outlined` placeholders on photo-less `PropertyCard` tiles with deterministic 2-letter building monograms (`propertyMonogram`) and a 6-hue dark/light tint palette (`48x48` squircle, `14px` radius, `1px` tinted border).
- Fixed `KiviloAccountDrawer` z-order by placing the Home `Stack` + `KiviloFloatingSpeedDial` inside `Scaffold.body` and dismissing any open speed dial on drawer change, so the account sidebar slides cleanly in front of the bottom search bar.
- Verification at `c559a42`: `flutter analyze` passed with 0 issues, `731/731` Flutter tests passed, OpenType `cmap` check confirmed zero added Material glyphs (`ADDED_IN_PATCH: []`) across all 3 binaries, zero native iOS/Android diffs, and Shorebird AOT checks verified `kivilo.nottoosweetlabs.com` and `ezisetpbwmentmdqvdjz.supabase.co`.

| Build target | Branch commit / `link_key` | Shorebird patch | Channel & rollout |
| :--- | :--- | :--- | :--- |
| Android `1.0.1+31` (`release/kivilo-next-android31`) | `7769c40` (`7769c400a881bc04e40d2dc1ebc5f1e3c423283e`) | `#39` (id `872696`) | `stable`, `100%`, not rolled back |
| iOS `1.0.1+31` (`release/kivilo-next-ios31`) | `8fc287a` (`8fc287aab2d14b1695d4739986daccc8f958a6bc`) | `#40` (id `872726`) | `stable`, `100%`, not rolled back |
| iOS `1.0.0+26` (`release/kivilo-next-ios26`) | `907a4fb` (`907a4fb56c8266f5ee283f67a4d14d301fe3f09d`) | `#34` (id `872771`) | `stable`, `100%`, not rolled back |

## Calm 2-section Home, Up next carousel & monochrome filters · 3 December 2026

Decluttered mobile Home / Properties (`bcca7ff`) across all three live builds with STABLE Shorebird OTA patches ([Before / After / Phantom board](../docs/ux/kivilo-clean-home-20261203.png)).

- **Phantom 2-section rhythm (`home_screen.dart`):** Replaced the 6-layer KPI box grid, vertical stacked alerts, and separate pulse-pill bar with a sleek `40px` top pill bar + neutral avatar and one quiet **Up next >** header with a single-color portfolio summary line and a `268px` horizontal peeking carousel showing only non-zero drafts, repairs, renewals, waiting signatures, or client checks.
- **Portfolio list & monochrome filter pills (`kivilo_components.dart`, `kivilo_theme.dart`, `property_card.dart`):** Added the `Portfolio` (`22pt`) section heading with count-free filter pills (`All`, `Ready to lease`, `Awaiting signatures`, etc.) highlighted in high-contrast monochrome (white on black in Dark mode) instead of extra pink pills, toned down Dark amber from `#F59E0B` to warm gold `#E5A93C`, removed corner pink dot badges from `_Cover` (`48x48` squircles), and calmed row metadata weight.
- **Tight bottom bar edge fade (`kivilo_speed_dial.dart`):** Sized floating `[ Search Kivilo ]` and `+` controls to `54px` inside a bar-height-only canvas gradient (`stops: [0.0, 0.32, 0.68]`) so scrolled text never bleeds through the gap between the pill and `+` while keeping the canvas above clear.
- **Verification & OTA safety:** `flutter analyze` (0 issues), `729/729` Flutter unit/widget tests passing, OpenType `cmap` diff `ADDED_IN_PATCH: []` on every binary (`120` vs `121` on build 31, `116` vs `119` on build 26), zero native iOS diffs (`git diff` empty before CocoaPods rebuild confirmation), `0` em dashes in added diffs, and all AOT snapshots verified `kivilo.nottoosweetlabs.com` + `ezisetpbwmentmdqvdjz.supabase.co`. Note: iOS `1.0.1+31` shared `51.4%` Dart code and iOS `1.0.0+26` shared `39.4%`.

| Distribution | Release | Live STABLE patch | Branch commit | AOT snapshot check |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | #37 (`872506`) | `release/kivilo-next-android31` (`cf62709`) | Verified (`libapp.so`) |
| iPhone build 31 | 1.0.1+31 | #38 (`872531`) | `release/kivilo-next-ios31` (`da4f071`) | Verified (`App`) |
| Public App Store iPhone build 26 | 1.0.0+26 | #33 (`872560`) | `release/kivilo-next-ios26` (`e681283`) | Verified (`App`) |

## Dark default, look chooser, animated speed-dial & dashboard refresh · 3 December 2026

Shipped mobile polish (`9e21c21`) across all three live builds with STABLE Shorebird OTA patches (`docs/ux/kivilo-dark-motion-20261203.png`).

- **Dark Mode default & first-launch look chooser (`kivilo_theme.dart`, `appearance_onboarding_screen.dart`, `main.dart`):** Switched the default appearance to OLED Dark (`ThemeMode.dark`) with soft rose (`#F59BC0`) active top pill styling matching the `+` circle, moved `Dark` first in `SettingsScreen`, and added `AppearanceOnboardingScreen` ("Choose your look" / "You can switch anytime in Settings.") with live interactive Dark/Light mini-phone preview cards on initial launch before auth.
- **Animated speed-dial & clean bottom search bar (`kivilo_speed_dial.dart`):** Replaced the static backdrop + search fog vignette with `KiviloFloatingSpeedDial`, removing the vignette band completely and adding spring-animated `+` to `x` rotation (`pi / 4`), frosted `BackdropFilter` fade, and staggered action rows (`340ms` forward / `210ms` reverse) with haptic feedback and Reduce Motion support.
- **Scaled controls, `PageView` slide nav, dashboard tiles & `Support` footer (`home_screen.dart`, `property_card.dart`, `kivilo_components.dart`):** Replaced `IndexedStack` with horizontal swipeable `PageView` (`280ms easeOutCubic`), restored the 2x2 portfolio summary grid (`Needs action`, `Renewals`, `Signatures`, `Repairs`), scaled up pills, headers (`34pt`), rows (`56x56`), and hero CTAs (`56px`), added the Phantom-style `"Create your first property"` empty-portfolio card, and added the bottom `Support` section (`View guides`, `Chat with us`, `Privacy & terms`).
- **Verification & OTA safety:** `flutter analyze` (0 issues), `729/729` Flutter unit/widget tests, pure-Python OpenType cmap diff verified `ADDED_IN_PATCH: []` on every binary (`120` vs `121` on build 31, `116` vs `119` on build 26), zero native iOS diffs (`git diff` empty before CocoaPods `FirebaseCoreInternal` recompile prompt), `0` em dashes, and all AOT snapshots verified `kivilo.nottoosweetlabs.com` + `ezisetpbwmentmdqvdjz.supabase.co`. Note: `1.0.1+31` (iOS) shared `50.9%` Dart code and `1.0.0+26` shared `39.4%`.

| Distribution | Release | Live STABLE patch | Branch commit | AOT snapshot check |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | #35 (`872364`) | `release/kivilo-next-android31` (`6bc19a0`) | Verified (`libapp.so`) |
| iPhone build 31 | 1.0.1+31 | #36 (`872400`) | `release/kivilo-next-ios31` (`381b985`) | Verified (`App`) |
| Public App Store iPhone build 26 | 1.0.0+26 | #32 (`872433`) | `release/kivilo-next-ios26` (`983936b`) | Verified (`App`) |

## Open Door brand redesign, Light canvas & 2-pill Properties shell · 3 December 2026

Vercel Production (`a3d9f9b`, `dpl_DDbpqjdn6JEtJYLoPVQ9uhRX97wG`, `sin1`) is live at `https://my.kivilo.app`, and `marketing/` is live on Cloudflare at `https://kivilo.app` (`0b83b9c8-ef1c-46d2-bec4-5bec9d4a971e`, with `https://kivilo.app` and `https://kivilo.app/app` verified HTTP/2 200). Production `GEMINI_API_KEY` still needs Google AI Studio prepayment credits topped up for live virtual staging, AI room detection, and AI listing copy.

- **Brand & visual tokens (`plans/design-system.md`):** Replaced the old pink dot emblem with the bespoke **C. Open Door** logo across mobile (`KiviloOpenDoorMark` custom vector painter), web (`KiviloMark` SVG + PNG/favicon raster icons), and marketing (`kivilo.app`, `/app`, resource layout, walkthrough). Updated surfaces to crisp Light default (`#FFFFFF` canvas, `#F5F5F7` borderless cards and inputs, `#111114` ink, `#DB2777` stadium pill buttons) plus an optional OLED Dark appearance toggle (`#000000`, `#141416`, `#FFFFFF`, `#F59BC0`) persisted via `AppAppearance` in `SettingsScreen`.
- **2-pill agent shell & streamlined home (`home_screen.dart`):** Consolidated the agent top navigation into `[ YL ] [ Properties ] [ Marketing ]`, replaced the tall dashboard hero with `_PortfolioPulseHeader` and `_CompactAlertRow`, introduced the floating bottom search + speed-dial pill (`KiviloSpeedDial`) and left-edge account drawer (`KiviloDrawer`), removed the redundant `Properties <count>` sub-heading, and kept landlords/tenants on `Home` and `Account`.
- **Marketing UX & OTA font hygiene:** Updated marketing header/footer wordmarks, resource layouts, walkthrough comparison cards, and stadium pill CTAs (`landing.module.css`, `landing-walkthrough.module.css`, `app-downloads.module.css`, `resources.module.css`), visually verified at `1440x900` and `390x844`. Verified zero added Material glyphs vs `1.0.1+31` and `1.0.0+26` (replacing 2 legacy `Icons.save_alt` calls in `release/kivilo-next-ios26`'s `marketing_photos_screen.dart` with `Icons.photo_outlined` so `MaterialIcons-Regular.otf` stayed strictly a subset). Note: `1.0.0+26` continues sharing `41.2%` Dart code and CocoaPods' non-deterministic `FirebaseCoreInternal` rebuild diff was confirmed 0 native code changes before publishing.

| Distribution | Release | Live STABLE patch | Branch commit | AOT snapshot check |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | #33 (`871894`) | `release/kivilo-next-android31` (`a774016`) | Verified (`libapp.so`) |
| iPhone build 31 | 1.0.1+31 | #34 (`871932`) | `release/kivilo-next-ios31` (`1b6b697`) | Verified (`App`) |
| Public App Store iPhone build 26 | 1.0.0+26 | #31 (`871965`) | `release/kivilo-next-ios26` (`1b7fc57`) | Verified (`App`) |

## Full-app UX overhaul (Batches A, B & C) · 3 December 2026

Vercel Production (`628cf90`, `dpl_Fc2BngLKWua2CHpYrJRdszSadYox`, `sin1`) is live at `https://my.kivilo.app`, and `marketing/` is live on Cloudflare at `https://kivilo.app` (`4241c69f-8b69-44fc-a252-c4585d5c815b`). Production `GEMINI_API_KEY` still needs Google AI Studio prepayment credits topped up for live virtual staging, AI room detection, and AI listing copy.

- **Crashes, dead ends & handover continuity:** Fixed nested `ListView` crashes in `CddListScreen` and `StudioScreen` (via non-scrollable empty/error layouts and `KiviloMessage.scrollable`), restored `New check-in` and `As-is, where-is` on `ENDED` properties (`PropertyScreen` + `NewInspectionScreen` hydration), eliminated duplicate property creation on `New property -> Check-out` (`MoveOutScreen` `propertyId` + draft key isolation) and web `/properties/new` (fixed bare-array `/api/v1/addresses` parsing + `?propertyId=`), fixed 1-item room long-press selection lock, unblocked 0-photo rooms on web, validated `NewMaintenanceCaseScreen` blank submits, and added `try/catch` guards across 5 unguarded mobile mutations.
- **Marketing, Darkroom, Listings & Notifications:** Deep-linked `LISTING_ENQUIRY` push/in-app notifications (`/properties/[id]/marketing` -> Listing & blast tab), gated draft blast links behind `published: true`, parsed comma/currency inputs (`6,800`, `1,250`) cleanly, picked 1 hero photo per room + OpenGraph cover images on `/l/[slug]`, fixed Darkroom Full-mode zoom/swipe collisions and watermark preview position/logo parity, upgraded web `MarketingStudio` parity (Rename, Clean toggle, credit guard, variant delete, `ViewTabs`), and aligned credit/Upgrade CTAs across Hub and Darkroom.
- **Legal timestamps, Emergency, Party & L10n:** Formatted signed web report dates/signatures/assessments in `Asia/Singapore`, enabled `authorizeReport` on `POST /api/v1/inspections/[id]/pdf` for countersigned party PDF downloads, guarded `UpdateGate` cold-start interruption + spinner contrast + offline download escape, fixed Malaysia `995` & removed placeholder emergency partners, moved Request Account Deletion to `kiviloDangerOutlined`, switched bottom nav active tint to `#BE185D`, added native in-app PDF picking for Tenancy Agreements, replaced `"agency"` team copy across ARB/web i18n, removed remaining em dashes in `marketing/`, and verified `0` added Material icons (note: removing unused `Icons.plumbing` shrunk `MaterialIcons-Regular.otf` strictly as a subset).

| Distribution | Release | Live STABLE patch | Branch commit | AOT snapshot check |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | #31 (`870300`) | `release/kivilo-next-android31` (`6c19485`) | Verified (`libapp.so`) |
| iPhone build 31 | 1.0.1+31 | #32 (`870343`) | `release/kivilo-next-ios31` (`8de65b1`) | Verified (`App`) |
| Public App Store iPhone build 26 | 1.0.0+26 | #30 (`870363`) | `release/kivilo-next-ios26` (`2574003`) | Verified (`App`) |

## Hard-block UpdateGate, env.json Shorebird guardrail & Darkroom UX · 2 December 2026

Vercel Production (`29369a0`, `dpl_DTfp45K8RyYGiMJd3qwEs8YHq5Jz`, `sin1`) is live for the Darkroom server routes and room-confidence endpoint (note: production `GEMINI_API_KEY` hit HTTP `402` prepayment credits depleted in AI Studio).

- **Restored hard-block `UpdateGate` (`f8d3bf1`):** Removed the dismissible `HomePatchNotice` banner and restored the full-screen branded update gate (`lib/screens/update_gate.dart` + `lib/services/patch_update.dart`). On Android it downloads the patch, closes Kivilo, and posts a tap-to-reopen notification (`id: 41022`); on iOS or when notifications are muted it shows manual swipe-restart instructions. Offline launches and mid-inspection resumes stay uninterrupted.
- **Mandatory `env.json` & AOT snapshot guardrail (`4782d4f`):** Added `mobile/scripts/shorebird_patch.sh` to enforce `-- --dart-define-from-file` and extract `libapp.so` (Android) / `App.framework/App` (iOS) to verify both `kivilo.nottoosweetlabs.com` and `ezisetpbwmentmdqvdjz.supabase.co` are compiled in, auto-rolling back if absent. Earlier patches `#26` (`867824`), `#27` (`867855`), and `#28` (`867899`) shipped without `env.json` and crashed on launch; Android `#28` (`868029`) auto-rolled back during script rollout and all four bad patches remain `is_rolled_back: true`.

| Distribution | Release | Live STABLE patch | Branch commit | Rolled back | AOT snapshot check |
| --- | --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | #29 (`868041`) | `release/kivilo-next-android31` (`1b1c280`) | #26 (`867824`), #28 (`868029`) | Verified (`libapp.so`) |
| iPhone build 31 | 1.0.1+31 | #30 (`868084`) | `release/kivilo-next-ios31` (`4cb16a4`) | #27 (`867855`) | Verified (`App`) |
| Public App Store iPhone build 26 | 1.0.0+26 | #29 (`868108`) | `release/kivilo-next-ios26` (`3ddfe61`) | #28 (`867899`) | Verified (`App`) |

## Auto room detection, Luxury clearance lock & darkroom loading fix · 2 December 2026

Updated Marketing Studio uploads on web and mobile to default to **Auto-detect** (`Auto`), identifying rooms automatically on upload via `gemini-3.5-flash-lite` (`thinkingLevel: 'minimal'`, live-verified `"Master bedroom"` in 1.28 s) instead of defaulting to `Living room`; also updated AI listing copy (`src/lib/listing-copy.ts`) off the deprecated `gemini-2.5-flash` endpoint to `gemini-3.5-flash-lite`. Tightened virtual staging prompts (`LUXURY_GCB` and `buildVirtualStagingPrompt`) with room-function fidelity, 80-90 cm walkway clearance rules, and an explicit ban on squeezing foot-of-bed benches or extra bulky furniture into tight bedrooms (live-verified HTTP 200 on `orig_0_bedroom.jpg` with zero bench and pixel-identical room walls). Eliminated the blacked-out flash while newly staged/enhanced images finish downloading in `PhotoStudioEditorScreen` by precaching before hiding the progress overlay, added dark charcoal loading placeholders in `BeforeAfterComparisonViewer` and thumbnails, and widened filmstrip labels so `"Luxury landed"` never clips on narrow screens.

Vercel Production (`0905766`, `dpl_2w9CMsf6DRmyq2ZUC4XGTNzKTmyN`, `sin1`) went live before the stable phone patches.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 24 | 867409 | `062618a` |
| iPhone build 31 | 1.0.1+31 | 25 | 867425 | `7b69ef0` |
| Public App Store iPhone build 26 | 1.0.0+26 | 27 | 867426 | `eaab2d0` |

Verification passed ESLint (0 warnings), 51/51 Vitest unit test files (356 tests), `flutter analyze` (0 issues across all 3 release branches), 31/31 targeted Flutter tests, live `gemini-3.5-flash-lite` room classification and `LUXURY_GCB` staging visual check on `orig_0_bedroom.jpg`, zero new Material icons vs build 31, and zero em dashes. Physical handset verification remains pending.

## Marketing Campaign Hub, room-locked staging quality tiers, 60 Pro credits, verbose errors & 3-tab Home · 2 December 2026

Redesigned the **Marketing** tab (`StudioScreen`) into a dedicated Campaign Hub showing active campaigns, total views/staged photos/enquiries, a live draggable Before/After interactive demo (`Master bedroom` and `Living room`), a 3-step ROI walkthrough, and a **New campaign** property picker. Upgraded virtual staging with upright EXIF normalization, locked Gemini aspect ratios and Singapore apartment-scale geometry constraints (eliminating room shrinkage, live-verified on Standard 1K and Studio HD 2K), hidden **Render quality** tiers (`Standard · 1 credit` vs `Studio HD · 2 credits`), and **Blue sky & twilight** (`DAY_TO_DUSK`). Enforced strictly 1 FOC lifetime staging trial credit on Free, raised Pro to 60 credits/month, exempted marketing ambassadors (`STAGING_UNLIMITED_EMAILS`), added a clear out-of-credits state in the staging drawer, and audited/surfaced all verbose server and client error messages across `route.ts`, `api_failure.dart` and web fetch handlers. Also includes `9f0627a` (native in-app PDF/photo document viewer, renewal minor repair cap, item edit enum fix, and merged 3-tab Home) and preserves the Android build 31 optional restart flow (`ba3150a`).

Additive migration `20261202170000_marketing_quality_and_credits` (RLS verified with zero client grants) and Vercel Production (`849234d`, `dpl_2ZzsHcqsjPkEMHc1b4tc1mTrJTPc`, `sin1`) went live before the stable phone patches. Patches were published via the new non-expiring `~/.config/kivilo/shorebird.env` API key.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 22 | 867332 | `bf956fa` |
| iPhone build 31 | 1.0.1+31 | 23 | 867346 | `afc5447` |
| Public App Store iPhone build 26 | 1.0.0+26 | 26 | 867347 | `8ed18a6` |

Verification passed 51/51 Vitest unit test files, ESLint (0 warnings), `flutter analyze` (0 issues across all 3 release branches), targeted Flutter suites (`marketing_studio_test`, `plain_error_test`, `l10n_test`, `home_command_centre_test`), zero new Material icons vs build 31 (`0` asset diffs on build 31), and zero em dashes. Physical handset verification remains pending.

## New property and Android patch restart · 2 December 2026

**New property** now starts with **Choose a team**. Agents can select a team or **Personal**, then tap **Next** through address and property details. They can go back without losing their entries. The last step creates the property and opens Marketing, check-in, check-out or the property record. The guided form is available on Android 31 and iPhone 31 and 26. [Before and after](../docs/ux/new-property-team-first.png)

Android build 31 and legacy build 25 also offer **Close and update** when a future patch is ready on Home. Tapping the notification reopens Kivilo. If notifications are unavailable, the app stays open and shows manual steps. Build 25 users can get the property form by updating to build 31 in Google Play. [Merged PR 15](https://github.com/chew-yuxi/kivilo/pull/15) · [Android update notice](../docs/ux/android-patch-close-and-reopen.png)

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 19 | 866323 | `ba3150a` |
| Legacy Google Play build 25 | 1.0.0+25 | 76 | 866265 | `b4162a5` |

All six Android stable downloads completed with matching code hashes. Flutter analysis and all 655 tests passed. The Android emulator confirmed the notification reopens a new process and denied notifications leave the app open. Shorebird authentication expired during upload of the iPhone restart wording. The iPhone production patches in the following section already contain the property flow. Store-installed phone verification remains open.

## Marketing darkroom editor, Home simplification, AI listing copy, drag markup, mass edit & swipe gallery · 2 December 2026

Upgraded **Marketing** (renamed from Studio, with "Team" replacing remaining "Workspace" labels and a bespoke vector megaphone icon across the nav bar, Home 4th summary card and property actions). Tapping any photo in the responsive gallery opens a dedicated darkroom editor (`PhotoStudioEditorScreen`) with Before/After split compare, pinch-to-zoom, look filmstrip switching, free HDR lighting polish, AI virtual staging with style descriptions, inline room renaming, watermark export and shot swiping. Inside **Listing & blast**, a **Generate description & nearby amenities** action (`POST /api/v1/properties/[id]/listing/generate` on `gemini-2.5-flash` with Google Search grounding) drafts a portal headline, summary and nearby MRT, schools, shopping and conveniences from the property address.

Home now surfaces one primary **New property** CTA (removing separate check-in/check-out clutter), and the 4-step **New property** flow routes into **Marketing & listing**, **Check-in report**, **Check-out report** (with pre-filled address) or **Property record only**. Additional handover UX fixes include: dragging existing marks in Photo Markup (with Undo/Redo), Telegram-style long-press multi-select in rooms (Select all, Set condition, Add note, Delete to 30-day bin), full-screen swipeable photo galleries (`PhotoGalleryViewer`) across room captures, check-in reference photos and reports, empty placeholder inputs instead of pre-filled `"New item"` text, and automatic capitalization of lowercase room names. Live Gemini virtual staging (`gemini-3.1-flash-image`) was verified HTTP 200 after billing activation.

No database migration was required; Vercel Production (`b395c30`, `kivilo-qlnepg5yf`, `sin1`) went live before the stable phone patches.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 18 | 866312 | `8dda650` |
| iPhone build 31 | 1.0.1+31 | 21 | 866335 | `3ae29dc` |
| Public App Store iPhone build 26 | 1.0.0+26 | 25 | 866337 | `822eb71` |

Verification passed `next typegen && tsc --noEmit`, targeted ESLint (0 warnings), Vitest unit tests (including `listing-copy.test.ts`), `flutter analyze` (0 issues) and updated Flutter widget tests (`photo_mark_screen_test`, `photo_mark_caliper_test`, `room_shortcuts_test`, `marketing_studio_test`, `home_command_centre_test`, `agent_country_test`, `workspace_selection_test`, `new_property_steps_test`, `properties_library_test`). Zero new Material icons were added (build 31 font remained byte-identical with zero asset diffs after replacing `ExpansionTile` with a chevron toggle and rendering the Marketing megaphone as a vector `CustomPaint`). Shorebird reported 55.3% Dart code sharing on iPhone 31 and 45.1% on iPhone 26. Physical handset verification remains pending.

## New property pivot, Studio tab, trackable listings, staging caps and report recall · 2 December 2026

Home and Properties now lead with **New property** so agents can onboard pre-lease properties (with OneMap SG lookup and auto property-type detection), shoot or stage listing photos and publish a shareable listing before any tenancy exists. A dedicated **Studio** tab gives 1-tap access to Marketing Studio across all marketable properties (hidden for landlord/tenant-only accounts). Inside Marketing Studio, a **Listing & blast** tab publishes a public listing page (`/l/<slug>`) with signed photo URLs, mandatory CEA "Virtually staged" badges, channel-tagged links and ready-to-paste copy for PropertyGuru, 99.co, PropNex, EdgeProp, WhatsApp and Instagram, quick portal sign-in links, privacy-safe channel analytics (views, unique visitors, photo clicks, WhatsApp/call taps) and prospect enquiries. Virtual staging now enforces monthly credit caps (Free: 3/month, Pro: 30/month; HDR lighting polish remains free and unlimited). Unsigned Check-ins now support **Recall and edit**, and 0-signature finished Check-outs (before any update or deposit statement) support **Reopen to edit**.

Additive database migration `20261202140000_property_first_and_listings` (RLS enabled and zero `anon`/`authenticated`/`PUBLIC` grants verified on `PropertyListing`, `ListingEvent`, `ListingEnquiry`) and Vercel Production (`3d7febb`, `dpl_8iGbsZHSFu1DDNNVYXmom6B7rhWw`, `sin1`) went live on `my.kivilo.app` before the stable phone patches.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 12 | 866042 | `eba4f39` |
| iPhone build 31 | 1.0.1+31 | 13 | 866053 | `597314d` |
| Public App Store iPhone build 26 | 1.0.0+26 | 21 | 866054 | `d136ffc` |

Verification passed `next typegen && tsc --noEmit`, targeted ESLint (0 warnings), 49/49 unit test files (347 tests), 23/23 isolated PG16 integration tests (including `property-first-and-listings`, `marketing-media`, `addenda`, `singapore-hashes`), `flutter analyze` and 642/642 Flutter tests. Zero new Material icons were added (build 31 font remained 15,760 bytes with zero asset diffs). Shorebird reported 55.9% Dart code sharing on iPhone 31 and 45.9% on iPhone 26. Physical handset verification remains pending.

## Delete maintenance report · 2 December 2026

Agents and landlords can now permanently delete a maintenance report from its detail screen, and a reporter can delete an unworked `REPORTED` report before any visit or cost proposal is logged. Reports linked to a move-in defect notice cannot be deleted. Deleting removes the report, clears its `/maintenance/<id>` notifications, records `MAINTENANCE_DELETED` in property history and queues `StoragePurge` tombstones for unreferenced photos. No database migration was required; `DELETE /api/v1/maintenance/[caseId]` and the production API (`d1b52d6`, Vercel `kivilo-gxklpbk5d`) went live before the stable phone patches.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 10 | 865875 | `cd887b0` |
| iPhone build 31 | 1.0.1+31 | 11 | 865888 | `6214eb7` |
| Public App Store iPhone build 26 | 1.0.0+26 | 20 | 865889 | `08d6f1d` |

Verification passed `src/lib/maintenance.test.ts` (9/9), `src/lib/maintenance.integration.test.ts` (15/15 against isolated local Postgres), `mobile/test/maintenance_delete_test.dart` + `l10n_test.dart` (9/9), `flutter analyze`, targeted ESLint (0 warnings) and production build. Shorebird reported 58.8% Dart code sharing on iPhone 31 and 46.5% on iPhone 26. Physical handset verification remains pending.

## Guided walkthrough, interactive floor plans, Home dashboard, as-is check-in and Marketing Studio · 2 December 2026

Singapore address search now suggests HDB, condo, landed, Good Class Bungalow and commercial profiles from OneMap coordinates and official data.gov.sg datasets, with one-tap override and property-specific room presets. Rooms include a dismissible 4-step walkthrough guide (confirm name, take wide shots first, step through items, review and move to the next room) with matched-angle check-out prompts. Properties now support multi-level floor plan uploads with PDF text-layer pin extraction, interactive room-status maps, prior condition report uploads, as-is check-ins copying the last completed check-out's photos safely, instant maintenance notification dispatch, a non-repetitive Home summary dashboard, a Mark Photo scratch-size caliper, and a separate Marketing Studio with free HDR processing, custom branding watermarks and Gemini virtual staging (activates once `GEMINI_API_KEY` is added to Vercel Production). Native iPhone Pro LiDAR `RoomPlan` scanning is wired on `main` for the next App Store binary; existing installed builds stay compatible without native changes. [Matched phone comparison](../docs/ux/kivilo-next-20261202.png)

Three additive database migrations (`20261202090000_floor_plans_and_report_uploads`, `20261202100000_as_is_check_in`, `20261202110000_marketing_studio`, RLS enabled and zero `anon`/`authenticated`/`PUBLIC` grants verified) and the production API (`dpl_DJfF28A5uVpMS3fWq9qAjEKmtmDV`, followed by `5da6aeb`) went live on `my.kivilo.app` before the stable phone patches.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 8 | 865764 | `cd014a8` |
| iPhone build 31 | 1.0.1+31 | 9 | 865772 | `53ca28e` |
| Public App Store iPhone build 26 | 1.0.0+26 | 19 | 865779 | `9863ec4` |

Combined verification passed `pnpm typecheck`, `pnpm lint`, `pnpm build`, 48/48 unit test files, 44/44 targeted integration tests (including `singapore-hashes.integration.test.ts`, `floor-plans`, `marketing-media`, `supporting-documents`, `maintenance`), `flutter analyze` and 640/640 Flutter tests. Build 31 patches produced zero asset and native diffs; build 26 preserved all 117 installed icon glyphs identically. Shorebird reported 58.9% Dart code sharing on iPhone 31 and 46.6% on iPhone 26. Physical handset verification remains pending.

## Optional check-out signatures · 1 December 2026

Agents can finish a reviewed check-out with zero, one or two signatures. An unsigned signing request can be recalled to edit the original visit. A finished visit accepts dated notes and photos. The report shows which parties signed the original visit. [PR 14](https://github.com/chew-yuxi/kivilo/pull/14) · [Phone comparison](../docs/ux/checkout-optional-signatures.png)

The additive database migration and production API went live before the stable phone patches. Both app domains served the new authenticated route.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Google Play build 31 | 1.0.1+31 | 6 | 861326 | [335f175](https://github.com/chew-yuxi/kivilo/commit/335f175959e6d686a52d60ceba930f3007463898) |
| iPhone build 31 | 1.0.1+31 | 7 | 863353 | [434379f](https://github.com/chew-yuxi/kivilo/commit/434379f1ce83e9e001053c6f9a77181a6a18df7b) |
| iPhone build 26 | 1.0.0+26 | 18 | 863319 | [7877f82](https://github.com/chew-yuxi/kivilo/commit/7877f82d4ddc745eff8855f64f0cda114eef9854) |
| Android build 25 | 1.0.0+25 | 75 | 861327 | [cc1a11f](https://github.com/chew-yuxi/kivilo/commit/cc1a11fef9cbab7caf7ef1cb63b237468aa9d102) |

The stable update service offered the locally compiled code hash on every architecture. All eight stable downloads completed. Shorebird reported 52.9% Dart code sharing on iPhone 26 and 79.4% on iPhone 31. Build 26 uses the check mark present in the installed font. Physical handset installation and performance remain unverified.

## Singapore Google Play release of build 31 · 30 November 2026

Google Play published Kivilo 1.0.1 (31) at 9:14 pm Singapore time. The five approved changes were the full production rollout, the short and full English store descriptions, the privacy policy URL and the Data safety declaration. Play lists submission 7 as Published. The production releases API independently returned build 31 as the only published build. [Play submission 7](https://play.google.com/console/u/1/developers/8982183772541615481/app/4975629300074157006/publishing/submission-activity/7/details)

After that verification, Google accepted deployment of the existing update prompt `5933748015446615614`. A separate API read returned `RECOVERY_STATUS_ACTIVE` with build 25 as its only target. Eligible users can update or dismiss the prompt. Physical handset verification is pending.

App Store Connect still reported iPhone build 31 in review with automatic release after approval.

## Ready-to-apply patch notice on Home · 30 November 2026

Shorebird downloads a compatible patch in the background. Once the updater confirms it is ready, an agent on Home sees a dismissible notice that it will apply the next time Kivilo opens. Inspections, camera screens, signing, other tabs and open dialogs stay clear. A return to Home or the foreground can check again after 30 minutes, and an offline failure can retry on return. Existing store-update prompts still follow store eligibility. [Matched Home screens](../docs/ux/home-patch-ready.png)

The copy already installed on a phone handles this patch using its previous update screen. The Home notice handles subsequent patches after this one takes effect.

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Public Google Play | 1.0.0+25 | 74 | 856918 | [a23acb3](https://github.com/chew-yuxi/kivilo/commit/a23acb3) |
| Public App Store | 1.0.0+26 | 17 | 859130 | [6c92667](https://github.com/chew-yuxi/kivilo/commit/6c92667) |
| Google Play internal | 1.0.1+31 | 4 | 856919 | [0ea8da4](https://github.com/chew-yuxi/kivilo/commit/0ea8da4) |
| TestFlight and App Store review | 1.0.1+31 | 5 | 856925 | [8fae897](https://github.com/chew-yuxi/kivilo/commit/8fae897) |

All eight stable downloads and their eight private-track counterparts succeeded from the preceding installed patches or the base binary. Shorebird's offered code hashes matched the local builds for every architecture. All ten bundled assets matched each preceding build. Flutter analysis passed on all source variants. Main passed 612 tests, public iPhone 26 passed 605 and Android 31 passed 606. All 422 public Android cases passed in two batches, with the 13 tests in the timing-sensitive photo files run separately. A simulated ready notice was dismissed over a saved check-out draft and a queued photo. A second Flutter process successfully read the saved issue, queue row and original fixture bytes from disk. Shorebird reported iOS code sharing of 53.0% on build 26 and 79.7% on build 31. Physical handset performance and installation remain unverified.

## Properties card and navigation labels · 30 November 2026

Properties shows the next step and open repairs directly beneath the address. An ended tenancy no longer shows time remaining. The active navigation label has 6.04:1 contrast on white and the inactive labels have 4.83:1. The active icon retains its bright pink. [Matched Properties screens](../docs/ux/properties-card-hierarchy.png)

| Distribution | Release | Stable patch | Shorebird ID | Source |
| --- | --- | --- | --- | --- |
| Public Google Play | 1.0.0+25 | 73 | 856433 | [1cecb8f](https://github.com/chew-yuxi/kivilo/commit/1cecb8f) |
| Public App Store | 1.0.0+26 | 16 | 856444 | [bc85cf7](https://github.com/chew-yuxi/kivilo/commit/bc85cf7) |
| Google Play internal | 1.0.1+31 | 2 | 856341 | [7b0b30d](https://github.com/chew-yuxi/kivilo/commit/7b0b30d) |
| TestFlight and App Store review | 1.0.1+31 | 3 | 856443 | [7a4dabc](https://github.com/chew-yuxi/kivilo/commit/7a4dabc) |

All eight stable downloads and their eight private-track counterparts succeeded from the preceding installed patches or the base binary. Shorebird's offered code hashes matched the local builds for every architecture. All ten bundled assets matched each preceding build. Flutter analysis passed on main and both public compatibility sources. The suites passed 609 tests on main, 415 on public Android and 602 on public iPhone. Shorebird reported iOS code sharing of 53.0% on build 26 and 81.4% on build 31. Physical handset performance and installation remain unverified.

## Optional store updates · 29 November 2026

Google Play confirmed update prompt `4641268077775433150` is active for Android builds 29 and 30. Build 31 is published on internal testing. On a fresh launch, eligible testers can update or dismiss Google's prompt. This works with the copy already on their phone. [Google Play's update prompt](https://support.google.com/googleplay/android-developer/answer/13812041)

Production still lists build 25 as published and 31 as approved for managed publication. Prompt `5933748015446615614` is a verified **draft** targeted only at build 25. When the Singapore production release is published, verify a newer compatible build has replaced 25 on the production track, deploy that saved prompt, and read it back as active. For the next release that replaces build 31, use the same Play prompt for older installations lacking the native Play availability check.

[The app change](https://github.com/chew-yuxi/kivilo/commit/6ba07bf) checks on launch and on return from the background. Android's next store binary asks Play about availability for the account and device, including test tracks. App Store installations check Apple's public listing in their Singapore or Malaysia storefront and compare the version and minimum iOS requirement. TestFlight handles its own beta updates. **Not now** keeps the current screen and defers the reminder until the next launch. An open camera or pushed form stays in place. [Matched Android phone layouts](../docs/ux/store-update-prompt.png)

Public iPhone build **1.0.0 (26)** receives [stable patch 15](https://github.com/chew-yuxi/kivilo/commit/2120b48), Shorebird ID 855155. The staged and stable downloads succeeded from patch 14 and matched the compiled code hash. All ten packaged assets matched the previous stable source, including the icon font. Flutter analysis passed on main and the public iPhone source, with 607 and 600 passing tests respectively. The Android debug APK and iOS simulator app compiled. Store responses and patch downloads were verified; the live prompts have not yet been observed on a physical phone.

iPhone **1.0.1 (31)** receives stable patch 1, Shorebird ID 855169. Both staged and stable downloads matched the compiled hash, and all ten assets matched Apple's submitted binary. Version 1.0.1 remains in Apple review. The Singapore public listing returned 1.0.0 when checked.

## Singapore production submission for build 31 · 29 November 2026

Kivilo **1.0.1 (31)** was submitted on both stores at the owner's direction, ahead of the physical camera checks below. Both listings retain Singapore-only availability. Production submission uses the same signed files verified in internal testing.

| Platform | Verified production state |
| --- | --- |
| iOS | App Store version `b8704cb1-454b-4eb0-b968-ba9c166b17c6` selects build 31. Submission `9d2d8926-a163-4359-9134-3a0f139f6346` contains only that version and is waiting for review. The version is set to release automatically after approval. |
| Android | Production edit `02259404442668413053` promotes the signed internal bundle. The Play releases API shows 31 in review, 30 approved and held, and 25 published. Managed publishing requires a final publish action once Google approves 31. Check Publishing overview for any other changes grouped with it. |

## Photo copies and Pro room videos in internal testing · 29 November 2026

Kivilo **1.0.1 (31)** was signed from [main at 0a6030a](https://github.com/chew-yuxi/kivilo/commit/0a6030a) using Shorebird Flutter 3.47.2. Shorebird release `1022940` is active for both platforms. An agent can open a check-out issue photo, inspect it, and save an unmarked copy to Apple Photos or Android Gallery. For a Pro tenancy, **Room photos and videos → Add video** offers recording and import. Room photos use Kivilo’s existing multi-shot camera and videos use the system recorder. [Matched photo editor screens](../docs/ux/native-photo-copy.png)

| Platform | Distribution evidence | Signed file SHA-256 |
| --- | --- | --- |
| Android | Google Play shows internal build 31 as published. Public build 25 is published and production candidate 30 is approved and held. | `20808e9a1a5a26b332a310b01bcec7a01107f935f5c698c6541f406174b3e623` |
| iOS | Apple build `f3ae1b8b-038c-4fd5-86c8-db79b62628a3` is VALID and IN_BETA_TESTING. The **Kivilo Internal** group lists build 31. | `c403a5d766e25e7642a5badc5cff4c8b3359f7d66bdc076813dc0f78daba8d7b` |

The Android signer matched build 30 and Play confirmed the AAB hash. The IPA passed strict deep signature verification with the production app identifier, APNs entitlement and gallery plugin. Apple accepted the iOS 26.1 SDK with a notice requiring iOS 27 SDK for uploads starting April 2027. Shorebird reported missing Dart crash symbols for Play Console.

Physical verification remains open. On each phone, take a sideways photo during a visit, confirm the saved copy opens upright in the system library, then record a Pro room video offline and play it in Kivilo after reconnecting. At release, the paired iPhone was unavailable and no Android handset was attached.

## Tenancy dates and report photos on public Android · 28 November 2026

Public Google Play build **1.0.0+25** now serves stable Shorebird **patch 72** (ID 853803). Patch 70 had the Properties footer and calendar but missed three changes that had reached iPhone and Android build 30. This update was compiled from the public Android source and delivered directly to build 25. [Release source](https://github.com/chew-yuxi/kivilo/commit/c25aa46) · [Matched Android screens](../docs/ux/android-tenancy-report.png)

- New check-ins, renewals and tenancy details recalculate the last day for a selected one-, two- or three-year term. Two years from 19 November 2026 ends on 18 November 2028. An agent who selects a custom end date keeps it when the start date changes.
- The in-app condition report labels the dates **Tenancy Period** and shows the whole portrait or landscape room photo in its preview.
- Flutter analysis passed and all 414 tests passed on the build-25 source. All ten bundled Flutter assets matched patch 70 byte for byte. Requests from patch 70 downloaded the staged and stable updates on arm64, arm32 and x86_64. Each offered code hash matched the compiled artifact. Installation on a physical Android phone remains unverified.

## Circular press on Properties tabs · 28 November 2026 Singapore time

On the preceding release a quick tap could fill the entire In progress tab before fading. The updated press stays circular through release and when held, including at the edges of the tab. Reduce Motion shows a fixed-size circle. [Matched app captures](../plans/design-system/native-tab-press.png) · [Offline replay](../plans/design-system/kivilo-design-preview.html)

| Distribution | Release | Stable patch | Shorebird ID | Compiled source |
| --- | --- | --- | --- | --- |
| Public iPhone App Store | 1.0.0+26 | 14 | 853509 | [1d12254](https://github.com/chew-yuxi/kivilo/commit/1d12254) |
| Public Google Play | 1.0.0+25 | 70 | 853485 | [4bfb8da](https://github.com/chew-yuxi/kivilo/commit/4bfb8da) |
| TestFlight | 1.0.0+25 | 71 | 853511 | [45fc9f3](https://github.com/chew-yuxi/kivilo/commit/45fc9f3) |
| Android internal | 1.0.0+29 | 37 | 853495 | [45fc9f3](https://github.com/chew-yuxi/kivilo/commit/45fc9f3) |
| Android 30 | 1.0.1+30 | 11 | 853494 | [ae83ee5](https://github.com/chew-yuxi/kivilo/commit/ae83ee5) |
| Prepared iPhone 30 | 1.0.1+30 | 12 | 853510 | [1d12254](https://github.com/chew-yuxi/kivilo/commit/1d12254) |

The app, test-client and public Android compatibility suites passed 594, 582 and 411 Flutter tests respectively. Frame checks covered centre and edge taps on the released tab, with normal and reduced motion. All 12 stable downloads succeeded and the offered code hashes matched the compiled artifacts. Installation on a physical phone remains unverified.

Shorebird reported partial iOS code sharing (ios26 at 52.0%, ios25 at 41.1%, ios30 at 56.8%). Handset performance is unmeasured.

## Properties bottom action bar · 28 November 2026 Singapore time

New check-in and Start check-out sit above the app navigation. The fixed footer uses the same soft gray edge as the tab bar. On narrow phones with large text, the actions stack at full width. [Matched phone screenshots](../docs/ux/properties-start-actions.png) · [PR 11](https://github.com/chew-yuxi/kivilo/pull/11)

| Distribution | Release | Stable patch | Shorebird ID | Compiled source |
| --- | --- | --- | --- | --- |
| Public iPhone App Store | 1.0.0+26 | 13 | 853350 | [5a5f165](https://github.com/chew-yuxi/kivilo/commit/5a5f165) |
| Public Google Play | 1.0.0+25 | 68 | 853335 | [f361761](https://github.com/chew-yuxi/kivilo/commit/f361761) |
| TestFlight | 1.0.0+25 | 69 | 853349 | [a4fab48](https://github.com/chew-yuxi/kivilo/commit/a4fab48) |
| Android internal | 1.0.0+29 | 36 | 853338 | [a4fab48](https://github.com/chew-yuxi/kivilo/commit/a4fab48) |
| Android 30 | 1.0.1+30 | 9 | 853336 | [31d84d1](https://github.com/chew-yuxi/kivilo/commit/31d84d1) |
| Prepared iPhone 30 | 1.0.1+30 | 10 | 853348 | [5a5f165](https://github.com/chew-yuxi/kivilo/commit/5a5f165) |

The candidates include the preceding stable tap-feedback release. Flutter analysis passed on all three source variants. The suites passed 590 tests on main, 578 on the test-client source and 407 on public Android. All 12 stable update requests from the previous patches delivered the expected artifacts and matched local compiled-code hashes. Physical handset installation remains unverified.

Shorebird reported partial iOS code sharing for builds 26 at 54.8%, 25 at 41.0%, 30 at 56.4%. Execution may be slower on these patches.

## Radial tap feedback · 28 November 2026 Singapore time

Tabs and segmented choices show a neutral ripple from the touch point. Reduce Motion gives a stationary press, and the pink half-pill marks the selected tab. Public Android 25 uses the same controls on its Properties, History and inventory screens. [Matched native frames](../plans/design-system/native-tap-feedback.png) · [HTML replay](../plans/design-system/kivilo-design-preview.html) · [PR 10](https://github.com/chew-yuxi/kivilo/pull/10)

| Distribution | Release | Stable patch | Shorebird ID | Compiled source |
| --- | --- | --- | --- | --- |
| Public iPhone App Store | 1.0.0+26 | 12 | 853287 | [b170c25](https://github.com/chew-yuxi/kivilo/commit/b170c25) |
| Public Google Play | 1.0.0+25 | 66 | 853276 | [5c5522a](https://github.com/chew-yuxi/kivilo/commit/5c5522a) |
| TestFlight | 1.0.0+25 | 67 | 853288 | [2ccea04](https://github.com/chew-yuxi/kivilo/commit/2ccea04) |
| Android internal | 1.0.0+29 | 35 | 853273 | [2ccea04](https://github.com/chew-yuxi/kivilo/commit/2ccea04) |
| Android 30 | 1.0.1+30 | 7 | 853274 | [cfdc615](https://github.com/chew-yuxi/kivilo/commit/cfdc615) |
| Prepared iPhone 30 | 1.0.1+30 | 8 | 853286 | [b170c25](https://github.com/chew-yuxi/kivilo/commit/b170c25) |

Flutter analysis passed on the main and compatibility sources. Their test suites passed 587 tests on main, 575 on the test-client source and 405 on public Android. All 12 update requests from the preceding stable patches returned the expected compiled-code hashes and delivered their artifacts on both the verification and stable tracks. Physical handset installation remains unverified.

Shorebird reported partial iOS code sharing for builds 26 at 54.8%, 25 at 41.0%, 30 at 56.4%. Execution may be slower on these patches.

## Home reminder close-button alignment · 28 November 2026 Singapore time

The × now lines up with the reminder heading, including at double text size, with a 48 × 48 tap target. On both Home layouts its center sits 24 points from the top and trailing edges. [Matched mobile screenshots](../docs/ux/reminder-close-alignment.png) · [PR 9](https://github.com/chew-yuxi/kivilo/pull/9)

| Distribution | Release | Stable patch | Shorebird ID | Compiled source |
| --- | --- | --- | --- | --- |
| Public iPhone App Store | 1.0.0+26 | 11 | 853162 | [55bd9cc](https://github.com/chew-yuxi/kivilo/commit/55bd9cc) |
| Public Google Play | 1.0.0+25 | 64 | 853148 | [e95a213](https://github.com/chew-yuxi/kivilo/commit/e95a213) |
| TestFlight | 1.0.0+25 | 65 | 853163 | [5ad7265](https://github.com/chew-yuxi/kivilo/commit/5ad7265) |
| Android internal | 1.0.0+29 | 34 | 853149 | [5ad7265](https://github.com/chew-yuxi/kivilo/commit/5ad7265) |
| Android 30 | 1.0.1+30 | 5 | 853146 | [a33f4bc](https://github.com/chew-yuxi/kivilo/commit/a33f4bc) |
| Prepared iPhone 30 | 1.0.1+30 | 6 | 853161 | [55bd9cc](https://github.com/chew-yuxi/kivilo/commit/55bd9cc) |

All 12 stable update requests from the preceding patch returned the expected compiled-code hash and downloaded successfully. Flutter checks passed on the main app (584), test clients (572) and public Android (401). Physical handset installation remains unverified.

## Dismissible Home reminders · 28 November 2026 Singapore time

Agents can tap × on a check-in or check-out reminder and use Undo to restore it. Dismissals are saved per account on that phone, including offline. The inspection stays in Properties. The older public Android Home screen offers the same control on its Continue inspection card. [Matched Home screens](../docs/ux/dismiss-home-reminder.png) · [Public Android comparison](../docs/ux/dismiss-home-reminder-android25.png)

| Distribution | Release | Stable patch | Shorebird ID | Compiled source |
| --- | --- | --- | --- | --- |
| Public iPhone App Store | 1.0.0+26 | 10 | 853016 | [672f1fe](https://github.com/chew-yuxi/kivilo/commit/672f1fe) |
| Public Google Play | 1.0.0+25 | 62 | 853014 | [0194fe8](https://github.com/chew-yuxi/kivilo/commit/0194fe8) |
| TestFlight | 1.0.0+25 | 63 | 853017 | [e7f1c8e](https://github.com/chew-yuxi/kivilo/commit/e7f1c8e) |
| Android internal | 1.0.0+29 | 33 | 853005 | [e7f1c8e](https://github.com/chew-yuxi/kivilo/commit/e7f1c8e) |
| Android 30 | 1.0.1+30 | 3 | 853008 | [2f5677e](https://github.com/chew-yuxi/kivilo/commit/2f5677e) |
| Prepared iPhone 30 | 1.0.1+30 | 4 | 853015 | [672f1fe](https://github.com/chew-yuxi/kivilo/commit/672f1fe) |

PR 8 merged to main at `5836a70`. The main app passed 582 Flutter tests, the TestFlight and internal Android compatibility source passed 570, and public Android 25 passed 399. Flutter analysis passed on all three. Every patched Material icon is present in the corresponding store font, including the dismiss glyph.

All six patches passed a device update check from the preceding stable patch, first on the verification track and then on stable. All 12 platform and architecture combinations downloaded the expected artifact and advertised the SHA-256 of the locally built code. Physical handset installation and runtime performance were unmeasured. Shorebird reported 54.1% code sharing for public iPhone 26, 41.1% for TestFlight 25 and 56.9% for prepared iPhone 30, with possible slower execution.

## Standalone check-out · 28 November 2026 Singapore time

Agents can start with an address, use a paper check-in, and record damage, missing items or a clear visit. They can resume on the same phone and enter party and deposit details at review. The audit fixed missing issue classifications and offscreen validation. Both native platforms completed the signed S$2,000 example with one S$60 deduction. The combined source passed all 579 Flutter tests. [Audit and screenshots](../docs/ux/checkout-walkthrough-audit.md)

Backend revision `daca52c` is live. All 58 database migration checksums matched, including the two additive migrations. Deployment `dpl_GKCjttxRvH3wNuZzV5a9WijzSu9X` was ready and both installed-client origins served the new route.

| Distribution | Release and verified outcome |
| --- | --- |
| iPhone App Store 1.0.0 (26) | Stable patch 9, ID 852437. The phone update endpoint offered the patch and its download succeeded. Its 117 glyphs were present in the installed font. Shorebird reported 54.3% code sharing and warned that execution may be slower. |
| Android 1.0.1 (30) | Stable patch 1, ID 852430. All three architecture downloads succeeded and the update service returned the expected installed-code hashes. The Singapore Play listing and associated disclosures still await managed publication. |
| Public Android 1.0.0 (25) | Stable patch 60, ID 852919. Compatibility source `e3e44bb` preserves the installed camera and billing dependencies. All 398 Flutter tests and the emulator walkthrough passed. The device update endpoint delivered every architecture and the code hashes matched the signed build. |
| Android internal 1.0.0 (29) | Stable patch 32, ID 852438. The device endpoint delivered all three architectures. Compatibility source `f8e5ab5` passed 567 Flutter tests. |
| iOS TestFlight 1.0.0 (25) | Stable patch 61, ID 852932, from the same compatibility source. The downloaded patch was offered with the expected code hash. Shorebird reported 41.0% code sharing and a possible performance cost. |
| Prepared iOS 1.0.1 (30) | Stable patch 2, ID 852929. The download and code hash were verified for this build. Shorebird reported 57.2% code sharing and a possible performance cost. |

Public iPhone and Android installations receive standalone check-out through the in-app update prompt. On both platforms the device endpoint offered the expected stable patch, its download succeeded, and its code hash matched the release build. The app was exercised on an iPhone simulator and Android emulator. Physical handset installation was not observed.

## Google Play production submission · 27 November 2026

Google Play accepted the signed Android bundle for version 1.0.1, build 30. Its SHA-256 matched the verified candidate below. The release preview showed build 30 alone, a 100% rollout, and Singapore as the sole targeted country. Play Console’s Publishing overview listed one submitted production change for build 30 under **Changes in review**, initially running its automated checks.

Managed publishing is on. After Google approves build 30, verify the production version and the scope of the publish action. At submission, Play showed five older approved changes in a separate group: build 27, two English listing edits, the privacy policy URL and the Data safety form. The last public production build at submission was 25. [Play Console production](https://play.google.com/console/u/0/developers/8982183772541615481/app/4975629300074157006/tracks/production)

At 14:43 SGT Google marked submission 6 **Ready to publish**. Its final approved bundle contains production build 30, the English short and full descriptions, the privacy URL and the Data safety update. Publishing overview offers **Publish 5 changes**. Build 27 is absent from the bundle. The production row’s menu offers **View change**. Publication is pending the owner’s decision on releasing these five changes together. The separate Chinese and Thai candidate is under native-speaker review.

## Handover validation and deposit statements · 27 November 2026

Server `05cb1f1` runs on both production app domains. Migration `20261127010000_tenancy_amounts_entered` added two nullable flags. Legacy signed fingerprints keep their original inputs. A deposit first supplied at check-out belongs to the published assessment. The Malaysian pilot signed both inventories with a blank deposit, then published RM2,000 less RM250 and showed RM1,750 to the tenant. A repeat publication returned the same version.

| Installed build | Stable patch | Shorebird ID |
| --- | --- | --- |
| iOS App Store 1.0.0+26 | 8 | 848370 |
| Android internal 1.0.0+29 | 31 | 848364 |
| iOS TestFlight 1.0.0+25 | 59 | 848383 |

All three artifacts were verified on a separate track and read back after promotion. Build 26 used the verified main app tree. The two older clients used `95dfa1b` on top of the previously released Malaysia patch source. Every release font contained all 117 required glyphs. Android’s decompressed notices matched. The TestFlight package-lock and dependencies match its preceding patch. The paired iPhone was unavailable and no Android handset was connected. [Matched before-and-after mobile screens](../plans/ux-handover-20261127.png)

Fresh-install candidates for both platforms are `1.0.1+30` from `def77cf`. The signed AAB and IPA are in the operator checkout under `build/release-20261127-handover/`. The AAB signer matches installed build 29, and the packaged IPA passed strict, deep signature verification. Both identify `one.kivilo.kivilo`. Their SHA-256 digests are `4e530ea649ef4b1d7cb409c25fef50098ce7cfa335f18f73843cc08daf458831` (AAB) and `a0aedc8c2244556018fc351a9653108d0ed94bd1dc1857b64331cd05a9fde32e` (IPA). Both releases exist in Shorebird. Store distribution and Malaysia availability are separate steps. [Storefront copy and notice prepared for review](../plans/malaysia.md)

## Malaysia, the agent's country, and agency plans off the stores: 27 November 2026 Singapore time

Server source `6be1316` on `origin/main`, deployed by Vercel (READY, `sin1`;
`/api/v1/me/country` answers 401 signed out) after `20261118090000_property_country`
and `20261118100000_stakeholder_country` were applied to production with `prisma
migrate deploy` (31 properties and 82 stakeholders read back as `SG`, none null; RLS
and client-role privileges unchanged). Each property has a country and draws its money
in that country's currency; each agent answers "Where do you work?" once before Home;
Malaysian properties get no OneMap, HDB or CEA checks, which also stay behind
`KIVILO_CLIENT_CHECKS_ENABLED`. Singapore fingerprints, snapshot hashes and PDF cache
keys are pinned unchanged against `origin/main` (`singapore-hashes.integration.test.ts`).
The App Store and Play status endpoints offer no product to a team workspace. All 20
Play team base plans were deactivated and read back `INACTIVE`. Apple's 20 team
subscriptions stay on sale until the Account Holder removes them in App Store Connect:
the API answers 409 "Only account holder can update or delete plan availability" for a
`READY_FOR_SALE` subscription. Malaysia is **not** open on either store.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| iOS App Store `1.0.0+26` | **7** / `848350` | **stable** |
| Android internal `1.0.0+29` | **30** / `848351` | **stable** |
| iOS TestFlight `1.0.0+25` | **58** / `848354` | **stable** |

iOS 26 was patched from `6be1316` in a pinned worktree. Android 29 and iOS 25 were
patched from `44a5a26` on `claude/cdd-patch-malaysia`: `51b34cf` plus main's app changes
since `81b92b3` (which also carry the paused client checks), byte for byte equal to
main's except `settings_screen.dart` and `services/api.dart`, which take the same
change on the StoreKit-free line. `Icons.public` was replaced by `Icons.flag_outlined`
before patching, since no release font has it; the patches add no icon against
`9a06bbd` or `89a8534` (`b7f897f` lacks `Icons.info_outline`, used since 29 October).
`--allow-asset-diffs` covered the icon font, and `NOTICES.Z` on Android and iOS 25. No
native difference. Build numbers read back from the artifacts (`versionCode="29"`;
`CFBundleVersion` 26 and 25). iOS shared 80.6% (26) and 55.9% (25) of Dart code.
Published to staging, then set to stable on Yuxi's "ship both". Checks: 555 mobile tests
on main and 543 on the patch source with clean analysis; typecheck, lint, build, 310
unit (the one failure, `acquisition-keys`, also fails on `origin/main`), 456
integration (the 8 known environment failures) and 28 of 29 e2e (billing needs a local
Stripe webhook secret). Physical devices **NOT RUN**.

## Photos only, video capture removed: 18 November 2026 Singapore time

Server source `81b92b3` on `origin/main`, deployed by Vercel (READY, `sin1`); the web
manifest and `/support` serve the new copy. kivilo.app redeployed with `wrangler deploy`
(version `ccd41a9d`) and no longer claims video. The web and app capture screens no longer
offer video, the room button reads Room photos, and the report footer on the web, the PDF
(`RENDER_VERSION` 10) and the app says the inventory was written from the photographs. The
server still accepts `VIDEO` captures from builds that still offer them.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| iOS App Store `1.0.0+26` | **5** / `819149` | **stable** |
| Android internal `1.0.0+29` | **28** / `819147` | **stable** |
| iOS TestFlight `1.0.0+25` | **56** / `819174` | **stable** |

iOS 26 was patched from `81b92b3` itself: its release source `9a06bbd` is an ancestor
with no `pubspec`, `ios` or `android` difference. This is the first iOS patch on 26, so
it also carries main's app changes since `9a06bbd` (client checks through Terms of
service). Android 29 and iOS 25 were patched from `51b34cf` on `claude/cdd-patch`, which
is `2f289d6` plus this change's seven app files, byte for byte equal to main's. No icon
added against any base (`9a06bbd`, `89a8534`, `b7f897f`); `--allow-asset-diffs` covered the
removal-only icon font and, on Android and iOS 25, `NOTICES.Z`. No native difference.
Build numbers read back from the artifacts (`versionCode="29"`; `CFBundleVersion` 26 and
25). iOS shared 81.4% (26) and 59.8% (25) of Dart code, with the usual warning. Published
to staging, then set to stable on Yuxi's "ship all three". Checks: 541 mobile tests on main
and 529 on the patch source (the one failure on each is the expired `home_command_centre`
date fixture); lint, typecheck, build, marketing build, 293 unit, 436 integration (20 known
environment failures) and the check-in e2e. Android production stays on store build `25`,
which predates the multi-shot camera plugin, so it keeps the video button until the next
Play store build. Physical devices **NOT RUN**.

## Terms of service and the client checks privacy policy: 1 November 2026 Singapore time

Server source `6a69969` on `origin/main`, deployed by Vercel: `/terms` (new, static) and
`/privacy` (client checks section, Dilisense, five-year retention) answer 200 with the new
text; production sign-in shows the consent line, read in a headless browser. The marketing
footers link Terms in the commit, but `wrangler deploy` failed with an expired Cloudflare
login, so kivilo.app still serves the previous build until someone runs `wrangler login`.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **27** / `767165` | **stable** |
| iOS TestFlight `1.0.0+25` | **55** / `767168` | **stable** |

Patch source `2f289d6` on `claude/cdd-patch` (Settings gains a Terms of service link, seven
lines). Checks: 530 mobile tests on the patch source; lint, typecheck, build, marketing build,
293 unit, and e2e particulars and check-in. Physical devices **NOT RUN**.

## Client checks launched to every agent: 31 October 2026 Singapore time

Server source `6a3cb59` on `origin/main`, deployed by Vercel (READY, created 9 seconds after the
commit), no migration. The `ADMIN_EMAILS` preview gate is removed from Home, the property
overview, check-in creation and `/api/v1/tenancies/[id]/verification`; `ADMIN_EMAILS` still
guards `/admin`. Free agents may start `FREE_CLIENT_CHECKS` (3) client checks in total, Pro has
no limit (`clientChecksLeft`, 403 `check_limit`); check-in creation starts both parties only with
room for two. Documented in `AGENTS.md`, "Client checks (CEA due diligence)".

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **26** / `765727` | **stable** |
| iOS TestFlight `1.0.0+25` | **54** / `765733` | **stable** |

Patch source `93361d3` on `claude/cdd-patch`; changed files match main's byte for byte; build
numbers read back (29; 25). Checks: 530 mobile tests on the patch source, 542 on main; lint,
typecheck, build, 293 unit, 456 integration, e2e due-diligence, check-in, API and plan specs.
Physical devices **NOT RUN**.

## Client check reminders and Home card: 31 October 2026 Singapore time

Server source `f554fc0` on `origin/main`, deployed by Vercel (READY; the new hourly cron
`/api/internal/cdd-reminders` at minute 17 answers 401 without `CRON_SECRET`), no migration.
Clients who have not sent particulars are reminded 24 hours after the agent's request and 48
hours after that, then never (a correction restarts the count). Home adds
`dueDiligenceCounts` beside the Boolean `dueDiligence` released builds read; the app shows a
card when checks need the agent or wait on clients. Screens read "Client checks (KYC/CDD)".

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **25** / `765705` | **stable** |
| iOS TestFlight `1.0.0+25` | **53** / `765713` | **stable** |

Patch source `172b50e` on `claude/cdd-patch`; changed files match main's byte for byte; build
numbers read back (29; 25). Checks: 529 mobile tests on the patch source, 541 on main; lint,
typecheck, build, 293 unit, 455 integration and both due-diligence e2e specs. Physical
devices **NOT RUN**.

## Due diligence in the deal flow: 31 October 2026 Singapore time

Server source `907189d` on `origin/main`, deployed by Vercel (READY;
`/api/v1/tenancies/[id]/verification` answers 401 signed out, an unknown sibling 404), no
migration. New check-ins offer "Verify both parties (CEA)" (`verifyParties`, starts each
party's case as the person on the tenancy via `verifyTenancyParties`, idempotent under the
tenancy lock); the property overview adds per-party `verification` to working terms; Send for
signature on a check-in asks first when a party is unverified (soft: Send reminders, or send
anyway); the report page and PDF mark a party with a completed check (`RENDER_VERSION` 9).
All behind `ADMIN_EMAILS`, enforced on the server.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **24** / `765634` | **stable** |
| iOS TestFlight `1.0.0+25` | **52** / `765641` | **stable** |

Patch source `33cd6de` on `claude/cdd-patch`; changed screens match main's byte for byte;
build numbers read back (29; 25); icons all in both bases. Checks: 528 mobile tests on the
patch source, 540 on main; lint, typecheck, build, 293 unit, 454 integration, and e2e
check-in, API and both due-diligence specs. The pre-signing check has no widget test (it
needs a signed-in session and the capture queue). Physical devices **NOT RUN**.

## Due diligence corrections, PEP screening and the CEA record: 31 October 2026 Singapore time

Server sources `ad523ac` (corrections) and `5b86ad9` on `origin/main`, deployed by Vercel
(READY; `/api/v1/cdd/[id]/record` and `/correction` answer 401 signed out, an unknown sibling
404). `20261031090000_pep_screening_source` (adds `SanctionsSource.PEP`) was applied to
production with `prisma migrate deploy` before the push. `DILISENSE_API_KEY` is set in Vercel
Production. Screening now checks Dilisense PEP records in the same run as the UN and SG lists
(`provider: kivilo-lists+dilisense`); a confirmed PEP raises risk rather than escalating. A
completed case downloads as a PDF record (`src/lib/cdd/record-pdf.tsx`) whose route traces the
same 30 pdfkit font files as the report route. Stored particulars are measured against
today's rules on every read; failing ones block review until corrected.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **23** / `765395` | **stable** |
| iOS TestFlight `1.0.0+25` | **51** / `765401` | **stable** |

Patch source `1d99b31` on `claude/cdd-patch`; due-diligence files match main's byte for byte;
build numbers read back (29; 25); icons all in both bases. Checks: 525 mobile tests on the
patch source, 537 on main; lint, typecheck, build, 292 unit, 453 integration and the three
due-diligence e2e specs (against a local Dilisense stub). Physical devices **NOT RUN**.

## Due diligence refuses particulars that cannot be right: 31 October 2026 Singapore time

Server source `d175ae0` on `origin/main`, deployed by Vercel (READY, created 15 seconds
after the commit), no migration. `src/lib/cdd/particulars-rules.ts` is the one rule set,
ported to Dart in `mobile/lib/models/cdd.dart`: a real name, a date of birth that exists
and makes the client 18 to 120, a nationality from `src/lib/countries.ts` (the app's copy
pinned equal by `countries.test.ts`), a full address, a correct NRIC/FIN check letter, an
NRIC whose S or T matches the century of birth, no FIN for a Singapore citizen.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **22** / `765091` | **stable** |
| iOS TestFlight `1.0.0+25` | **50** / `765101` | **stable** |

Patch source `d29689a` on `claude/cdd-patch`; its due-diligence files match main's byte for
byte. Build numbers read back (29; 25). Icons all in both bases. Checks: 521 mobile tests on
the patch source, 533 on main; lint, typecheck, build, 292 unit, 448 integration and the
three due-diligence e2e specs. Physical devices **NOT RUN**.

## Due diligence review and client verification: 31 October 2026 Singapore time

Server source `9fb43d8` on `origin/main`, deployed by Vercel (READY; `/api/v1/cdd/[id]/id-check`,
`/risk` and `/complete` answer 401 signed out, an unknown sibling 404), no migration. The
client's `/cdd/[caseId]` is a branded three-step verification with the ID checked as it
is typed and a confirmation with a reference; the request email is HTML. The agent's case
is a five-step review (particulars, original ID seen, screening decided, CEA risk
checklist, completion that locks the record under a recomputable SHA-256). Home still
offers it only to `ADMIN_EMAILS`.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **21** / `764365` | **stable** |
| iOS TestFlight `1.0.0+25` | **49** / `764375` | **stable** |

Patch source `ea7e5c6` on local branch `claude/cdd-patch` (the line from `bfe4074`, still
without main's StoreKit work); its due-diligence files were compared byte for byte with
main's. Explicit build numbers read back (`versionCode="29"`; `CFBundleVersion` 25). All
21 icons used exist in both base sources. Android's `--allow-asset-diffs` covered the
icon font and `NOTICES.Z`; iOS needed none and shared 60.0% of Dart code. Checks: 519
mobile tests on the patch source, 531 on main; lint, typecheck, build, 282 unit, 448
integration, the due-diligence e2e specs, and 28 of 29 full e2e (the billing spec needs
Stripe keys this worktree lacks; no billing file changed). Physical devices **NOT RUN**.

## Due diligence preview: 30 October 2026 Singapore time

Server source `f8dc676`, pushed to `origin/main` and deployed by Vercel (READY, `sin1`;
`/api/v1/cdd` answers 401 signed out) after `20261030100000_compliance_pack` and
`20261030110000_cdd_request_notification` were applied to production with `prisma
migrate deploy` (all 8 new tables have RLS and no `anon`/`authenticated`/`PUBLIC`
grants). `CDD_ID_KEYS` was added to Vercel Production; its only other copy is this
Mac's login Keychain, service `kivilo-cdd-id-keys`. Production's sanctions lists were
loaded by running `refreshSanctionsLists` locally against production (UN 1,007 entries,
published 29 October; SG First Schedule 33), since `CRON_SECRET` is sensitive and cannot
be read back; the daily cron keeps them current. Home offers Due diligence only to
`ADMIN_EMAILS` (`dueDiligence` on `GET /api/v1/home`). Dilisense is not wired in.

**The app patch is not built from main.** Main now carries Apple subscriptions and the
`in_app_purchase_storekit` plugin, which the installed builds lack. The patch source is
`ccf566a` on local branch `claude/cdd-patch`: the previous patch source line (`bfe4074`)
plus only the due-diligence app changes (`git diff 378d3df f8dc676 -- mobile/`). The next
patch from main must wait for native builds that include StoreKit.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **20** / `764050` | **stable** |
| iOS TestFlight `1.0.0+25` | **48** / `764059` | **stable** |

Built from one pinned worktree with production defines and explicit build numbers,
read back from the artifacts (`versionCode="29"`; `CFBundleVersion` 25, `1.0.0`),
published to staging, then set to stable with Yuxi's go. Every icon used exists in both
base sources (`89a8534`, `b7f897f`); Android's `--allow-asset-diffs` covered the icon
font and `NOTICES.Z`, iOS needed none. No native difference. iOS shared 60.6% of Dart
code. Checks: 516 mobile tests on the patch source and clean analysis; on the server
source lint, typecheck, build, 277 unit, 446 integration and both due-diligence e2e
specs. Physical devices **NOT RUN**.

## Apple rejection remediation: resubmitted 31 October 2026

Build **1.0.0 (26)** was submitted at **00:10 Singapore time on 31 October** with
all 21 subscriptions and both groups. Submission
`2428f030-a3ac-4faf-b507-487a1a46b9ca` and all 24 linked versions show
**WAITING_FOR_REVIEW** in API read-back and App Store Connect. Release remains
**MANUAL** and Singapore-only. The owner authorized submission with the real-device
test gaps below. Receipt: `store/submission/apple-resubmission-20261031.json`.

Apple rejected **1.0.0 (24)** under 2.1(a), 3.1.1 and 4.5.4. Native **1.0.0 (26)**
now includes StoreKit 2 billing, optional Shorebird update continuation and updated
camera/photo purpose strings and privacy manifest. Native iPhone/iPad tests can
decline notifications and open inventory. All 525 Flutter tests and analysis pass.
The signed release was built from `9a06bbd` with
`shorebird release ios --flutter-version=3.47.2 --target=lib/main.dart --build-number=26`
and the existing export options. Strict deep signature verification passes;
`get-task-allow=false`, production APNs, and the StoreKit framework are confirmed.
The test fixture is absent. Artifact: `build/release-artifacts/ios/build26/kivilo.ipa`;
hash/provenance: `store/submission/apple-prepared-build.json`. Shorebird release
**922723** is active for iOS. Apple build `7b22e7e8-92f5-4e60-bd6a-6bb6f33284a2`
is **VALID**, in **Kivilo Internal** TestFlight, and selected for public version
1.0.0 (WAITING_FOR_REVIEW). The review notes explain the three fixes. No new patch
or separate review reply was sent.

Seven native StoreKit cases pass on each simulator with a fake backend and the real
billing UI/plugin. Restore now excludes historical entries without signed receipts;
signed restoration events and unfinished purchases remain verified before finishing.
The production verifier rejects the local Xcode test transaction. These checks do
not replace real App Store sandbox purchase and notification delivery verification.
The fixture and reproducible commands are in `test_support/README.md`.

The Apple catalog has 21 products WAITING_FOR_REVIEW, with prices and private review
screenshots saved and read back (all assets COMPLETE); three seats
is S$116.98, with remaining tiers rounded down to an available price. The supplied
IAP key authenticates to Sandbox and billing is enabled on the live backend.
Migration checksums, RLS and existing row counts were verified. Server source
`378d3df` was verified live in Singapore, and Apple's signed Sandbox TEST notification
delivery reports SUCCESS. Six replacement listing images are COMPLETE, both old
images removed, and App Privacy, listing text and reviewer notes updated.
The owner cannot test on a phone yet; real sandbox purchases, restore and final
distribution update behavior remain unverified. Apple's bulk quantities are disabled
because each team SKU already defines its seat count. Each product has the 175
starting-price records Apple requires, equalized from the approved SGD amount;
only Singapore is available for sale. Both subscription groups and all products
are attached to the submitted app. The rejected submission was canceled so the first
subscriptions could be reviewed together with the replacement. The owner accepted
Apple's updated Developer Program License
Agreement and Paid Apps Agreement. Both U.S. tax forms were submitted after the
owner's explicit certification approval. Fresh read-back confirms both agreements,
banking and the U.S. forms Active, with Singapore tax Complete. Apple account setup
is cleared. Real purchase/restore and distribution-update checks remain unverified;
the owner authorized this review submission with those gaps.
See `plans/apple-billing.md` for the exact boundaries, checks and remaining steps.

## Duplicate a line, one condition for several, missing-detail hints: 30 October 2026 Singapore time

Source `8e73b14`, pushed to `origin/main` and deployed by Vercel (READY; the new
`POST /api/v1/inspections/[id]/items/[itemId]/duplicate` and
`POST /api/v1/inspections/[id]/rooms/[roomId]/items/condition` answer 401 signed
out) before the patches were set to stable; no migration. Phase 4 of
`plans/app-first-ux-20261025.md`, first slice: duplicate copies structure only (no
serial, reading, notes, photos, check-in line or asset); one condition for lines
selected in one room after a confirmation naming the room, refused on a sent report;
before review, specific missing details as a non-blocking note. Built on the photo
performance release `3734be3`.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **19** / `762874` | **stable** |
| iOS TestFlight `1.0.0+25` | **47** / `762891` | **stable** |

Built from one pinned worktree with production defines and explicit
`--build-number=29` / `--build-number=25`, read back from the artifacts
(`versionCode="29"`; `CFBundleVersion` 25, `1.0.0`), published to staging, then set to
stable with Yuxi's go. Android patches 9 to 17 and iOS patches 36 to 45 from 28 to 30
October were built without an explicit build number (pubspec says `+24`); Shorebird
targets patches by `--release-version` and the build number is native, so they are
expected to be unaffected, but their artifacts were not read back. Flutter analysis
was clean and all **513 mobile tests** passed; typecheck, lint, build, **227** unit and
the focused integration tests passed. No icon added; `--allow-asset-diffs` covered the
icon font and `NOTICES.Z`. No native difference. iOS shared 60.5% of Dart code with
its possible-slower-execution warning. Physical devices **NOT RUN**.

## Photo capture, caching and report previews: 30 October 2026 Singapore time

Source `3734be3`, pushed to `origin/main` and deployed by Vercel as
`dpl_Cp4YrRzaLLUv5pUb9cPZmp8VpR6k` (READY, `sin1`) on both production domains before
patch promotion. Yuxi authorized all five changes and deployment. Multi-shot JPEGs
are capped at 2048px after durable original storage, retaining the original until
upload registration and queue handover succeed. The pure-Dart `image` package adds
no native plugin. The existing disk photo cache now handles sign-out races and
enforces its size limit throughout a session. Registration makes photo thumbnails
immediately, room URLs are signed in a batch, and shared/signing reports show
thumbnails linking to the signed originals. The agreed evidence and PDF stay intact.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **18** / `761163` | **stable**, active, latest; all three architectures |
| iOS TestFlight `1.0.0+25` | **46** / `761175` | **stable**, active, latest |

Both patches used separate clean worktrees pinned to the source, production defines,
and the release's Flutter 3.47.2. Explicit build numbers 29 and 25 were verified in
the final signed artifacts: Shorebird's `--release-version` alone does not override
the pubspec build number. Both were published to staging, then promoted and read
back. No native override, migration, store binary, store track or metadata change.
Android's reviewed `--allow-asset-diffs` covers notices and the existing font reduction
(119 glyphs, all present in the base's 120). Native executable content matches;
`libdartjni.so` differs only in its GNU build ID. iOS needed no overrides: nine assets
match exactly, only `NOTICES.Z` differs, and strict deep code signing passes. iOS
shares **60.7%** of Dart code and Shorebird warns execution may be slower.

Flutter analysis and all **510 mobile tests** pass. Typecheck, zero-warning lint,
production build and **227 web unit tests** pass; focused server and complete
check-in browser coverage pass. The broad integration/browser runs retain unrelated
local data/permission and billing failures documented in `plans/work-status.md`.
Production read-only smoke validated signed URLs for all 90 photos/posters in an
existing synthetic room, downloaded one original/thumbnail pair, and checked private
storage and authorization; no application data or
email changed. Only the poster cron bundles FFmpeg. Physical devices **NOT RUN**:
the iPhone was offline, so camera speed, detail, orientation, offline bursts and
update delivery still need a real-device check.

Receipts, logs, provenance and binary audits: `build/release-20261030-photo-speed/`.
Rollback baselines are Android 29 patch **17** / `761123`, iOS 25 patch **45** /
`761136`, and server deployment `dpl_7Fjhp3y3kuvsdHGzL7aCVQnxpv4s` (`d4df982`).
Never delete queued phone media during rollback.

## Property page leads with the tenancy; landlord and tenant direct rows: 30 October 2026 Singapore time

Source `dc3f68e`, pushed to `origin/main` and deployed by Vercel (READY) before the
patches were set to stable; no migration. Phase 3 of `plans/app-first-ux-20261025.md`:
the agent's property page opens with landlord, tenant, lease dates and the card's own
next step and waiting counts (overview `nextStep` and `attention`, additive), groups
reports and paperwork under "Reports and documents", and renames the look-alike links
to "Property timeline" and "Change log". The landlord/tenant home card shows the lease
and one-tap rows for the report, documents and repairs, reversing the 27 October
single-row card at Yuxi's choice. Built from only these 11 files: another session had
uncommitted camera, upload, storage and poster work in the shared checkout, excluded.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **17** / `761123` | **stable** |
| iOS TestFlight `1.0.0+25` | **45** / `761136` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **499 mobile tests**
passed. No icon added against either base; `--allow-asset-diffs` covered the icon
font. No native difference. iOS shared 68.0% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## OneMap address lookup in New check-in: 29 October 2026 Singapore time

Source `6ab8f01`, pushed to `origin/main` and deployed by Vercel (READY;
`GET /api/v1/addresses` answers 401 signed out) after `ONEMAP_EMAIL` and
`ONEMAP_PASSWORD` were added to Production; no migration. Completes Phase 2 of
`plans/app-first-ux-20261025.md`: "Find the address" searches OneMap from the server,
which renews the three-day token from the account login; a match fills only the
street address and postal code, manual entry works on failure, a later answer always
wins, and one account is held to 60 lookups a minute. The account login was checked
locally against OneMap; a signed-in production lookup is **NOT RUN**.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **16** / `761053` | **stable** |
| iOS TestFlight `1.0.0+25` | **44** / `761062` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **499 mobile tests**
passed. No icon added against either base; `--allow-asset-diffs` covered the icon
font. No native difference. iOS shared 71.9% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## Contacts and the same landlord in New check-in: 29 October 2026 Singapore time

Source `eb2c8e6`, pushed to `origin/main` and deployed by Vercel (READY;
`GET /api/v1/contacts` answers 401 signed out) before the patches were set to stable;
no migration. Phase 2 of `plans/app-first-ux-20261025.md`, third slice: "Choose from
your contacts" fills the landlord or tenant from the parties on tenancies this
account acts on as an agent (never a search of all people, never an old report
grant); the fields stay editable and the verified-email rule still decides identity.
At an existing property, "Same landlord as last time" sends `sameLandlord`, and
`createInspection` links exactly the latest tenancy's landlord under the property lock.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **15** / `759709` | **stable** |
| iOS TestFlight `1.0.0+25` | **43** / `759724` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **496 mobile tests**
passed. No icon added against either base; `--allow-asset-diffs` covered the icon
font. No native difference. iOS shared 64.6% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## Check-in at an existing property, and room names carried into the next term: 29 October 2026 Singapore time

Source `1f2ef66`, pushed to `origin/main` and deployed by Vercel (READY;
`GET /api/v1/properties/startable` answers 401 signed out) before the patches were set
to stable; no migration. Phase 2 of `plans/app-first-ux-20261025.md`, second slice:
New check-in offers New property or Existing property, a searchable picker of
properties whose tenancies this account manages (never an old report grant; not
archived or deleted). `createInspection` takes `propertyId`, rechecks management under
the agency then property lock, keeps the property's address, type and workspace, and
reuses its plan place. The last check-in's room names start the new check-in and a
renewal's (`createRenewal` `rooms`), removable one by one; names only.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **14** / `759611` | **stable** |
| iOS TestFlight `1.0.0+25` | **42** / `759621` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **495 mobile tests**
passed. No icon added against either base (the picker's search field has no icon,
since `Icons.search` is in neither); `--allow-asset-diffs` covered the icon font. No
native difference. iOS shared 64.7% of Dart code with its possible-slower-execution
warning. Physical devices **NOT RUN**.

## Rooms set up when a check-in is created: 29 October 2026 Singapore time

Source `5378530`, pushed to `origin/main` after `20261029090000_inspection_client_id`
was applied to production (a nullable unique column on an RLS table), and deployed by
Vercel (READY) before the patches were set to stable. Phase 2 of
`plans/app-first-ux-20261025.md`, first slice: New check-in asks bedrooms, bathrooms,
the usual extra rooms and any named room, previews them and creates each with its
standard editable lines and a history line. The app sends `clientId`, so a retried
create returns the same check-in to the same agent; the form is saved on the phone
until created. Both request fields are optional for older builds and the web form.
Existing property, renewal room reuse, scoped contact suggestions and OneMap address
lookup (needs a OneMap account) remain.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **13** / `759578` | **stable** |
| iOS TestFlight `1.0.0+25` | **41** / `759586` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **493 mobile tests**
passed. No icon added against either base; `--allow-asset-diffs` covered the icon
font. No native difference. iOS shared 69.7% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## Home task list across agent, landlord and tenant contexts: 29 October 2026 Singapore time

Source `9d71b9b`, pushed to `origin/main` and deployed by Vercel (READY;
`GET /api/v1/home` answers 401 signed out) before the patches were set to stable; no
migration. Phase 1 of `plans/app-first-ux-20261025.md`, finished from another
session's uncommitted work: the context picker (work, homes I own, homes I rent),
Home as Needs your action / Waiting on others / Coming up (`src/lib/home-tasks.ts`),
and landlord and tenant homes in Properties (`PartyHomesScreen`, two a row on a
tablet). `/api/v1/me` `contexts` and `/api/v1/tenancies` `capacities`/`party` are
additive. Before release an independent review found no access leak; four defects
were fixed and pinned (check-out offered only with full tenancy access and never
while a renewal is undecided, pending deposit statements and repairs filtered before
the per-source bound, move-in notices recognised by snapshot). An app updated offline
falls back to its saved inspection list. Sign out moved into the account card.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **12** / `759244` | **stable** |
| iOS TestFlight `1.0.0+25` | **40** / `759255` | **stable** |

iOS patch **39** (`759253`) exists with no track, created two IDs before 40 during the
same publish; it never reaches a device. Both built from one pinned worktree with
production defines. Flutter analysis was clean and all **491 mobile tests** passed.
The handover guide's `Icons.school_outlined`, absent from both bases, was replaced
with `Icons.info_outline`; no icon is added. `--allow-asset-diffs` covered the icon
font. No native difference. iOS shared 70.8% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## Property cards with cover, lease, next step and badges: 29 October 2026 Singapore time

Source `272325d`, pushed to `origin/main` and deployed by Vercel (READY) before the
patches were set to stable; no migration. `propertyWork` rows gain `startDate`,
`coverUrl` (first photo of the first room of the newest check-in, poster where made),
`nextStep` and `attention` (open repairs on terms whose repairs the viewer may open,
unacknowledged updates, missing deposit answers), all additive. The app card moved to
`PropertyCard` (`lib/screens/property_card.dart`) and draws them; a copy saved before
these fields shows the old card's content. `property_card_test.dart` and
`property-work.integration.test.ts` pin the wording and scope.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **11** / `759176` | **stable** |
| iOS TestFlight `1.0.0+25` | **38** / `759179` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **483 mobile tests**
passed. No icon added against either base (`build_outlined`, `description_outlined`,
`handshake_outlined`, `home_outlined` are in both); `--allow-asset-diffs` covered the
icon font and, on iOS, `NOTICES.Z`. No native difference. iOS shared 77.3% of Dart
code with its possible-slower-execution warning. Physical devices **NOT RUN**.

## Photos kept on the phone: 28 October 2026 Singapore time

Source `7e5b516`, app only, pushed to `origin/main` before patching. Every tile
downloaded its photo again on each visit: Flutter's image cache is memory only and
keyed by the URL, which the server signs afresh on every response, so the saved-copy
pass and the fresh answer each downloaded every thumbnail, and a restart started over.
`StoredNetworkImage` (`lib/services/photo_cache.dart`) keeps each photo in the app's
cache folder under its address without the signed token, capped at 200 MB oldest
first and cleared on sign-out. Branding logos stay on `NetworkImage`, since they can
be replaced in place. No plugin added (`path_provider` and `crypto` were already in
both releases). `photo_cache_test.dart` pins one download per photo, reading back after
a restart on an expired link, no caching of failures, the cap and sign-out.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **10** / `756201` | **stable** |
| iOS TestFlight `1.0.0+25` | **37** / `756205` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's go. Flutter analysis was clean and all **480 mobile tests**
passed. No icon added against either base; `--allow-asset-diffs` covered the icon font
and, on iOS, `NOTICES.Z`. No native difference. iOS shared 76.8% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## Repair photos can be marked, and a repair names any item: 28 October 2026 Singapore time

Source `ff69689`, pushed to `origin/main` after `20261028120000_maintenance_item_name`
and `20261028130000_evidence_marks` were applied to production (nullable columns on
tables that already have RLS), and deployed by Vercel (READY, `sin1`; the new
`PATCH /api/v1/maintenance/[caseId]/evidence/[evidenceId]` answers 401 signed out).
Report a problem takes a typed item when it is not in the register; installed builds
show it through the existing `asset` field. Mark photo opens after each repair photo,
before upload, and the uploader can mark their own photos from the repair screen. The
marks are copied into report updates, move-in notices and assessments, and drawn there
on the web, PDF and app.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **9** / `755853` | **stable** |
| iOS TestFlight `1.0.0+25` | **36** / `755862` | **stable** |

Both built from one pinned worktree with production defines, published to staging and
set to stable with Yuxi's "do it all". Flutter analysis was clean and all **475 mobile
tests** passed. No icon added against either base (`Icons.draw_outlined` is in both);
`--allow-asset-diffs` covered the icon font and, on iOS, `NOTICES.Z`. No native
difference. iOS shared 77.6% of Dart code with its possible-slower-execution warning.
Physical devices **NOT RUN**.

## Photos sent at 2048px, and opened on their small copy: 28 October 2026 Singapore time

Source `8ad6bd2`, app only, pushed to `origin/main` before patching. Every evidence
picker (room and item, finding, repair, update, document) now asks `image_picker` for a
2048px long edge at JPEG 85, as the web always has, instead of the 3 to 6 MB camera
frame; stored originals are untouched. Opening or marking a photo draws its 640px
poster at once with its marks and swaps in the full photo on its first frame.
`marked_photo_test.dart` pins the swap.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **8** / `755029` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **35** / `755042` | **stable**, active and latest for iOS |

Both built from one pinned worktree with production defines. Flutter analysis was
clean and all **473 mobile tests** passed. No icon added against either base;
`--allow-asset-diffs` covered the known removal-only font difference. No native
difference (`maxWidth`/`maxHeight` are existing `image_picker` arguments). iOS shared
77.7% of Dart code with its possible-slower-execution warning. Physical devices
**NOT RUN**.

## Finding, repair and update photo tiles from a 640px WebP: 28 October 2026 Singapore time

Source `d9341e1`, pushed to `origin/main` after `20261028090000_photo_posters` was
applied to production (RLS on, no client privileges), and deployed by Vercel (READY,
`sin1`). Finding photos, repair evidence and update photos get posters in the new
`PhotoPoster` table, keyed by the original's path; all 8 in production were backfilled
from the pinned source. The finding editor, comparison, repair, addenda and report
tiles draw `posterUrl` and fall back to `url`; viewers keep the original.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **7** / `754949` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **34** / `754973` | **stable**, active and latest for iOS |

Both built from one pinned worktree with production defines. Flutter analysis was
clean and all **472 mobile tests** passed. No icon added against either base;
`--allow-asset-diffs` covered the known removal-only font difference. No native
difference. The first iOS publish failed on a DNS lookup of `api.shorebird.dev` after
building; the retry published. iOS shared 77.8% of Dart code with its
possible-slower-execution warning. Physical devices **NOT RUN**.

## Photo tiles from a 640px WebP: 28 October 2026 Singapore time

Source `51d2d6c`, pushed to `origin/main` and deployed by Vercel (READY, `sin1`) before
patching. Every photo tile downloaded the 3 to 6 MB camera original. The poster cron now
also makes each photo's poster, upright, within 640px, as WebP (15 to 80 KB), in
`Capture.posterPath`; all 332 production photos were backfilled from the pinned source
before the patch. The room, capture, check-in reference and report grid tiles draw
`posterUrl` and fall back to `url`; viewers, Mark photo and the PDF keep the original.
The inspection screen's room strip changed server side, so older builds gain it too.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **6** / `754900` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **33** / `754912` | **stable**, active and latest for iOS |

Both built from one pinned worktree with production defines. Flutter analysis was
clean and all **469 mobile tests** passed. No icon is added against either base, so
`--allow-asset-diffs` covered the known removal-only font difference. No native
difference. iOS shared 78.1% of Dart code with its possible-slower-execution warning.
Physical devices **NOT RUN**.

## Unmarked photos go to the report, and photos show as a grid: 27 October 2026 Singapore time

Source `6ae1816`, pushed to `origin/main` before patching. Leaving the multi-shot camera
now keeps and sends every photo exactly as Done does; the "Finish these photos?" sheet
with Finish later and Discard is gone, since marking is optional. The item and room
photo lists are a grid of thumbnails, three across on a phone, with a photo's note as
its caption and a status chip only while it is on its way. The detailed reason for a
paused upload is a notice above the grid. `multi_shot_leave_test.dart` fails on the
previous camera code.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **5** / `754141` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **32** / `754150` | **stable**, active and latest for iOS |

Both built from one pinned worktree with production defines. Flutter analysis was
clean and all **467 mobile tests** passed. No icon is added against either base; the
icon-font differences are removals only, so `--allow-asset-diffs` was used. No native
difference. iOS shared 78.5% of Dart code with its possible-slower-execution warning.
Rendered at a 390pt width only; physical devices **NOT RUN**.

## iOS TestFlight brought level with Android 29: 27 October 2026 Singapore time

Source `b7f897f`, pushed to `origin/main` before patching. iOS TestFlight `1.0.0+25`
had last been patched (30) from an isolated source; this patch carries current main:
the dark photo editor, the item photo screen, the room photo link fix, the Android 29
UX cleanup and the number-animation lifecycle fix. The findings chevron moved from
`Icons.keyboard_arrow_down`, absent from build 25's icon font, to
`Icons.keyboard_arrow_down_rounded`, present in both build 25 and Android 29.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| iOS TestFlight `1.0.0+25` | **31** / `754007` | **stable**, active and latest for iOS |

Against base `f9dd26d` no icon is added and only `Icons.info_outline` is removed, so
`--allow-asset-diffs` was used for that removal-only font difference. Shorebird found
no native difference: the new `in_app_purchase_android` plugin has no iOS code, and
`PlayBilling.install` returns early unless the platform is Android. Flutter analysis
was clean and all **466 mobile tests** passed. Shorebird shared 80.8% of Dart code and
emitted its possible-slower-execution warning, as earlier iOS patches did. Public iOS
24 and Android 29 are unchanged. Physical device **NOT RUN**.

## Fresh room photo links after a restart: 27 October 2026 Singapore time

Source `1cdc86a`, pushed to `origin/main` before patching. After a cold start the room
screen opened from the copy saved on the phone, whose signed photo links had expired.
`_stable` timed each link from when it was first shown, so it kept those dead links
for 45 minutes and discarded the server's fresh ones: every attached photo showed the
broken-image icon although production storage, the signed URLs and the JPEGs were
verified intact. It now reads each link's expiry from its token and keeps it only while
more than ten minutes remain. `room_photo_links_test.dart` fails on the old code.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **4** / `753955` | **stable**, active and latest |

Built from a pinned worktree with production defines. Flutter analysis was clean and
all **466 mobile tests** passed. No icon added or removed against patch 1's source;
the only native-file diff since base `89a8534` is the pure-Dart vendored
`number_flow_flutter` already shipped in patch 3. `--allow-asset-diffs` was used for
the same documented icon-font removal. No iOS patch. Physical device **NOT RUN**.

## Number animation lifecycle fix — 27 October 2026 Singapore time

Source `3f05b34d589e3ba850e8d74a18c120afe91213cb` is pushed to `origin/main`.
Android `1.0.0+29` patch **3**, ID **752855**, is **stable**, active and latest,
verified by patch info and list readback. All three Android architectures are
present. This includes patch 2's item-photo screen changes.

The reported `_TypeError` at `FlowRenderMixin._startExit.finish` was reproduced
when a number counter left the screen during an exit animation. Upstream 0.1.0
disposed its opacity controller during teardown, then its canceled ticker callback
disposed it again. Exiting digit wheels could also retain active tickers.

`mobile/packages/number_flow_flutter` retains the published 0.1.0 library, license
and package metadata. Its archive hash was verified against the previous lockfile;
only `flow_render.dart` has a Dart source change. Cleanup now belongs to the current
exit slot, canceled callbacks cannot affect revived slots, completed slots leave
the repaint list, and teardown invalidates callbacks before disposing all wheels.
Rolling numbers remain enabled. The local package README records provenance and
when to return to the hosted dependency. No native plugin was added or changed.

The original package failed four lifecycle reproductions with the matching stack.
The fix passes all **11 focused regressions**, full Flutter analysis, and all
**465 mobile tests**, including animation timing and reduced-motion checks.
Shorebird dry-run and native compatibility checks pass. All ten bundled assets
match the store release except the existing removal-only Material icon difference
from patch 1. Binary glyph comparison confirms no added glyphs, so the documented
`--allow-asset-diffs` allowance was used; no native override was used.

Built from the isolated, pinned source with production defines and Flutter 3.47.2.
Vercel auto-deployed the source as `dpl_8Zz6oynJBujFZXHQAS3gDkeAdbH8`, READY;
both production domains pass login and unauthenticated API checks. Evidence is in
`build/release-20261027-number-flow/`. Store tracks and iOS are unchanged. Physical
device verification remains **NOT RUN**. Close/reopen Kivilo, choose **Update**, then
reopen from its notification. The rollback target is Android 29 patch 2 / `752397`,
which retains the original animation defect. Never delete queued media on rollback.

## Item photo screen: 27 October 2026 Singapore time

Source `7096fdc`, pushed to `origin/main` before patching. On an item, Take photos is
now the footer with Choose photos as a text button under it, and Done moves to the
top right. The item screen no longer offers video (the room walkthrough video is
unchanged), its list is headed Photos and says when there are none yet.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+29` | **2** / `752397` | **stable**, active and latest |

Built from a pinned worktree of the source with production defines. Flutter analysis
was clean and all **454 mobile tests** passed. No icon was added or removed relative
to patch 1's source `7701842`, and there was no native diff against base `89a8534`;
the only asset difference is patch 1's documented `MaterialIcons-Regular.otf`
removal, so `--allow-asset-diffs` was used as before. No iOS patch was made. Rendered
at a 390pt width only; physical-device verification remains **NOT RUN**.

## Mobile UX cleanup and Android 29 fixes — 27 October 2026 Singapore time

Source `77018422d7c406944fa88c1d5c05efb3ae0873e9`, pushed to `origin/main` before
patching. Android `1.0.0+29` patch **1**, ID **752374**, is **stable**, active and
latest; read back at 07:53 Singapore time. All three Android architectures are
present. The patch was compiled with the release's Flutter3.47.2 from the pinned,
isolated checkout `/tmp/kivilo-ux-release-20261027`, with production runtime defines.

The app removes repeated billing/property/room actions, clarifies labels and report
states, and gives buttons and section actions consistent spacing at narrow widths
and larger text sizes. Repair-term review opens the actual agreement terms, and
own-account tenant signing no longer opens the in-person handover flow. The released
Home retains its existing loading/navigation structure; the unfinished task inbox
and context switcher are excluded and preserved in the main working directory.

The Addenda crash came from rendering a retained draft before initializing its date.
Fields now bind to the displayed draft without overwriting unsaved edits on refresh,
and Publish waits for that draft's pending-photo check. Native upload HTTP 408, 429,
500, 502, 503 and 504 results now show a temporary delay while retaining media and retrying
with stable capture identity. Permanent failures remain reported. This handles the
reported 504 correctly; it does not prevent an upstream gateway timeout.

The exact release passes Flutter analysis and all **454 mobile tests**. Nineteen
focused checks also cover the ported Home, repair navigation and four rendered Home
layouts. The other changed screens were rendered at phone widths and enlarged text.
Native compatibility passes without a native override. The only bundled asset
difference is the removed `info_outline` glyph: a binary cmap comparison proves
119 patch glyphs are a subset of the installed 120, with no added assets or glyphs.
The documented removal-only `--allow-asset-diffs` allowance was used; every other
Flutter asset matches the installed release. Proof and logs are in
`build/release-20261027-ux/`.

Vercel automatically deployed the same source as
`dpl_GUEPHkpNVW3KXV9C5rNhicMJJvuZ`, READY in `sin1`. Both production domains return
200 for `/login` and 401 for unauthenticated `/api/v1/me`. No backend source, native
dependencies, store tracks or minimum-build floor changed. No iOS patch was made.
Physical-device installation and interaction are **NOT RUN**. Build 29 checks at
launch: close/reopen Kivilo, choose **Update**, then reopen from its notification.
Rollback is to roll back Android 29 patch 1, returning to its original store code;
never delete queued media. Play purchase lifecycle testing remains a separate gate.

## Google Play subscriptions: implementation, 26 October 2026

Android Account opens **View personal & team plans**. The billing page selects
Personal or an active operational team, reads monthly prices from Google Play, and
offers the exact seat products permitted by the server. Owners/managers can purchase;
other members see the subscription manager. A seat change requires the matching
current Play purchase and replaces it with time proration. A purchase cannot transfer
between Kivilo accounts or teams, and the same Google Play account cannot buy the same
seat product twice for separate teams.

The Android-only `in_app_purchase_android` plugin adds a native dependency. This must
ship in a new Android store build, never a Shorebird patch. iOS has no new purchase
plugin or purchase interface. The app-wide listener submits purchases, restores and
pending payments to the authenticated backend; only the backend grants and acknowledges
them. Unconfirmed purchases stay recoverable through Google Play and retry on sign-in,
foreground return and after a temporary verification failure. Account plan usage refreshes
on foreground return and after verification. Existing Stripe subscriptions remain usable
and cannot be replaced by a second Play subscription.

Local verification: Flutter analysis passes and the full 424-test mobile suite passes
(23 billing tests, including account-switch and independent-token retries); an Android
debug APK builds with the new plugin. Signed Shorebird Android `1.0.0+29` was built
from `89a8534` with Flutter3.47.2 and released to Google Play’s internal track. Fresh
API readback confirms internal29 completed, production27 and all other tracks unchanged.
The bundle is 67,633,893 bytes, SHA-256
`7c4884372d3ed75ddd37e54eabd34399163d18bacaaf564711682c0911d4cd75`.
Build28 from `4b6cbad` remains unused in Play. No native overrides or global publish
action were used. Google rejected `changesNotSentForReview` for this automatically
published internal update; the successful commit retained `ERROR_IF_IN_REVIEW`.

The dedicated credential, 21 active subscriptions, authenticated RTDN and production
backend are configured. A genuine Google test notification returned HTTP200. The
Kivilo internal tester list is enabled for no-charge license tests. These checks do not
prove a completed Play purchase: licensed device purchase, restore, team seat change,
cancellation and accelerated renewal/expiry remain NOT RUN. Complete them before
public Android rollout. Use Google’s test payment instrument, not a real card.

## Dark multi-shot photo editor: 26 October 2026 Singapore time

Source `75f0157`, pushed to `origin/main` before release. Tapping a multi-shot thumbnail
now opens Mark photo directly, ready to draw, instead of a review screen and then the
mark screen. Note, Retake and Delete are labelled actions in the editor's top bar;
Retake and Delete keep the photo behind a four-second Undo before deleting it. Mark
photo is black everywhere it opens, with white labelled tools and pink only for the
selected tool and Save or Done. The Undo bar now sits above the shutter, status-bar
icons are light on the black screens, and thumbnails sit in equal tiles.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android internal `1.0.0+26` | **4** / `748925` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **30** / `748929` | **stable**, active and latest for iOS |

Only the camera-enabled internal bases were patched; the public bases and Android 27
are unchanged. The patch was built from isolated source `6111628`: the documented
internal patch source `4131393` plus only this work's three commits, so the Android 27
findings flow (whose `Icons.keyboard_arrow_down` the internal builds lack) was excluded.
The icon check against base `f9dd26d` printed nothing after `Icons.edit_note` was
replaced with `Icons.notes`, and there was no native diff. Flutter analysis was clean
and all 399 mobile tests passed on the patch source (401 on `main`). Shorebird accepted
both patches without native or asset overrides. Screens were checked by rendering at a
390pt width only; physical-device verification remains **NOT RUN**.

## Marked report photo crash fix: 25 October 2026 Singapore time

Source `5e3ed8e`, pushed to `origin/main` before release. A marked room photo in the
native report still read the retired annotation keys `width` and `height`, while current
captures store `w` and `h`. Opening a report containing one of those photos therefore
cast `null` to `num` during widget build. Room report photos now use the same guarded,
read-only marked-photo renderer as finding photos.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| iOS public `1.0.0+24` | **28** / `747728` | **stable**, active and latest |

The patch was built from isolated source `66d14db`: the documented public patch source
`a3ae996` plus only the crash-fix commit, so the newer native camera dependencies and
unrelated working-tree changes were excluded. Flutter analysis was clean, the focused
report and marked-photo suites passed all 12 tests, and all 398 mobile tests had passed
on the fix commit before release. Shorebird accepted the patch without native or asset
overrides. It shared 55.0% of Dart code and emitted the same possible-slower-execution
warning as earlier public iOS patches. Physical-device verification remains **NOT RUN**.

## Editable property details and assets: 24 October 2026 Singapore time

Source `a829173`, pushed to `origin/main` before release. Before a property has any sent
report, authorized agents can now correct its address, unit, postal code and property
type from Tenancy details, alongside the landlord and tenant names and the existing
tenancy fields. Once any report for that property has been sent, the property identity
stays read-only so agreed reports cannot be rewritten. Party updates also preserve
existing verified identities rather than silently renaming a shared account.

Authorized agents and landlords can now open an asset from the Property page, edit its
name, category, brand, model, serial number, location, notes and dates, or retire it.
Retirement keeps the asset and its history instead of deleting it. Tenants remain
read-only. Property, tenancy and asset changes are recorded in property history.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android production `1.0.0+25` | **28** / `746082` | **stable**, active and latest for Android |
| iOS public `1.0.0+24` | **27** / `746093` | **stable**, active and latest |
| Android internal `1.0.0+26` | **3** / `746095` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **29** / `746100` | **stable**, active and latest for iOS |
| Android pending production `1.0.0+27` | **2** / `746105` | **stable**, active and latest |

The production backend deployment is Ready and aliased to `my.kivilo.app`. Typecheck,
lint and the production web build passed; the focused tenancy-details and maintenance
integration suites passed all 15 tests. Flutter analysis was clean, all **400 mobile
tests** passed, and the focused property suite passed all 12 tests. The public bases were
patched from isolated source `a3ae996` (base `6ecc47b`), the internal bases from
`4131393` (base `428e7cd`), and Android 27 from `cd4503e` (base `02dbeeb`). Shorebird
accepted every patch without native or asset overrides. The iOS 24 build shared 55.2%
of Dart code and emitted its possible-slower-execution warning. Physical-device
verification remains **NOT RUN**. Android 27 remains subject to its existing managed
Play rollout; this patch does not publish that store release.

## Visible mobile team-name editing: 24 October 2026 Singapore time

Source `d317bbf`, pushed to `origin/main` before release. The native Team page now puts
the team name in a visible Team details card at the top, with an explicit Edit control
for owners and managers. Ordinary agents see the same control and the existing message
naming the owner or manager who can make the change.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android production `1.0.0+25` | **26** / `745934` | **stable**, active and latest for Android |
| iOS public `1.0.0+24` | **26** / `745940` | **stable**, active and latest |
| Android internal `1.0.0+26` | **2** / `745942` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **27** / `745953` | **stable**, active and latest for iOS |
| Android pending production `1.0.0+27` | **1** / `745956` | **stable**, active and latest |

Flutter analysis was clean, all **399 mobile tests** passed, and the focused team suite
passed all 23 tests. The public bases were patched from isolated source `6ecc47b`, the
internal bases from `428e7cd`, and Android 27 from `02dbeeb`, so concurrent report-photo
work was not included. Shorebird accepted every patch without native or asset overrides;
the iOS 24 build shared 55.6% of Dart code and emitted its possible-slower-execution
warning. Physical-device verification remains **NOT RUN**. Android 27 remains subject to
its existing managed Play rollout; this patch does not publish that store release.

## Android 27 multi-shot findings release: 24 October 2026 Singapore time

Source `d9bdbb1`, pushed to `origin/main` before release. Android `1.0.0+27`
contains the continuous multi-shot camera and future native picker dependencies from
build 26 together with the latest tenancy screens and the revised check-out findings
flow. Findings now use the same durable multi-shot queue as room capture; the inspector
can keep shooting, then review, mark, note or delete photos before saving. The findings
overview presents one clear choice between recording a change and confirming none, and
Back leaves Add finding while preserving its local draft. Change item is the explicit
route to the chooser.

Shorebird release **922789** is active for Android `1.0.0+27`. Google Play accepted the
same signed AAB as version code 27, validated edit `09289766711693415715`, and committed
the production release for Singapore. The Play Console Publishing overview shows
**Kivilo 1.0.0 (27) · Start full rollout** under **Changes in review**. Managed
publishing is on, so approval will leave it waiting for an explicit Publish action; it
is not live yet. Android production remains build 25 until that action completes.

The AAB is `build/release-artifacts/android/build27/kivilo-v27.aab`, SHA-256
`da424cd1f3f81449e26bd023fe910ba320d9702897d81f07fdcc7e09f375976c`. Google Play's
upload response returned the same hash. It is signed by the established `CN=Kivilo
Upload` certificate (SHA-256 `6D:2B:E9:B2:74:5C:E9:8A:BD:AC:E4:16:2A:20:72:2A:57:30:5B:3C:D9:5D:F4:E7:39:58:EA:16:92:E8:36:E7`).

Flutter analysis was clean and all **398 mobile tests** passed from the isolated release
source. Physical-device verification of finding multi-shot, draft resume, drawing and
upload handoff remains **NOT RUN**. Apple's public `1.0.0` is still
`WAITING_FOR_REVIEW`; no iOS build, submission, metadata or screenshot was changed.

## Viewable tenancy details and joined property actions: 24 October 2026 Singapore time

Source `c6792bd`, pushed to `origin/main` before release. Tenancy details now always open:
an agent can read the landlord and tenant, optional emails, dates, rent and deposit even
after those values are fixed by a sent report. Missing emails are shown as not provided.
Editable details require an explicit confirmation before saving. Details already covered
by a sent or signed report remain read-only because those values and party identities are
part of the signature fingerprint; changing them in place would make the rendered report
differ from what the parties signed.

The Property page now groups Continue check-in/check-out, Tenancy details and Documents
inside one joined action card instead of presenting Tenancy details as a separate card.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **24** / `745798` | **stable**, active and latest |
| iOS `1.0.0+24` | **25** / `745805` | **stable**, active and latest |
| Android internal `1.0.0+26` | **1** / `745843` | **stable**, active and latest |
| iOS TestFlight `1.0.0+25` | **25** / `745855` | **stable**, active and latest |

Promoted on Yuxi's explicit go. The patch was built from isolated source `1a880fd`, which
is the public stable tenancy source `a499015` plus only commits `90750df` and `c6792bd`;
the concurrent multi-shot camera dependencies were deliberately excluded. Flutter
analysis, all 395 tests on `main`, and all 11 focused property tests in the isolated
release source passed. Shorebird accepted both patches without overrides and retained
the Android Material icon asset size. iOS shared 55.6% of Dart code and emitted its
possible-slower-execution warning. Physical-device verification remains **NOT RUN**.

The internal native builds were patched separately from clean source `c6792bd`, which
matches their multi-shot camera dependencies. Android 26 patch 1 and iOS 25 patch 25
passed Shorebird's applicability check without overrides. The iOS archive validated as
exactly `1.0.0 (25)` before patch publication. No Play Console or App Store Connect
binary, track, submission or metadata was changed.

Rollback: Android patch **23** / `745755`, iOS patch **24** / `745765`.
The internal native builds roll back to their unpatched releases.

## Multi-shot camera native bases: 24 October 2026 Singapore time

Source `f9dd26d`, pushed to `origin/main` before release. Photos now open a continuous
rear-camera session with flash, lens switching and pinch zoom. Every shutter is saved
immediately to the existing durable account-scoped queue and kept by default, but held
from upload until the inspector taps Done. The inspector can swipe the set, zoom, add a
photo note, draw with the existing mark editor, retake, delete with Undo, or leave and
resume the unfinished set. Done releases the whole kept set atomically to the uploader.

This required native binaries. The release adds Flutter's official `camera` plugin for
continuous capture and official `file_selector` package so a later native supporting-
document picker will not require another dependency-only build. No speculative QR,
location, NFC, Bluetooth, OCR, speech, biometric or 360-camera dependency was added.

| Platform / release | Shorebird release | Internal track read-back |
| --- | --- | --- |
| Android `1.0.0+26` | `922723`, active | Play internal **PUBLISHED** on 26 |
| iOS `1.0.0+25` | `906190`, iOS active | build `5fdb4d66-a21c-4b5e-974d-f9169ab889ab` **VALID**, in `Kivilo Internal` |

Android production remains `1.0.0+25`, **PUBLISHED**. Apple's public `1.0.0` remains
`WAITING_FOR_REVIEW` with build `24` selected; build 25 was not selected for the public
version and the review submission was not canceled or resubmitted. Its build-specific
non-exempt-encryption answer is `false`.

Both bases were built from the pushed source with production configuration and pinned
Shorebird Flutter `3.47.2`. The Android AAB is
`build/release-artifacts/android/build26/kivilo-v26.aab`, SHA-256
`9fe206f86d63fa9fd4b5ff5bfc39732365056e21a7e856f2080edaf598138764`; Play accepted
that exact hash as version code 26. It is signed by the established Kivilo upload
certificate, and the merged manifest confirms package `one.kivilo.kivilo`, version 26,
camera access and none of `READ_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`,
`READ_MEDIA_VIDEO` or `READ_MEDIA_AUDIO`. Play edit `07042011395115999380` validated
and committed only the internal track.

The iOS IPA is `build/release-artifacts/ios/build25/kivilo.ipa`, SHA-256
`1042cd7dab7e6dbe419b938fddefe88258019008827b05e9679e01d45eeb7712`. It passed strict
deep code-sign verification for team `4N9TA3WSYM`, production APNs and
`get-task-allow=false`; its embedded version is `1.0.0 (25)`, deployment target 15.0,
and it contains both `camera_avfoundation` and `file_selector_ios`. Apple accepted
delivery `5fdb4d66-a21c-4b5e-974d-f9169ab889ab` without errors. Matching dSYMs are
archived beside the IPA.

Flutter analysis was clean and all **394 mobile tests** passed. The signed Android and
unsigned iOS compilation checks also passed before the Shorebird releases. There was no
database or server change. A real phone was not connected: rapid-shutter behavior,
camera lifecycle across background/force-quit, retake, drawing, Done upload handoff and
low-storage behavior remain **NOT RUN** on physical Android and iPhone. Keep both builds
internal until those checks pass; do not promote Android production or select iOS 25 for
the public version on this evidence alone.

## Editable tenancy details: 24 October 2026 Singapore time

Source `a499015`, pushed to `origin/main` before release. The native Property page now
has a Tenancy details editor for the landlord and tenant email addresses, tenancy dates,
rent and deposit, including email fields that were left blank when the property was
created. The shared backend route uses the existing agent authorization boundary, locks
and rechecks the tenancy, refuses edits after a report is sent, and records the change in
property history. Party email changes reassign the tenancy party instead of mutating a
possibly shared stakeholder identity.

Vercel deployment `dpl_CmXiGr3PHutUqJWn1TJ3247pVjS6` was Ready in `sin1`; an
unauthenticated production smoke request matched the new
`/api/v1/tenancies/[id]/details` route and returned the expected `401`.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **23** / `745755` | **stable**, active and latest |
| iOS `1.0.0+24` | **24** / `745765` | **stable**, active and latest |

Promoted on Yuxi's explicit go. Web typecheck, lint and production build passed, along
with 133 unit tests and the two focused integration cases. Flutter analysis, all 390
mobile tests and focused editor widget tests passed. There is no migration, plugin,
native configuration or asset change; the editor uses a Material icon already present
in the installed release. Shorebird accepted both patches without overrides. iOS shared
55.6% of Dart code and emitted its possible-slower-execution warning. Physical-device
verification remains **NOT RUN**.

App Store Connect reported `READY_FOR_SALE` before this release, ending the temporary
store freeze. This release nevertheless used Shorebird only: no App Store build,
submission, metadata or screenshot was changed.

Rollback: Android patch **21** / `745626`, iOS patch **22** / `745635`. Pre-existing
Android patch **22** / `745717` and iOS patch **23** / `745724` remain on staging and
were not promoted.

## Team report branding and persistent app tabs: 24 October 2026 Singapore time

Source `a4a2f1e`, pushed to `origin/main` before release. Team owners and managers can
set their agency licence, office phone and logo from the Team page on web and mobile.
Reports for team work freeze and show that team branding alongside the responsible
agent's CEA registration and contact details; personal reports keep personal branding.
The mobile Home and Properties tabs also remain mounted after first opening, preserving
their loaded data and scroll position instead of showing another loading spinner when an
agent switches back.

Migration `20261024140000_team_report_branding` was applied before the production deploy.
Vercel deployment `dpl_AUnQMZ8suNvQ7C1usWVq8U1LvUf2`, built from the same commit, is
Ready in `sin1` and serves `my.kivilo.app`.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **21** / `745626` | **stable**, active and latest |
| iOS `1.0.0+24` | **22** / `745635` | **stable**, active and latest |

Promoted on Yuxi's explicit go. Web typecheck, lint and production build passed, along
with 132 unit tests, 277 integration tests and 24 Playwright tests. Flutter analysis and
all 389 mobile tests passed. The release adds no plugin, native configuration, asset or
Material icon change. The iOS IPA passed strict deep code-sign verification; Shorebird
shared 55.6% of iOS Dart code and emitted its possible-slower-execution warning. Apple's
store submission was not changed. Physical-device verification remains **NOT RUN**.

Rollback: Android patch **20** / `745566`, iOS patch **21** / `745576`.

## Property actions and direct team navigation: 24 October 2026 Singapore time

App-only. Mobile source `877adc9a7bcb10757f04ef73a94e5193ec532909`, pushed to
`origin/main` before patching. Property-level actions now live in one Property page:
asset fields have consistent spacing, tenancy access sits under More, and the lifecycle
screen contains only archive, delete or restore as appropriate. The Team picker uses its
team card as the action instead of repeating it in a button. Account now lists every team
directly; tapping a team opens its members and assigned work without an intermediate Team
directory. “Add another team” retains team creation and invitations.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **20** / `745566` | **stable**, active and latest |
| iOS `1.0.0+24` | **21** / `745576` | **stable**, active and latest |

Promoted on Yuxi's explicit go. Flutter analysis and all 22 focused Account, team and
property-management tests passed. This is Dart-only: no backend, migration, plugin,
native configuration, asset or new icon change. Both patch builds kept the release's
MaterialIcons font hash (`faa4e86d`), and the iOS archive passed strict deep code-sign
verification. Shorebird shared 56.3% of iOS Dart code with its usual possible-slower-
execution warning. Apple’s store submission was not changed. Physical-device verification
remains **NOT RUN**.

Staging Android patch 19 and iOS patch 20 were built before the direct-team navigation
change, never promoted, and are superseded. Rollback: Android patch **18** / `745516`,
iOS patch **19** / `745518`.

## One property workspace: 24 October 2026 Singapore time

App-only. Source `9f89f7392c8175d1136c6fc78fcef2264c5db67a`, pushed to
`origin/main` before patching. An agent's property page is now the workspace for the
current tenancy, reports, documents, people and access, repairs, repair costs, assets,
timeline, history and settings. Home property cards open that page. The active inspection
appears once as Continue check-in/check-out, and the inspection screen stays focused on
rooms, review and signatures instead of repeating property-level controls. A single term
does not show a redundant Current tenancy heading. Landlord and tenant tenancy views are
unchanged.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **18** / `745516` | **stable**, active and latest |
| iOS `1.0.0+24` | **19** / `745518` | **stable**, active and latest |

Promoted on Yuxi's explicit go shortly after 13:00 Singapore time. Flutter analysis and
all 36 focused property, Home and access tests passed; the complete 385-test mobile suite
passed before the formatting-only diff was removed. This is Dart-only: no backend,
migration, plugin, native configuration, asset or new icon change. Shorebird accepted
both patches without overrides. iOS shared 56.2% of Dart code with the usual
possible-slower-execution warning. Apple’s store submission was not changed.
Physical-device verification remains **NOT RUN**.

Rollback: Android patch **17** / `745463`, iOS patch **18** / `745485`.
Receipts are in `build/release-20261024-property-workspace/`.

## Keep recent pages on screen: 24 October 2026 Singapore time

App-only. Source `f5012cb`, pushed to `origin/main` before patching. Recent page data now
stays in process memory while a fresh server copy loads, and navigation reuses the same
API and saved-cache instances. Returning to Home, Properties, reports, rooms, documents,
repairs, settings, notifications and team screens therefore keeps the page visible instead
of replacing it with a loading spinner. Cold first loads still show loading, and account
changes or an authorization refusal clear data for that account.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **17** / `745463` | **stable**, active and latest |
| iOS `1.0.0+24` | **18** / `745485` | **stable**, active and latest |

Promoted on Yuxi's explicit go at 11:31 Bangkok time. Flutter analysis and all **384
mobile tests** passed before release. This is Dart-only: no plugin, native configuration,
asset or icon change. Both builds contain the same 10 assets and unchanged MaterialIcons
font (`faa4e86d`); the iOS archive passes `codesign --verify --deep --strict`. Apple’s
store submission was not changed. Physical-device verification remains **NOT RUN**.

Rollback: Android patch **16** / `743664`, iOS patch **17** / `743674`. Receipts and the
exported iOS IPA are in `build/release-20261024-navigation/`.

## Screens open from the saved copy: 23 October 2026 Singapore time

App-only. Source `3b89e0a`, built from clean worktrees pinned to it, includes Documents
(`a26d9f1`) and everything above it.

| Platform / installed release | Patch | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **16** | **stable** |
| iOS `1.0.0+24` | **17** | **stable** |

Promoted on Yuxi's standing go. Both have 10 assets and the unchanged MaterialIcons
font (`faa4e86d`); the iOS app passes `codesign --verify --deep --strict`. Receipts are in
`build/release-20261023-account/`. Staging patches Android 15 and iOS 16 (`f7773ff`,
without the Account page) were never promoted and are superseded.

Every list and detail screen, and now Account, shows what this phone saved last time and
replaces it with the server's answer (`Api.load`), so moving between pages no longer
returns to a spinner. Pull to refresh keeps the list on screen. A refusal from the
server forgets the saved copy only for the same signed-in account.

## Tenancy agreements and supporting documents: 23 October 2026 Singapore time

Source `74904b82268025c9051ebbb987fc0f5bffe59984` is live on production, Vercel
`dpl_4b5jjqtjD4pkPLq8DYX9bxhLrWos`, Ready in `sin1`. Both additive migrations,
`20261023090000_supporting_documents` and `20261023120000_tenancy_agreement`, were
applied first. All 36 production migration checksums match, with no failed or pending
migration and existing record counts unchanged. Authenticated production smoke passed.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **14** / `743531` | **stable**, active and latest |
| iOS `1.0.0+24` | **15** / `743545` | **stable**, active and latest |

Promoted on Yuxi's "Ship the backend and app patches" and read back at **17:52 Singapore
time**. Built from separate clean worktrees pinned to the source above. This includes
the shipped Properties, history/bin and button-system work through `95df445`.
The concurrent session's optional `888fe5a` and unfinished cache-loading work are excluded.

Documents lead with the tenancy agreement, uploadable by the tenant, landlord or a full
tenancy agent. Optional requested documents sit below it. Every authorized property term
has a Documents entry, including earlier terms; historical inspection-only grants do not.
Tenant names and term dates distinguish renewals. Request links reveal the requested
upload and preserve that target through the app's PDF browser handoff and web sign-in.

Photos use the durable account-scoped queue, including offline agreement capture and
Android picker recovery. PDF selection opens authenticated web upload. Documents stay
private and outside condition reports, fingerprints and PDFs, and never block signing.
The app and web review deterministic PDF text suggestions, with no AI; an agent or
landlord confirms the page, quote, contribution rule and exceptions. Confirmed first-amount
terms prefill repair proposals, each still requiring its own cost agreement. Scans/photos
support manual entry, and replacement agreements flag earlier terms for review.
Existing document mutations record tenancy-scoped history in the same transaction;
this release adds no document archive/delete action.

Verification: typecheck, zero-warning lint, production build, **129 unit**, **276
integration**, **24 browser** scenarios and **379 mobile tests**, with clean Flutter
analysis. Browser passes include two targeted reruns for missing local sandbox billing
configuration and sign-in navigation timing; no source fixes were needed. Phone layouts
were rendered and inspected. PDF extraction passed using only deployment-traced files
on Node 24, including malformed-file fallback. Production smoke verified private storage,
tenant context, document permissions, owner pinning, identical missing/forbidden responses
and installed-client compatibility, with no app-data or email changes.

No plugin, native configuration, asset or new icon change. All ten bundled assets and
MaterialIcons match the original releases byte for byte; native compatibility and iOS
strict deep code-sign verification passed without overrides. iOS shared **56.9%** of Dart
code with Shorebird's possible-slower-execution warning. Physical-device delivery and
performance rehearsal remain **NOT RUN**. Apple still showed `WAITING_FOR_REVIEW` on
23 October; no store upload, submission or metadata change was made.

Rollback: Android patch **13** / `743430`, iOS patch **14** / `743437`; retain the additive
backend schema. Receipts, logs and verified bundles:
`build/release-20261023-documents/`, especially `stable-release.json` and
`verification/checks.json`.

## Button system, Account bar and repair spacing: 23 October 2026 Singapore time

Source `99bd861`, Dart only. Android `1.0.0+25` patch **13** / `743430` and iOS `1.0.0+24`
patch **14** / `743437`, both **stable**, read back at 17:06 Singapore time, shipped under
Yuxi's standing go for production. Four button kinds only: pink primary, soft pink
secondary (outlined and text buttons alike), bare tertiary text, and danger as a red
outline (solid red to confirm). The Account tab lost its duplicate bar; the repair card's
stacked actions are spaced. 361 mobile tests; font and assets match the release; iOS
strict code-sign passed, 66.4% shared. Rollback: Android **12**, iOS **13**.

## Properties tab: 23 October 2026 Singapore time

Source `dc497bb`. Backend first: `GET /api/v1/property-work` and
`GET /api/v1/properties/[id]/overview`, live on production (`dpl_CewShWquderzvMiDMG5jYJ8F39Qz`,
`sin1`), no migration. `GET /api/v1/inspections` is unchanged for released builds.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **12** / `743040` | **stable**, active and latest |
| iOS `1.0.0+24` | **13** / `743044` | **stable**, active and latest |

The Inspections tab became Properties: one card per property at the stage of its newest
term, stage filters plus Archived and Recently deleted (Account → Properties removed),
and a property page with every term's reports, repairs, timeline, history and settings.
`/inspections` notification links open the tab. Set to stable at **14:04 Singapore
time** on Yuxi's "ship it". 361 mobile tests, 249 integration, 107 unit, typecheck, lint
and build passed. The icon set matches the shipped build (the filled `fact_check` icon
moved from the old tab to completed reports, keeping the font byte-identical); iOS
strict code-sign passed, 65.8% shared Dart code. Rollback: Android **11** (`742989`),
iOS **12** (`742999`). Receipt: `build/release-20261023-properties/stable-release.json`.
Not yet seen on a device. The web version is the next phase.

## Property history, full-width buttons and one visual system: 23 October 2026 Singapore time

Sources `2091c08` (property history and the 30-day bin), `61667e6` (full-width buttons,
one button gap, tighter Inspections and Home) and `45868f7` (shared padding, section
spacing, titles, notices, load-error and empty messages, delete styles, palette and
wording). Backend live first: production migration `20261023120000_property_history`
applied, then main deployed in `sin1`.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **11** / `742989` | **stable**, active and latest |
| iOS `1.0.0+24` | **12** / `742999` | **stable**, active and latest |

Set to stable at **13:40 Singapore time** on Yuxi's "ship the history together with
the consistency pass". Staging patches Android 9/10 and iOS 10/11 were superseded and
never promoted. Checks: 359 mobile tests and clean analysis; 107 unit, 245 integration
and the browser suite with the new history and locked-action tests. Assets and icon
font match the release; iOS strict code-sign passed, 66.0% shared Dart code with the
usual warning. Rollback: Android **8** (`742648`), iOS **9** (`742654`). Receipt:
`build/release-20261023-consistency/stable-release.json`. Not yet seen on a device.

## Workspace defaults and tidier controls: 23 October 2026 Singapore time

Source `cadea8f`, live on production (Vercel `dpl_HS3amzmwGhTZhNHvumUbi4tDZ4BQ`,
Ready in `sin1`, deployed from a clean worktree) and on stable:

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **8** / `742648` | **stable**, active and latest |
| iOS `1.0.0+24` | **9** / `742654` | **stable**, active and latest |

Lists default to All properties (was "All my work") on web and app. Creating, joining
or viewing a team no longer switches anyone's workspace: Yuxi's properties vanished
from view after creating a team because both clients saved the new team as the choice.
The app's workspace picker carries "Add a team" in place of the Teams button and team
description; Home's actions span the width; the Inspections tab has no duplicate title
bar (a pushed route keeps a back button); Account drops the website deletion link and
Sign out uses the page's card style. 356 mobile, 107 web unit and the five
team-management browser tests passed. Built and verified from clean worktrees
because the shared checkout held another session's uncommitted work. Assets and icon
font match the release; iOS strict code-sign passed, 65.9% shared Dart code with the
usual warning. Set to stable on Yuxi's "ship it" at **10:31 Singapore time**.
Rollback: Android **7** (`741797`), iOS **8** (`741807`). Receipt:
`build/release-20261023-workspace/stable-release.json`. Not yet seen on a device.

## Kivilo pickers in place of Material dropdowns: 23 October 2026 Singapore time

Source `b7cb3ff`, Dart only; no backend, migration, plugin or asset change.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **7** / `741797` | **stable**, active and latest |
| iOS `1.0.0+24` | **8** / `741807` | **stable**, active and latest |

Yuxi found the invite drawer's Role menu floating unstyled above the drawer: Material's
dropdown places its menu once, from where the field was before the keyboard closed.
All eight team-era dropdowns now use `KiviloSegmentedControl` (roles) or
`KiviloSelectField` (lists), and `test/no_platform_menus_test.dart` fails on any
Material dropdown or popup menu. Clean analysis and all **356 mobile tests** passed.
Built from pinned worktrees, staging first, set to stable on Yuxi's "ship it" at
**09:14 Singapore time**. Both bundles keep the release's ten assets and icon font;
iOS strict code-sign passed, 66.0% shared Dart code with the usual warning.
Rollback: Android patch **6** (`741645`), iOS patch **7** (`741655`). Receipt:
`build/release-20261023-pickers/stable-release.json`. The patch reaching Yuxi's phone
(patch 6 / 7) was confirmed by a screenshot of the new Team screen; this fix itself is not yet
seen on a device.

## Teams, property management and team workspaces: 22 October 2026 Singapore time

Source `8570e7fefb44c46cf03bf6beca2aff85b9dcf943` (team management `a327c95` plus
team-first workspaces) is live on the production domain, Vercel
`dpl_ETzguj25AxuvyCBZS8oPdDiM9bPx`, Ready in `sin1`. Before the push,
`20261022100000_agency_management_property_lifecycle` and then
`20261022103000_frozen_report_agent` were applied to production. Read-back: no pending
or failed migrations, all 16 sent or signed reports frozen to their agent, no draft
frozen. A schema diff showed only these two migrations plus two older, unrelated
differences (the `ReportAddendum_disputedById_fkey` delete rule and a truncated
`FindingPhotoDraft` index name), left untouched.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **6** / `741645` | **stable**, active and latest |
| iOS `1.0.0+24` | **7** / `741655` | **stable**, active and latest |

Built from separate detached worktrees of the exact source with Shorebird Flutter
`3.47.2`, Android with `--build-number=25`, published to staging, then set to stable
with Yuxi's "do all" at **23:55 Singapore time on 22 October** (Shorebird's `patches promote` is now
`patches set-track --release --patch --track stable`). Native and asset checks passed
without overrides; both bundles carry the release's ten assets and MaterialIcons
SHA-256 `faa4e86d…cf70d2`. iOS strict code-sign verification passed; Shorebird shared
**61.9%** of Dart code and gave its usual possible-slower-execution warning.
Physical-device delivery and interaction are **NOT RUN**. Receipt:
`build/release-20261022-team/stable-release.json`.

Rollback baselines are Android25 patch **5** (ID `739033`) and iOS24 patch **6**
(ID `739038`). They predate agency membership but the migrations are additive, so the
old app works against the new backend. Never roll the backend back to rules that lose
agency revocation or frozen report agents. The store freeze is unchanged.

Persistent teams include verified invitations,
roles, assignment, handover, removal with reassignment and activity. My work and Team
work use server authorization filters. Personal tenancies stay personal until explicitly
moved. Account and inspection screens lead to property settings, with Archive and a
Danger zone: eligible drafts enter a recoverable 30-day trash; protected history is
archived. Buttons have visible boundaries and navigation rows retain chevrons.

Flutter 3.47.2 analysis and all **345 mobile tests** passed, including 19 new team,
property and access-recovery regressions. Backend typecheck, lint, 107 unit and 229
integration tests, all 19 browser tests and the production build passed. Logs and
phone viewport previews are in `build/team-property-management-20261022/`; details
are in `plans/work-status.md`. There are no new plugins, bundled assets, icon glyphs, native
configuration or version changes. The team-first workspace follow-up added no
migration and passed 237 integration, 20 browser and 354 mobile tests
(`build/team-workspace-20261022/`).

## Photo upload handoff: 22 October 2026 Singapore time

Source `f633d7f04f4d5938f7b9e47d0094381dc69881e1` is live on the production domain,
Vercel `dpl_J6uMEDrb141uZTrcaNKiLeuq9hNR`, Ready in `sin1`. Only two Dart
implementation files and two Dart test files changed from the documented consolidated
release; the backend, database, native configuration and dependencies are unchanged.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **5** / `739033` | **stable**, active and latest |
| iOS `1.0.0+24` | **6** / `739038` | **stable**, active and latest |

Both were promoted from staging and read back on these exact release targets at
**08:18:15 Singapore time on 22 October**; see
`build/release-20261022-photo-handoff/stable-release.json`.

An uploaded room photo could disappear when its local card left the queue before the
refreshed server list arrived, then flash again while its new network image decoded.
The card now keeps its client identity and decoded preview through that handoff.
Upload-completion refreshes are coalesced, pending and saved rows remain one ordered
entry, and the image and annotation overlay stay aligned. Durable upload confirmation
and queue/file cleanup rules are unchanged.

Clean Flutter analysis and all **326 mobile tests** passed, including **15 new**
handoff/image regressions. The previous backend verification remains applicable.
Both platforms passed native/asset checks without overrides; bundled assets match
the original release bytes. iOS strict code-sign verification also passed. Shorebird
reported **74.2%** shared Dart code for iOS and the same possible slower-execution
warning seen on previous patches. Physical-device delivery, flicker and performance
checks are **NOT RUN**. Evidence is under `build/release-20261022-photo-handoff/`.
iOS VM-code SHA-256:
`355337c0cfc845678f916b6704d6d93ab1e10b6537b1e55bd4cae3da5f1d6029`.

Rollback baselines for this patch are Android25 patch **4** (ID `738237`) and iOS24
patch **5** (ID `738246`); preserve queued media. The earlier additive database and
explicit-grant authorization recovery rules still apply. Apple was read again at
08:13 Singapore time: `1.0.0` remains `WAITING_FOR_REVIEW`, selected build24 is `VALID`.
The store freeze remains in force; no store submission or native configuration changed.

## Consolidated release: earlier on 22 October 2026 Singapore time

Source `298f3b3e5f0763f85aa9d4c80e9ca9e5b57e2f49` was deployed to the production
domain, Vercel `dpl_2DNJ3CiT5Nzrt5dEv3Z7WboGRLLS`, Ready in `sin1`. This combined main's
single-handle inventory drawers, inventory-first capture, illustrated Home and guidance,
finding photos and markup, and explicit tenancy collaboration.

| Platform / installed release | Patch / ID | Track read-back |
| --- | --- | --- |
| Android `1.0.0+25` | **4** / `738237` | **stable**, active and latest at the read-back below |
| iOS `1.0.0+24` | **5** / `738246` | **stable**, active and latest at the read-back below |

Both were promoted from staging with the authorized go after automated checks.
Fresh read-back at **01:21:53 Singapore time on 22 October** confirms these exact
release targets, IDs and stable status (`build/release-20261021/stable-release.json`).

Both platforms were built from separate clean checkouts of the exact source with
Shorebird Flutter `3.47.2`, production configuration and existing signing setup.
Android keeps CLI `--build-number=25`; iOS keeps its export options. Native and asset
compatibility checks passed without overrides. All ten bundled assets match their
original releases byte for byte, including MaterialIcons SHA-256
`faa4e86d697b1fcedea02bc708f6c9da7c2e1dfa1f788bb90e1d2ba238cf70d2`.
The initial builds stopped at the changed icon-font check. The final source uses
existing release glyphs for camera/library controls and an accessible expanding
lesson control; the rebuilt font matches, without bundling assets or bypassing checks.

iOS strict code-sign verification also passed. As on previous iOS patches, Shorebird
warned that patched execution may be slower: this patch shares **73.7%** of Dart code
with the original release. No check was overridden; physical-device performance is
**NOT RUN**. iOS VM-code SHA-256:
`9adfc98a6d581acc7f28784af645df4425abb1f4d0ab36c57a911c9310af1ad2`.

Before pushing the backend, `20261021090000_finding_photos` and then
`20261021130000_tenancy_collaborators` were applied to production. Read-back found no
pending/failed migrations, no missing access grants and all ten existing notification
scopes correct; no team or historical-conductor grants were needed for the existing
24 tenancies and 30 inspections. The final production smoke verified bearer identity,
inspection/access/draft reads, private signed photo delivery, and identical 404s for
missing and forbidden records. It sent no email and created no application records.

Finding photos use resumable personal drafts, durable uploads and retry identifiers;
saved evidence appears in the app, web and assessment PDF (`RENDER_VERSION=7`). A
removed collaborator's unfinished personal draft keeps its rows and bytes, stays out
of publication and no longer blocks the lead's saved findings. Restoring that person's
inspection access makes the unfinished draft block publication again. New tenancies
are private; only the lead manages selected collaborators, and renewal sharing is
explicitly opt-in. Billing teams grant no access.

Verification: typecheck, zero-warning lint, production build, **105 unit**, **198
integration**, **15 end-to-end** tests with local Mailpit, clean Flutter analysis and
**311 mobile tests**. Eight PDF renderer tests passed and all five finding-photo
fixture pages were visually checked, including marks over the untouched photographs.
Stable publication after these automated checks was authorized; **physical-device
delivery and every interaction/rehearsal check are NOT RUN**. Receipts and logs are in
`build/release-20261021/`, with final patch artifacts under each platform's `final/`.

Rollback baselines are Android25 patch **3** (ID `734030`) and iOS24 patch **4**
(ID `734035`). Roll back only a newly published patch if needed and preserve queued
media. Keep the additive migrations. Backend recovery must retain explicit-grant
authorization: restoring the old team-based rules could restore revoked access.
Apple still reports `WAITING_FOR_REVIEW` for `1.0.0` build24; no store binary,
submission, metadata, screenshots, version or minimum-build floor changed.

## Illustrated onboarding: included in the consolidated release

The native Home, handover guide and empty states load public decorative artwork from
`<API_BASE origin>/illustrations/<content-hashed filename>.webp`. The eight files in
`public/illustrations/` and the narrow cache header in `next.config.ts` are live on
`https://kivilo.nottoosweetlabs.com`, deployed automatically by Vercel after commit
`ddb4012a61a747fab81c86197468645ea508c492` was pushed to `main` on 21 October 2026.
All eight URLs were verified without a session: HTTP 200, `image/webp`, exact hashes,
preserved transparency and `Cache-Control: public, max-age=31536000, immutable`.
Production deployment: `7221229836` (GitHub), Vercel `9bkzYZALRdaRR5sXBnJt8iyUFeWn`.
Keep previously published hashed files: older installed versions still reference
them. These are public brand images; property evidence remains in the private
captures bucket.

Original PNGs live in `mobile/design/illustrations/`, outside the app bundle and public
hosting. Regenerate the 192px thumbnails and 768px artwork from the repository root
with `pnpm exec tsx scripts/optimize-illustrations.ts`; sizes, dimensions and hashes
are recorded in `mobile/design/illustration-assets.json`. Update the native rendition
map when artwork changes. WebP preserves transparency and strips metadata. The app
uses disk and memory caching, limits decoded pixels to the displayed size, and keeps
the guidance and actions available if an illustration cannot load.

No images, plugins or configuration are added to the installed app bundle. This
removes the bundled-asset obstacle to a Dart-only Shorebird patch; normal native,
asset and icon compatibility checks still apply, with no overrides. Yuxi authorized
publication on 21 October after artwork deployment. The hosting commit was built on
then-current production/main `292a0b5` in a clean worktree and contains only the eight
WebPs and their cache header. Native design and inventory-first room changes are
included in the consolidated release recorded above.

The earlier unified native tree passed Flutter analysis and all **276 mobile tests** on
21 October, including the inventory-first capture/markup tests and 12 artwork-cache
tests. The source icon checks against iOS `7161f53` and Android `ce0d8e3` printed
nothing. Those source checks did not detect the changed tree-shaken font from the
lesson control; the consolidated release above records the correction and actual
byte-for-byte asset checks. Native configuration, dependencies and version are unchanged.

## Inventory-first room capture: included in the consolidated release

Rooms now lead with inventory. Opening an item shows its details and media; new
photos open the mark editor immediately and attach to that item automatically.
Room walkthroughs and existing media remain available through the secondary room
media action. Room review checks pending photos and edits before finishing capture.

The original photo is saved locally before editing. Completed marks autosave beside
it, and upload waits for Save photo; an interrupted editor resumes through Finish
marking. Queue schema 7 preserves the item ID and this hold across restarts. Picker
intake also preserves the original owner/room/item and the entire library selection.

The backend's optional capture `itemId` and `itemApplied` acknowledgement are included
in `292a0b5`, the parent of the live hosting deployment `ddb4012` recorded above. No
server migration, plugin, native configuration, version or bundled asset change is
needed for inventory-first capture itself. It is included in the consolidated patch
above alongside the separately migrated finding-photo and sharing features. The iOS
review freeze remains in force.

Earlier verification: clean Flutter analysis, 238 mobile tests, server typecheck/lint/build,
98 unit tests and 160 integration tests. All 14 end-to-end cases passed, with one
email-code timing failure passing on retry. Physical-device interaction is unverified.

## Current releases: 18 October 2026 Singapore time

Android production build `25` is published. Google approved it after submission;
the final Console Publish action was completed on 18 October, and the lifecycle API
confirms `RELEASE_LIFECYCLE_STATE_PUBLISHED` for production and internal testing.
Earlier that day, build `23` also needed its final Publish action despite the edits API
saying `completed`; always verify the lifecycle. Stable patches `5` (Android) and
`6` (iOS) remain live for installed build `23`. Both minimum-build floors are unchanged.

iOS `24` is submitted and still `WAITING_FOR_REVIEW`. Backend `86d7bbc` was deployed
in `sin1` before these releases, with the check-in reference migration and earlier
renewal, usage-event and upload-intent migrations applied. Verification at that source:
typecheck, lint, production build, 90 unit tests, 128 integration tests, 13 end-to-end
tests, clean Flutter analysis and 182 mobile tests.

## Rich check-out finding chooser: 20 October 2026

Source `4e5fe87` is live on the server (Vercel `dpl_Bi4JoUcCw3TLUYtUc4fE71ye1sjt`,
Ready in `sin1`). No migration is required. Android `1.0.0+25` patch **3** (ID `734030`)
and iOS `1.0.0+24` patch **4** (ID `734035`) are **stable**, published under Yuxi's
“let's give it a go” for this finding-flow change. Both were built from detached
checkouts of that exact source with Shorebird Flutter `3.47.2`, with Android CLI
`--build-number=25`. Both passed native and asset checks without overrides; no new
icons, plugins, pubspec/version changes or store uploads. Apple's existing build24
submission still reads `WAITING_FOR_REVIEW` and was not changed.

Add finding now opens a full-page searchable item chooser. Room filters and rich cards
show assigned photos, serial/meter details, quantity, notes and frozen agreed check-in
versus current check-out condition. The check-in side covers missing items. Item and
room identities are exact IDs/keys, including renamed rooms and repeated item names.
Selecting a line opens the form with its context retained and optional inline details;
change and verdict choices are visible chips. Search, filters and entered text survive
changing the selected item. The save action stays visible above the keyboard. Failed
save/remove requests keep the form open, duplicate taps are blocked, and completion
closes the editor's own route. Photo navigation is disabled while saving.

The inspection API keeps the old `id`/`label` fields and adds the richer context. It
independently authorizes the check-in, uses frozen room references and explicit line
photo IDs, and batch-signs at most two linked, room-local, reviewed photos per source
and item. Legacy snapshots never guess which room photos show an item.

Checks: typecheck, lint, production build, **98 unit**, **156 integration**, **14 e2e**,
clean Flutter analysis and **214 mobile tests** (10 new behavior tests). This includes
320×568 at 1.5× text with the keyboard open, tablet layout, matched photo sources/marks,
missing items, retained drafts and failed-save retries. A real local private photo was
also batch-signed and read successfully. Rendered phone/tablet fixture previews are in
`build/release-artifacts/finding-picker-4e5fe87/`; their demo-photo placeholders are
intentional. Physical-device delivery and interaction remain unverified.

iOS shared 82.3% of code with the release and emitted the existing possible slower
execution warning; no compatibility check was bypassed. Artifacts and stable receipts:
`build/release-artifacts/ios/build24/finding-patch4/` and
`build/release-artifacts/android/build25/finding-patch3/`.
iOS VM-code SHA-256:
`58c887ae58df74bfcb5949368d392ba11b11a64b10dfd21a7aca9d371ebe459f`.

## Deposit statement, report check and review editor: 19 to 20 October 2026

Source `3e85462` is pushed and live on the server. Vercel deployment
`dpl_78c9gPeQWCz89PZnyENNHZXSvd1m` is Ready in `sin1` on the custom domain. Migrations
`20261019090000_issued_report_files` and `20261019100000_assessment_responses` were
applied to production first. Server side: the deposit statement (both parties agree or
dispute the published assessment's deductions), the public `/verify` report check, the
web review editor as expandable rows, folded check-out lines with their check-in photos,
and the inspection page's next-step card.

**Staging** Android `1.0.0+25` patch **2** and iOS `1.0.0+24` patch **3**, built from
separate detached worktrees of `3e85462` with Shorebird Flutter `3.47.2`, Android with
CLI `--build-number=25`. Both passed native and asset checks without overrides, and the
icon check against `ce0d8e3` and `7161f53` printed nothing. iOS shared 86.0% of Dart
code with the release (warning only, as patch 2 did at 87.7%). The app change is the
deposit statement on the report screen: a party agrees or disputes, and the agent takes
either party's answer in person. **Promoted to stable on 20 October 2026** with Yuxi's
go, without a phone check: Android patch 2 is ID `729781`, iOS patch 3 is ID `729792`,
and `shorebird patches list` reads both back as `stable`. Physical-device delivery is
unverified. iOS `24` is still in review, so App Store users on `23`
cannot receive this; they answer on the web. Logs are in
`build/release-artifacts/android/build25/statement-patch2/` and
`build/release-artifacts/ios/build24/statement-patch3/`.

Verification at the source: typecheck, lint, production build, 98 unit, 150
integration, 14 end-to-end tests, clean Flutter analysis and 204 Flutter tests.

## Tenant handover, move-in notices and native usage: 18 October 2026

Source `18bb3f1` is pushed and live on the server. Vercel deployment
`dpl_7DBrHUYpF2aKHUtc2VJ6SWmVBZnq` is Ready in `sin1`; the custom production domain
serves the new authenticated handover routes. Migration
`20261018120000_move_in_defects` was applied before the deployment.

Stable Android `1.0.0+25` patch **1** (ID `728132`) and iOS `1.0.0+24` patch **2**
(ID `728133`) were built from separate detached checkouts of this exact source using
Shorebird Flutter `3.47.2`. Android preserves CLI `--build-number=25`; the pubspec stays
`1.0.0+24`. Both passed native and asset compatibility checks without overrides, and
neither uses a Material icon absent from its original release. Fresh metadata confirms
both patches on stable. No store binary, version or minimum-build floor changed.

The tenant's first check-in signature now provides a safe handover QR and queues a
deadline email. The per-tenancy window defaults to 30 inclusive Singapore calendar days,
configurable before that signature. A tenant can flag a repair as present at move-in,
finish its durable photo uploads, and publish a dated notice beside the signed report.
Only the landlord's own account can agree or dispute it. Pending/disputed notices do
not enter the agreed check-in. Condition-only notices preserve one physical item's
identity and all accepted descriptions; stale claims cannot overwrite replacements.
Check-out and finding comparisons use their frozen agreed condition.

Native analytics records only approved screen categories, with bounded per-account
queues, verified account ownership and release/patch metadata. It records visible
routes and selected tabs, excluding rebuilds and dismissed field dialogs.

Verification: typecheck, lint, production build, **98 unit**, **145 integration**,
**14 end-to-end** tests, clean Flutter analysis and **201 Flutter tests**. Real local
Storage, emailed OTPs and the landlord's web account are exercised by the end-to-end
flow. Android's three signed ABIs also contain the new feature markers, versionCode25
and none of the four removed broad media permissions.

Physical-device delivery and performance remain unverified. The iOS linker shared
87.7% of Dart code with the original release and warned that patched execution may be
slower; it passed compatibility checks. Evidence, logs and patch debug artifacts are
in `build/release-artifacts/ios/build24/handover-patch2/` and
`build/release-artifacts/android/build25/handover-patch1/`. iOS VM-code SHA-256:
`1bca4a42dc4072604876d6bcd64ca4d5b5beb538847e22bfdf626b2c66e0c4da`.
Apple's existing build24 submission still reads `WAITING_FOR_REVIEW`.

## iOS build 24: native iPad support

On 18 October 2026 Singapore time, iOS `1.0.0+24` was built from `7161f53` in a pinned
worktree with the production configuration and Shorebird's Flutter `3.47.2`.
Shorebird release `905978` is active for iOS. App Store Connect build
`4609e2e1-a6d9-490c-980e-537401caf84a` is `VALID`, declares
`usesNonExemptEncryption: false`, and is available in the existing `Kivilo Internal`
TestFlight group.

Public version `1.0.0` now selects build `24`. The earlier build-23 review submission
was canceled, and submission `628f3b8a-64c9-43fe-bc57-3305e6d25aa6` was sent at
`2026-10-18T00:24:54.107Z`; live read-back is `WAITING_FOR_REVIEW`.
The required genuine 13-inch iPad screenshot is
`store/assets/ios/ipad13-build24.png` (2064×2752), captured from exact source
`7161f53` against production using the synthetic Apple reviewer account. SHA-256:
`2258a570b6f5910b92732a1f4c6ef8e5d9c2192e477f3f1842f3cb31cd77df69`.
Apple screenshot `36000019-6980-8c3e-8004-39b3ae6169d6` in the
`APP_IPAD_PRO_3GEN_129` set has delivery state `COMPLETE`.

This build supports iPhone and iPad natively (`UIDeviceFamily=1,2`). Tablet windows
use sidebar navigation, property and room grids, and room inventory beside a bounded,
lazy evidence grid. Capture controls sit beside a lazy media list. Forms and reports
have readable widths; signature pads grow while retaining their drawing coordinates.
Narrow Split View retains the phone layout. Resizing preserves loaded data, entered
details, the selected tab, capture mode and signatures.

Build `24` adds native PDF viewing and sharing (`open_filex` and `share_plus`). The
signed report card offers View PDF, Share PDF and Share link; Share PDF downloads the
actual document and gives the share sheet a local attachment. Signed storage URLs
are never shared. The card no longer offers Revoke. These plugins and the iPad target
require a new store binary; do not patch this source onto build `23`.

Also included: Take another photo is the main capture action; Review room stays disabled
until that room's queued uploads and changes finish. Renewal cards appear immediately
three months before tenancy end, with Start renewal, Not renewing, a one-week snooze,
and Dismiss. The server supplies furniture rows and Pro's 10 properties per seat.

The original binary's analysis and 178 tests passed, including 18 tablet regressions.
The simulator build compiles. The IPA passes strict code-sign verification: Apple
Distribution for team `4N9TA3WSYM`, `aps-environment=production`,
`get-task-allow=false`, and all four iPad orientations. Physical iPad use and the full
signed-report sharing flow on a physical device remain unverified.

A separate native-plugin harness also passed one XCUITest on an iPad Pro 13-inch
simulator: `OpenFilex` returned success and QuickLook displayed a synthetic local PDF;
`share_plus` opened an anchored PDF popover with its 691-byte attachment and a separate
link popover. Both were dismissed without sending. This tests real native plugin
mechanics, not the signed-report backend flow. A second native XCUITest verified the
actual capture screen with a synthetic pending upload: Review room stayed disabled
and the upload-wait explanation remained visible. Screenshots, provenance and the
limits of both probes are archived at
`build/release-artifacts/ios/build24/simulator-qa/summary.json`.

The IPA is `build/release-artifacts/ios/build24/kivilo.ipa`, SHA-256
`ae9a28ca5646273b003c6939e9539ed9f330e1d83d07814d2d80a2ae69f59ca9`; matching dSYMs
and upload evidence are archived beside it.

### iOS 24 stable patch 1: check-in reference

Patch `1` (ID `727778`) for iOS `1.0.0+24` was built from `86d7bbc` and promoted to
stable on 18 October. Check-out rooms now show their frozen At check-in reference,
including item baseline keys and acknowledged update labels. All 182 Flutter tests
and analysis pass. This is Dart only; native/configuration compatibility checks passed
without overrides, and the icon check printed nothing. The patch artifact's VM-code
SHA-256 is `600b85857e3050387f0c197d7d02b2892161d611655fbabd011c72c80a66b7a3`.
The binary without the patch remains compatible with the additive server response.

## Android build 25: native sharing and tablets

Android `1.0.0+25` was built from `ce0d8e3` in a clean pinned worktree with the
production configuration and Shorebird Flutter `3.47.2`, using `--build-number=25`.
The source pubspec remains at `1.0.0+24`; preserve the actual CLI build number when
patching. Shorebird release `906190` is active for Android.

This contains the iPad-era responsive layouts, native sharing, capture/renewal changes
and check-in reference from `86d7bbc`. Build `24` was uploaded but its Play edit failed
validation: `open_filex` had merged unused broad storage/media permissions. That edit
(`01665508438676412502`) was discarded. Commit `ce0d8e3` removes
`READ_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` and
`READ_MEDIA_AUDIO` from the merged manifest; Kivilo uses its own cached PDF and the
system photo picker. Version `25` avoids reusing the uploaded build/release number.

The signed build-25 merged manifest confirms none of those four permissions, package
`one.kivilo.kivilo`, target SDK 36 and the expected upload certificate. All three ABIs
are present. Flutter analysis and all 182 tests pass. AAB:
`build/release-artifacts/android/build25/kivilo-v25.aab`, SHA-256
`45fbc047bf3bef6754c4cd993a18284ded49c774f8f7973b330f94a0b66e9fe5`.

Play edit `06562556097228654965` validated and committed at
`2026-10-18T00:24:39.605Z`. Google accepted the matching artifact hash. The lifecycle
API initially confirmed internal `25` published and production `25` in review.
After Google approved it, the final Console Publish action was completed on 18 October.
Fresh lifecycle read-back confirms production `25` is `PUBLISHED` and supersedes `23`;
internal `25` remains published. Publication evidence is archived beside the AAB.

## Build 23

Build `23` makes Shorebird updates user-controlled. At launch Kivilo checks for a patch,
covers the app when one is available, and downloads it only after the inspector taps
Update. Once Shorebird confirms the patch is staged, Kivilo posts a local notification
and terminates the process; tapping the notification starts the staged code. A patch
already downloaded shows the same blocking restart step. A required store release still
takes precedence over a Shorebird patch, and an offline patch check fails open.

This needs a store release rather than a patch because it disables Shorebird's bundled
automatic updater and adds the native `flutter_local_notifications` plugin. Build `22`
continues using automatic background updates. Do not raise either server-held minimum
build floor until build `23` is live in that platform's public store. Flutter analysis
and all 131 mobile tests pass; Android and iOS simulator debug builds both compile as
version `1.0.0 (23)`. Physical-device notification and Shorebird patch delivery still
need release-candidate testing before upload.

Shorebird release `1.0.0+23` was made from `aff8443` and is on Play internal testing
(`completed:23`) and TestFlight (build `b977a04e-5404-4eb1-99e8-445556531850`, `VALID`).
Patch `1` (Android) and patch `2` (iOS) on the staging track for `1.0.0+23`, built from
`7351d59` in a pinned worktree: the check-in form asks whether the property is fully
furnished, Account shows the workspace's plan, and the refresh helpers no longer return a
Future from `setState`. The server was deployed first from `0229f2c`. The icon check
against `aff8443` caught `workspace_premium_outlined`, absent from 23's font, and the
Plan card now uses `verified_outlined`. Never patch `1.0.0+22` from this code: its update
screen needs `flutter_local_notifications`, which build `22` does not carry.

Patch `3` (Android) and patch `4` (iOS) on the staging track for `1.0.0+23`, built from
`09e9e48` in a pinned worktree: the agent can email each party their signing link from the
signature tiles, and the report screen shows dated updates to a signed report with an
Acknowledge action for the landlord and tenant, reached from notifications and from a
resolved repair's "Add to the report as an update". The server was deployed first
(`ca0037a`, migrations `20261016100000_email_signing` and `20261016110000_report_addenda`).
The icon check against `aff8443` printed nothing, and nothing outside `mobile/lib` changed.

Patch `5` (Android) and patch `6` (iOS) on the stable track for `1.0.0+23`, built from
`6204ed4` in a pinned worktree, superseding `3` and `4`: agents write, discard and publish
updates to a signed report in the app (photos through the upload queue), a party present
can acknowledge an update in person on the agent's phone, an update's push opens its
report, and picked photos are checked to be JPEG by their bytes. The server was deployed
first, with migration `20261017100000_acknowledgement_method`. The icon check against
`aff8443` printed nothing, and nothing outside `mobile/lib` changed.

Both patches were promoted to stable on 17 October 2026 with the owner's approval.

## Current store candidate: 2026-10-13 Singapore time

Build `22` is the first build that can be patched over the air and the first that can be
retired. It was made with `shorebird release` on both platforms (Shorebird release
`1.0.0+22`, Flutter 3.47.2), so Dart-only fixes can now reach it without a store review;
see "Over-the-air patches". Below a server-held minimum build it covers every screen with
"Update Kivilo" and a store link; see "Retiring an old build". The urgent services screen
lists placeholder Kivilo partners instead of reading `/api/v1/service-providers`. It adds
the native `package_info_plus` plugin.

Build `22` source is `b16da52` on `main`. Flutter analysis is clean and all 91 mobile
tests pass; backend typecheck, lint and all 44 unit tests pass. The AAB was built with
`--dart-define-from-file=env.json` against the production configuration and signed with
the established upload key (`CN=Kivilo Upload`, certificate SHA-256
`6d2be9b2745ce98abdace4162a20722a57305b3cd95df4e73958ea1692e836e7`); `jarsigner -verify`
passes. There is no APK: a `flutter build apk` would carry no updater, so the test phone
gets this build through `shorebird preview` or the internal track. The IPA passed strict
`codesign` verification: bundle `one.kivilo.kivilo`, version `1.0.0` build `22`, Apple
Distribution for team `4N9TA3WSYM`, `aps-environment=production`,
`get-task-allow=false`, exported with `ios/ExportOptions.plist`. This build was not
installed on a physical device before release.

The backend route `/api/v1/app-config` is deployed from `18afb88` (Ready in `sin1`) and
answers with both floors at `0`, so no build is retired yet.

Play internal testing serves `completed:22` and the production track still reads
`completed:13`. The signed iOS build `22` uploaded under delivery
`d4ea7d4a-a6f2-4114-acba-2f0778637eca`, which is also its App Store Connect build ID. It
is `VALID`, declares `usesNonExemptEncryption: false`, and is attached only to the
existing `Kivilo Internal` TestFlight group. Apple's public build `12` submission
remains `WAITING_FOR_REVIEW` and Play production remains build `13`; neither has been
replaced with build `22`.

- Android 22 AAB `build/release-artifacts/android/build22/kivilo-v22.aab`, SHA-256
  `3ff514f906822ae3a6636025382196ad1413483dc789c674dd597f3a5ea35e2a`.
- iOS 22 IPA `build/release-artifacts/ios/build22/kivilo.ipa`, SHA-256
  `7f872a582ade3ef0065b2b312a767a34390c797f555529427a700135fed43319`.

Shorebird patches on release `1.0.0+22`, both on the stable track while `22` is only on
the internal tracks, built from `59af396` with `--allow-asset-diffs` for the tree-shaken
icon font: patch `1` (Android) and patch `2` (iOS). The property card actions read
`Resume` and `Maintenance` without icons; the chosen option of every segmented toggle is
filled pink with white text; the photo mark toolbar puts the shapes on one row and
labelled Undo and Redo on the next. Flutter analysis is clean and all 91 tests pass.

Patch `3` (Android) and patch `4` (iOS) on `1.0.0+22`, built from `12155d0`: user-facing
"evidence" now reads "media"; a room lists its inventory before its media, and the
media strip runs newest first with a toggle, each capture keeping its number; the
property timeline from `b3d9ede` ships here, with `history`, `logout_outlined` and
`task_alt` standing in for three icons build `22` does not carry. Flutter analysis is
clean and all 94 tests pass.

Patch `5` (Android) and patch `6` (iOS) on `1.0.0+22`, built from `0644bbf`: plain
language throughout. `plainError` in `lib/services/api_failure.dart` is the only way an
error becomes text on screen, so no raw exception reaches an agent; sync reads as upload,
a capture as a photo or video, edits as changes. Flutter analysis is clean and all 97
tests pass.

Patch `7` (Android) shows `Version 1.0.0 (22) · Patch N` under Sign out on the account
screen, from `be29cbb`. Patch `8` (Android) and patch `9` (iOS), built from `4b4ba4d`, add
that line on iOS and roll the upload card's percentage and bytes with NumberFlow; the
upload and walkthrough bars glide to each value. Both still on reduce motion. An iOS
attempt for `be29cbb` hung in the Xcode build and was stopped unpublished. `main` was
fast-forwarded by another session to `6902969` while patch `9` built; its compiled Dart
is timestamped before that merge and carries none of the report branding strings, and
does carry `4b4ba4d`'s, so `9` matches `4b4ba4d`. Flutter analysis is clean and all 99
tests pass.

Patch `10` (Android) and patch `11` (iOS) on `1.0.0+22`, built from `7822486` in a
pinned worktree: report branding and the report PDF. Account gets a Report branding card
and drawer (your name, agency name, licence, CEA registration, phone, logo from the photo
library); a signed inspection gets Download PDF beside its share link, opened in the
phone's own viewer. The server half was deployed first (`6902969`). The icon check
caught `picture_as_pdf_outlined` and `storefront_outlined`, which build `22` does not
carry; `description_outlined` and `store_rounded` stand in. Both compiled binaries were
checked for the new screens' strings. The Android build needs the `KIVILO_UPLOAD_*`
variables even for a patch: without them Gradle stops in under a second and nothing is
published. Flutter analysis is clean and all 101 tests pass.

Patch `18` (Android) and patch `19` (iOS) on the stable track for `1.0.0+22`, built
from `5622ad3` in a pinned worktree: reviewed and in-progress room cards now show the
latest room photo (or video poster), and every inventory item shows its attached photo
and video previews even after review freezes the report. The API support was deployed
first as Vercel deployment `dpl_6qMQuSXdJv4RqyqLZeCw9M7VHvMu`; the production endpoint
responds from `sin1`. The release icon check found no glyph absent from build `22`.
Flutter analysis is clean and all 128 mobile tests pass; backend typecheck, lint, build,
56 unit tests and 78 integration tests pass. The relevant native API end-to-end flow
also passes. Shorebird reported 60.1% Dart code sharing while linking the iOS patch; it
still verified applicability, signed build `1.0.0 (22)`, and published the patch.

Patch `20` (Android) and patch `21` (iOS) on the stable track for `1.0.0+22`, built
from `3d89542` in a pinned worktree: room cards replace the single leading thumbnail
with a bottom strip of up to four recent photos or video posters. The API keeps the
single `previewUrl` for patches `18` and `19` and adds `previewUrls` for this version.
The API was deployed first as Vercel deployment `dpl_DphSCYJh8Ye6ojobNWaBk8Edowt1`.
Flutter analysis, the focused reviewed/unreviewed room-card tests, backend typecheck and
lint pass. The release icon check found no glyph absent from build `22`. Shorebird again
reported 60.1% Dart code sharing while linking iOS, then verified applicability, signed
build `1.0.0 (22)`, and published the patch.

Patch `22` (Android) and patch `23` (iOS) on the stable track for `1.0.0+22`, built
from `f158464` in a pinned worktree: saved rings, arrows and freehand marks now render
over the untouched photograph in the room-card strip, room media, attached inventory
media, inventory editor and full-screen room viewer. The shared contained-image renderer
keeps the mark and photograph in one box so their geometry cannot drift. The API adds
annotation-aware `previewMedia` while retaining the older preview fields. It was deployed
first as Vercel deployment `dpl_Gf7ENLsHyriw5zqiLWPWp1NFsBxM`. Flutter analysis and all
128 mobile tests pass; backend typecheck and lint pass. A read-only production audit
confirmed the completed Ardmore Park demo already holds one marked capture. Shorebird
reported 59.8% Dart code sharing while linking iOS, then verified applicability, signed
build `1.0.0 (22)`, and published the patch.

Patch `24` (Android) and patch `25` (iOS) on the stable track for `1.0.0+22`, built
from `4506fa8` in a pinned worktree: every new check-in field now says whether it is
required or optional, tapping outside a field dismisses the keyboard, and the Create
check-in action moves above the keyboard so a number pad cannot block completion.
Flutter analysis is clean and all 128 mobile tests pass. The release icon check found
no glyph absent from build `22`. Shorebird reported 59.8% Dart code sharing while
linking iOS, then verified applicability, signed build `1.0.0 (22)`, and published the
patch.

Build `21` plays video evidence inside the app with `video_player` instead of opening
the signed storage link in the phone's browser, and a video still in the upload queue
plays from the file on the phone. Every video tile shows a poster frame with a play
badge. The server makes the poster (cron `/api/internal/posters`, ffmpeg) about a
minute after upload, and the tile falls back to the camcorder icon until it exists; all
14 existing production videos already have one. Maintenance photos and videos also open
inside the app. Room screens renew signed URLs older than 45 minutes, so images no
longer break after an hour.

Build `21` source is `b442f98` on `main`, which contains the mobile changes from
`b95d1ca`; only the build number changed for this release. The backend for it is
deployed from `b442f98`, with migration `20261013090000_capture_poster` applied to
production. Flutter analysis is clean and all 82 mobile tests pass. The AAB and APK were
built with `--dart-define-from-file=env.json` against the production configuration and
signed with the established upload key (`CN=Kivilo Upload`, certificate SHA-256
`6d2be9b2745ce98abdace4162a20722a57305b3cd95df4e73958ea1692e836e7`, identical to build
`20`); `jarsigner -verify` passes on the AAB, `apksigner verify` passes on the APK (v2
scheme), and the APK declares `one.kivilo.kivilo` version code `21`, target SDK 36. The
IPA passed strict `codesign` verification: bundle `one.kivilo.kivilo`, version `1.0.0`
build `21`, Apple Distribution for team `4N9TA3WSYM`, `aps-environment=production`,
`get-task-allow=false`. This build was not installed on a physical device before
release.

Play internal testing serves `completed:21`, with release notes describing in-app video
playback, poster frames and the renewed image links; the same edit confirmed the
production track unchanged. The signed iOS build `21` uploaded under delivery
`6290ebd0-98c4-492e-bba2-9c6777015847`, which is also its App Store Connect build ID.
It is `VALID`, declares `usesNonExemptEncryption: false`, and is attached only to the
existing `Kivilo Internal` TestFlight group.

Play production remains build `13` and Apple's public build `12` submission remains
`WAITING_FOR_REVIEW`.

- Android 21 AAB `build/release-artifacts/android/build21/kivilo-v21.aab`, SHA-256
  `4b8974161f1a0117defe780edd20051a3c007fec521b2769e9d9dcf346bea98c`.
- Android 21 APK `build/release-artifacts/android/build21/kivilo-v21.apk`, SHA-256
  `1c3b74d842cb9a7071d28ed8c11d084ad1723689173253cf84672234468ca84f`.
- iOS 21 IPA `build/ios/ipa/build21/kivilo.ipa`, SHA-256
  `8e9bb57993a215cfccb3cba4a97c82dc492361c44e80a88ba44e58d7e6f17711`.

Build `20` removes AI drafting from the app. After capturing a room the inspector taps
`Done capturing`, then writes that room's inventory by hand; a room cannot be marked
reviewed until it has at least one item. Check-out findings are added, edited and
removed by hand, and the `Draft comparison` action is gone. The Gemini consent drawer no
longer appears. The production backend at `kivilo.nottoosweetlabs.com` already serves
this flow and keeps compatibility fields so builds `19` and earlier still load, but
those builds still show the consent drawer and a `Draft comparison` button that no
longer works.

Build `20` source is `da10c7f` on `main`, which contains the mobile changes from
`7eebff8`; only the build number changed for this release. Flutter analysis is clean
and all 68 mobile tests pass. The AAB and APK were built with
`--dart-define-from-file=env.json` against the production configuration and signed
with the established upload key (`CN=Kivilo Upload`, NotTooSweetLabs Pte. Ltd.,
certificate SHA-256 `6d2be9b2745ce98abdace4162a20722a57305b3cd95df4e73958ea1692e836e7`,
identical to build `19`); `jarsigner -verify` and `apksigner verify` pass, and the APK
declares `one.kivilo.kivilo` version code `20`, target SDK 36. The IPA passed strict
`codesign` verification: bundle `one.kivilo.kivilo`, version `1.0.0` build `20`, Apple
Distribution for team `4N9TA3WSYM`, `aps-environment=production`,
`get-task-allow=false`. This build was not installed on a physical device before
release.

Play internal testing serves `completed:20`, with release notes describing the manual
inventory and findings flow; the same edit confirmed the production track unchanged.
The signed iOS build `20` uploaded under delivery
`f7bb16b1-05bc-483a-b7e0-37347105195f`, which is also its App Store Connect build
ID. It is `VALID`, declares
`usesNonExemptEncryption: false`, and is attached only to the existing `Kivilo
Internal` TestFlight group.

Play production remains build `13` and Apple's public build `12` submission remains
`WAITING_FOR_REVIEW`. Both still contain the old AI consent and drafting flow; the
backend keeps them working through its compatibility fields.

- Android 20 AAB `build/release-artifacts/android/build20/kivilo-v20.aab`, SHA-256
  `8add617f1c58999033de29bca5a4407c3553bd5a18358568ab55086fd32f37a8`.
- Android 20 APK `build/release-artifacts/android/build20/kivilo-v20.apk`, SHA-256
  `5c3d2426f7087594d014dc086d60cdbc80937899f7fb1be06a789b7eb10af6cc`.
- iOS 20 IPA `build/ios/ipa/build20-final/kivilo.ipa`, SHA-256
  `7a0a42440b8d66e35859178365012c48f0315061a4132a09673e4a6f393be4c8`.

Build `19` balances the property-card actions. Resume and Maintenance now occupy equal
widths and use the same 50px control height; Resume is the pink primary action and
Maintenance is the outlined secondary action. Evidence actions align to the drawer
grid, and the photo-note drawer has a back action that returns to the evidence menu.
The mark editor adds full undo and redo history across drawing, redraws, note edits and
deletions. Inventory items can attach several room photos or videos from their edit
drawer; cards identify their attached and marked evidence, while capture notes and
vector marks remain on the original evidence. The API validates that every attachment
belongs to the item's room and freezes those links with the rest of a signed report.
Room evidence now keeps the same signed media URL while processing polls, preventing
the flashing thumbnails seen in build 18. Tapping any evidence opens a full action
drawer for preview, note editing, photo markup, or deletion, with a back path from note
editing. Uploads show their current stage, percentage, and transferred bytes, and native
camera video handoff waits for the provider file before copying it into durable app
storage. Gemini quota failures use a concise recovery message instead of displaying the
provider's raw response; captured evidence remains available for review and retry.

Build `19` source `d84fa59` is on `main`. Migration
`20261012123000_item_evidence` is applied to production, and deployment
`dpl_CaJVhbHCWxU4rLvggqvocyn7XmP5` is `READY` in `sin1` and aliased to
`kivilo.nottoosweetlabs.com`. The signed APK was installed on the physical Nothing
phone against production; the synthetic room loaded 73 captures and tapping a photo
opened Preview, Edit note, Mark photo, and Delete evidence actions. Play internal
testing serves completed build `19`; Play production remains build `13`. The signed
iOS build `19` uploaded successfully under delivery
`058f2dec-3803-439f-8d69-f81a7662363c`; it is `VALID` and attached to the `Kivilo
Internal` TestFlight group.
Flutter analysis and all 68 mobile tests pass, along with backend typecheck, lint,
production build, all 60 unit tests, all 38 integration tests, and all three Playwright
workflows. The Android AAB SHA-256 is
`0c0ee11ef4b119bcde0e3fe60de396b194a5d22ae21f8705577d1bc7fb5d5aa5`; the APK
SHA-256 is `75473dd420baf1f8c08189132d5b45d75155bf29c158d3082d6bcb7446446029`.

Build `18` (source `f44df49`) fixes property navigation. Inspection list responses now
carry their actual tenancy ID, and the app uses that relationship to show the active
handover on each property card. Tapping a property with an active inspection, or its
explicit `Resume check-in` / `Resume check-out` action, opens that inspection.
Maintenance is a separate, labelled action. The maintenance page now identifies itself
as Property care, links its emergency panel to the urgent-service directory, uses proper
empty-state cards, and replaces the ambiguous house-plus icon with a labelled Add asset
action. Older cached inspection responses remain readable during an offline app upgrade.

The signed build was installed on the physical Nothing phone against production. Its
property cards displayed the correct active check-in from the server, and tapping
`Resume check-in` opened that exact inspection. Play internal testing serves
`completed:18`; Play production remains build `13`. Production deployment
`dpl_7tTQDvc46NuSKLTrRaNk1E4b3zeb` is `READY` and aliased to
`kivilo.nottoosweetlabs.com`. Flutter analysis and all 67 mobile tests pass, along with
backend typecheck, lint, production build, all 60 unit tests, all 37 integration tests,
and all three full Playwright workflows. The Android AAB SHA-256 is
`1fd7213e75706f7136f6fd554f869b0a34823b3a5983f8250f21edfebb416c25`; the APK
SHA-256 is `64b93242480f4ace537058e999125d6f3e2a457ba6e2cdc886ca7c09993ef864`.
App Store Connect build `7fcfc648-0f18-4ca7-8b12-1a081264d77d` is `VALID`, declares
`usesNonExemptEncryption: false`, and is attached only to the existing `Kivilo
Internal` TestFlight group. Its IPA SHA-256 is
`6b9abcc2cf1a6dbaca2104693019bf2e07b640ecaec3d65e77c6bf764bf4aadb`. Apple's
public build `12` submission remains `WAITING_FOR_REVIEW`.

Build `17` (source `dfd666e`) replaces the remaining stock Material segmented buttons
with one Kivilo control: a quiet canvas rail, 16px corners, a white selected surface,
pink emphasis, subtle depth, and 48px touch targets. The photo/video mode, markup tool,
maintenance priority, and service filters now share the same treatment. Existing
photo-mark chips use the same borders, selection colour, corner radius, and type weight.
Flutter analysis and all 67 mobile tests pass. The signed build was installed on the
physical Nothing phone, where the full-width photo/video selector and both selected
states were visually and functionally verified. Play internal testing serves
`completed:17`; Play production remains build `13`. The Android AAB SHA-256 is
`ec4ebbd313a2eb20871149ef211b915d29114651526f357e016fa44e1c9b1bb4` and the APK
SHA-256 is `e3fada5dc90e016d502de7d4db7f8fe0a42ac40db76ab9be0b044c2007f97359`.
App Store Connect build `7fc70242-ce09-4f96-baa9-5a1f1f3999b1` is `VALID`, declares
`usesNonExemptEncryption: false`, and is attached only to the existing `Kivilo
Internal` TestFlight group. Its IPA SHA-256 is
`50c86c302bb423dcc9d00e96c3a153a33f6854153d71739c29aaaf88ea768ee3`. Apple's
public build `12` submission remains `WAITING_FOR_REVIEW`.

Build `16` (source `d2d971a`) adds a proper Android adaptive icon, so the pink
background fills the launcher mask instead of Android shrinking the legacy square
inside it. It also adds the Android 13 monochrome layer. Evidence and room three-dot
menus now open full-width bottom drawers with labelled actions and larger touch targets.
Photo markup adds a Freehand tool beside Circle and Arrow. Freehand paths remain
normalized vector annotation data over the untouched evidence photo, carry their own
notes, and can be selected, redrawn, or deleted like every other mark.
Play internal testing serves `completed:16`; Play production remains build `13`.
App Store Connect build `9f90d179-3a71-4825-a9b5-d1abd3910473` is `VALID`, declares
`usesNonExemptEncryption: false`, and is attached only to the existing `Kivilo
Internal` TestFlight group. Apple's public build `12` submission remains
`WAITING_FOR_REVIEW`. The production backend deployment
`dpl_DDDNtjpRkrCq8CZzQmkh3fMpfm4X` is `READY` in `sin1`; the public privacy page
returns 200 and unauthenticated `/api/v1/me` returns 401.

The signed build was installed on the physical Nothing phone. Its pink adaptive
icon fills the launcher circle, evidence actions open in a bottom drawer, and the
markup editor exposes Circle, Arrow, and Freehand. Flutter analysis passed with all
67 mobile tests. Backend typecheck, lint, production build, all 60 unit tests, all
37 local-Supabase integration tests, and all three full Playwright workflows passed.
The Android AAB SHA-256 is
`df09fbe295c074c7d0f4ae6456a81a4632ba556f78fdf9cec7723e6865d6c1d9`, the APK
SHA-256 is `0b354d19aaf8c75c92424cc4e4795756ca8785ebca46e607029ef0876970b572`, and the
iOS IPA SHA-256 is
`3a8198b3ac3cc18a2c3c59082b93ec4d7dc330eefa3406672128918f99d9c57e`.

Build `15` (source `fe63cbe`) is on Play internal testing (`completed:15`) and in
Apple's `Kivilo Internal` TestFlight group. App Store Connect build
`83986204-f38e-482d-97fa-6798d362185c` is `VALID` and declares
`usesNonExemptEncryption: false`. It removes every embedded camera preview from room
capture and maintenance evidence. Photo and video capture now always opens the phone's
native camera, with the system photo/video library available beside it. The Flutter
camera and screen-lock plugins and their now-unused lifecycle code have been removed.
Picker results are copied into Kivilo's app-support store and durable queue before
upload, and Android recovers a result if the operating system recreates the activity.
On the physical Nothing phone, the signed APK opened
`com.google.android.photopicker` for library import and `com.nothing.camera` for photo
capture. The signed Android and iOS artifacts built successfully, Flutter analysis was
clean, and all 66 remaining mobile tests passed. Play production remains build `13`,
and Apple's public build `12` submission remains `WAITING_FOR_REVIEW`.

Build `14` (source `34eb6f1`) is on Play internal testing (`completed:14`)
and in Apple's `Kivilo Internal` TestFlight group for the capture and form UX
review. The iOS build is `VALID`, declares `usesNonExemptEncryption: false`, and
has App Store Connect build ID `d580d2b0-edde-45e5-bb7a-f403b1cdd206`. It makes the system camera and photo/video library the
primary evidence actions and recovers an
Android picker result if the operating system recreates the activity. Picker results
are copied into Kivilo's app-support store and durable queue before upload. Freehand
circles snap to clean geometry; every circle or arrow is numbered, can carry its own
note, and can be tapped to edit, redraw, or delete. Annotation notes render beside the
numbered marks in shared reports. Form selectors and all former alert dialogs now use
full-width bottom drawers. Flutter analysis and all 73 tests pass; backend lint,
typecheck, all 59 unit tests, and the production build pass. The signed AAB and APK
are archived under ignored `mobile/build/release-artifacts/android/build14/`.
The Play production track remains build `13` and remains in review. Apple's public
submission remains build `12`, `WAITING_FOR_REVIEW`. Build `14` was added only to
the two internal testing tracks.

Android build `13` (source `110a9dd`) passed its physical reconnect-burst regression.
It uses foreground WorkManager uploads instead of the plugin's UIDT path, configures
foreground mode before starting the downloader, and declares the `dataSync`
foreground service. Flutter analysis and all 70 tests pass. The merged release
manifest has both foreground-service permissions and no
`RUN_USER_INITIATED_JOBS`; APK and AAB signing match the established upload key.
Google's new foreground-service declaration is saved in Publishing overview. A genuine synthetic
capture/upload demonstration has been privacy-reviewed and deployed at
`https://kivilo.nottoosweetlabs.com/review/android-evidence-upload.mp4`. The public
URL returns HTTP 200 with the exact reviewed SHA-256 and supports HTTP 206 byte
ranges. Production deployment `dpl_5C1XnP5tCqo91iyaRgp2dP9eLeqD` built successfully;
privacy, support and deletion pages return 200, and unauthenticated `/api/v1/me`
returns 401.
On the Nothing phone, 30 new offline photos and a three-minute video survived
force-stop/relaunch while offline, then handed over without tapping Retry. The
isolated room increased from 40 to 71 captures (65 photos, six videos), with 71
unique client IDs and 71 matching private Storage objects. Fresh native logs
showed `UploadTaskWorker` and the `dataSync` `SystemForegroundService`, no UIDT
job start, and no recurrence of the missing-notification ANR. A separate focused
video was saved on the phone, then Kivilo was backgrounded while its upload was
still in progress; the real `Uploading Kivilo evidence` foreground notification
showed progress. Final production read-back found 72 captures (65 photos, seven
videos), 72 distinct client IDs and 72 matching private Storage objects, with no
missing objects or byte-size mismatches. Scoped native logs had no UIDT start,
missing-notification error or Kivilo ANR during these build-13 tests. The
privacy-reviewed 11-second demo shows the actual save/sync flow and a crop of the
real notification card; unrelated personal notifications and audio were excluded.
Evidence is in ignored `build/physical-qa/build13-foreground-qa.json`. The
background probe confirms a short active transfer, not a continuous transfer
lasting more than nine minutes.

Build `12` (source `333b099`) remains on internal TestFlight. Play internal
testing now serves signed build `13` (`completed:13`). The production draft now
contains build 13 and its en-US release notes. All ten changes passed Play's
automated pre-submission checks and Publishing overview now says, `Your changes
are now in review.` There is no public rollout yet.
Apple's build `da103e08-bfc0-43f3-9e10-4f39579e5ef5` is VALID, selected on the
submitted version, and installed in-place on the physical iPhone. Apple review
submission `cfbbaf16-8d90-430b-b465-bb8c8e1cc3d9` contains this version and was
submitted at `2026-10-12T02:23:05.354Z`; both submission and version read back as
`WAITING_FOR_REVIEW`. Google Play shows the build `13` production submission as
in review.
Physical-device low-storage and recovery after an already expired session remain
unverified on both platforms; automated fault tests cover only part of those
conditions. A read-only Android Auth check observed ordinary automatic refresh,
which is not the same as expired-session recovery. The user explicitly accepted
these two physical-test gaps separately for Apple build 12 and Android build 13
before their submissions.
**Android build 12 is withheld from public release:** its 31-capture reconnect
burst triggered an Android 36 ANR, `required notification not provided`, when
the native UIDT upload service missed its ten-second notification deadline.
Notification permission and the channel were enabled. All captures still handed
over exactly once, but that does not make the ANR acceptable. Android build 13
replaces it with the verified WorkManager path; the iOS artifact is unchanged.
Build 12's evidence metadata
requests have a 20-second whole-call deadline and cancellation, so a stalled
request releases its worker lease and leaves bytes available for retry. The
foreground app rechecks the durable queue each minute without overlapping its
own drain; backgrounding and disposal stop that timer. Native media transfers
and long-running AI calls are unchanged. A real stalled-HTTP test verifies the
same capture and bytes remain after timeout; simulated recovery uploads and
registers that identity once. The retry timer's overlap/lifecycle regression
also passes. Flutter analysis and all 70 tests pass.

If the operating system kills a worker mid-request, its existing claim can
remain until the ten-minute lease expires. The foreground retry timer then
recovers eligible work without clearing claims or deleting capture files.
Ordinary request timeouts release their claim immediately; this longer delay
applies to an abruptly terminated owner.

Physical Android build `12` automatic foreground recovery passed. With Wi-Fi
and mobile data off, a synthetic photo remained on the phone with a retry
message. After navigating to Home and restoring the radios, without tapping
Retry or resuming the app, the capture reached production within 44 seconds.
The room changed from eight to nine captures: five photos, four videos, nine
distinct client IDs, nine private Storage objects and nine exact byte-size
matches. Play internal read-back is `completed:12`; production remains empty.

The subsequent Android long-capture test retained 30 new offline photos and a
ten-minute video through backgrounding and a force-stop/relaunch while both
radios were off. Restoring connectivity, without tapping Retry, increased the
isolated room from nine to 40 captures (35 photos, five videos): 40 unique client
IDs and 40 private objects with exact byte sizes. The new video's decoded
duration is 634.976333 seconds, with H.264 video and AAC audio, and its object is
56,581,298 bytes. The release APK does not allow direct private-file inspection;
this durability evidence combines offline UI with post-reconnect server and
Storage verification. The notification ANR above occurred during this handover.
Evidence is in `build/physical-qa/build12-long-capture.json`.

Read-only Auth metadata for the synthetic Android test account also showed a
Dart client session refreshing about 59 minutes after sign-in, followed by
successful build-12 activity. This supports automatic mobile session refresh;
it does not prove recovery after an access token has already expired. No token
contents were read or recorded for that check.

Physical iPhone build `12` reopened the cached synthetic inspection, room, and
live camera after force-quit/relaunch under verified 100% packet loss. A fresh
30-photo run then passed: 30 shutter actions produced 30 new unique local rows
and 30 matching durable files, totalling 2,348,635 bytes. Two older pending
photos were tracked separately; all 32 local files matched their recorded sizes.
The QA controller now waits for scrolling to settle before tapping controls.
Earlier runs that tapped immediately after scrolling produced 29 saved photos from 30
actions; those saved files were preserved. The corrected controller passed the
30-of-30 check without changing the shipped app. The subsequent video saved a
605-second duration and 30,768,588-byte file. After another force-quit/relaunch
under verified 100% packet loss, all 33 pending rows (including the two older
photos) and their exact file sizes were unchanged. The induced condition has
been cleared and read back inactive. Production read-back at 19:56:27 UTC
confirmed all 88 photos and the video from the accumulated QA runs: 89 unique
client IDs, 89 private Storage objects and no byte-size mismatches. Independently
decoding the downloaded video confirmed 605.723333 seconds, 30,768,588 bytes,
720×1280 HEVC video and AAC audio. The interrupted worker's ten-minute claim
expired and foreground retry completed handover without a manual Retry or claim
change; the local pending journal is empty. Airplane Mode was restored Off and
Wi-Fi remained available. Evidence is in `build/physical-qa/ios12-long-capture.json`.
A separate bounded `VeryBadNetwork` device probe saved one new photo with a
75,999-byte matching local file while the condition was active. After verified
restoration, the photo handed over automatically: production reached 90 unique
capture IDs and 90 matching private objects, and the local pending journal was
empty. This does not establish a continuous ten-minute transfer under throttled
bandwidth or independent iPhone automatic-lock behavior while XCTest is attached.

- Android 13 AAB `build/release-artifacts/android/build13/kivilo-v13.aab`, SHA-256
  `be05ea5b931e98f8b8cc2438ef5a8bd99835ed1a07a90ed2cc9177c9c7efd782`.
- Android 13 APK `build/release-artifacts/android/build13/kivilo-v13.apk`, SHA-256
  `c252554a17f376e9f1caf9b9557ddb364e95e0203e88326481a42c6b1d279361`.
- Withheld Android 12 AAB `build/release-artifacts/android/build12/kivilo-v12.aab`, SHA-256
  `d414a9d0bca269a7906d067cf6ea5186d6ed600599422d9612bb4c2e289024d4`.
- Withheld Android 12 APK `build/release-artifacts/android/build12/kivilo-v12.apk`, SHA-256
  `9380087dc84e14243eebbbd2264213d98fb969c94b12b02ac7670d7607ab8289`.
- iOS IPA `build/ios/ipa/build12-final/kivilo.ipa`, SHA-256
  `b95d6cb90aa9863868f47a57760be86ed10c6eb7081a9c4f666d45e1d2b4d8bf`.

The preceding build's distribution and physical evidence are recorded below.

Android build `11` was previously distributed on Play internal testing
(`completed:11`); iOS build `11` was VALID, in the internal TestFlight group,
and selected on the then-current version draft. Apple's build ID is
`98c90f23-3944-4cac-9d91-1d9e81ba8150`. At that point Play production had no
release and Apple was PREPARE_FOR_SUBMISSION. Neither store had a public submission. Source
commit is `b86e411`.

Build `11` bounds each API GET to eight seconds and cancels stalled requests,
allowing the existing account-scoped cache fallback to run. Mutations, uploads
and long-running AI requests are unchanged. This fixes the physical iPhone
build `10` failure where the cached inspection list opened under 100% packet
loss but its detail stayed loading. A real local HTTP server that accepts
requests without returning headers verifies cached detail recovery, actionable
uncached-read failure, and rejection after an account switch; late responses
cannot replace the cache. Flutter analysis and all 68 tests pass.

The physical Android build `11` cold-restart smoke passed with Wi-Fi and mobile
data off: cached Home, inspection, room and live camera opened. No media was
added; the eight existing captures and exact private Storage objects remained
unchanged. Networks, permissions and the user's screen-awake preferences were
preserved. This fast disconnected-network path does not reproduce active-radio
100% packet loss. The physical iPhone build `11` network-stall rerun passed: after force-quit
and relaunch under verified DVT 100% packet loss, it reached the exact cached
synthetic inspection, tenant, room and live camera in 40.8 seconds. The
condition was restored and verified inactive. A 30-tap automated sequence produced 29 pending photo records; do not count
unacknowledged taps as saved captures. Entering Video opened the first-use iOS
microphone permission dialog before the test controller expected it, so no video
started. After a second force-quit/relaunch under packet loss, all 29 distinct
photo records and their 29 durable files survived (2,300,172 bytes total).
No intake journals remained. Connectivity was restored and verified inactive.
Production read-back at 2026-10-11 19:13:52 UTC confirmed all 29 unique capture
identities and 29 private Storage objects, with no missing files or byte-size
mismatches. A fresh 30-photo sequence and long video are being checked on the
final build. This is not yet a passing 30-photo/ten-minute run.

The physical build `9` camera-denial probe found repeated permission requests
and an activity exit, so it was withheld from public release. Build `10` added
a camera startup gate that prevents overlapping initializations, waits for
abandoned attempts, and requires an explicit retry after permission denial.
Unadopted controllers are disposed. Physical Android build `10` denial/recovery
passed: CAMERA denial remained actionable through background/resume and explicit
retry; restoring permission reopened the camera. Microphone denial allowed
switching back to Photos with a live preview. Permission grants and flags were
restored. A short recording held the screen awake only while recording. An
offline photo survived force-stop/relaunch and uploaded once after reconnect;
that room has eight distinct capture identities, eight private objects and
eight exact byte-size matches (four photos, four videos). Ignored evidence is in
`build/physical-qa/build10-camera-offline.json` and
`build/physical-qa/build11-offline-smoke.json`.

A current production check returned HTTP 200 for `/privacy`, `/support`, and
`/delete-account`, and HTTP 401 for `/api/v1/me` without a session.
The artifacts retain the verified production configuration and signing:

- Android AAB `build/release-artifacts/android/build11/kivilo-v11.aab`, SHA-256
  `3191c7c37caf00149aa36aa16665067c5717415808ee0cc321216cd1653adab4`.
- Android APK `build/release-artifacts/android/build11/kivilo-v11.apk`, SHA-256
  `0a90b584007d8a3f88364667d35901efe829a2833baea1607070936c991b1afc`.
- iOS IPA `build/ios/ipa/build11-final/kivilo.ipa`, SHA-256
  `b98e15e6fa89343934683172dc4a5c6b741da7663d1a9a7a5378974654c14ceb`.

Build `6` fixes the physical-test failure where a newly opened inspection disappeared
from the cached list after an offline restart. Cache writes are also bound to the
account that started the request. The regressions and Flutter analysis passed.
Build `7` fixes a second physical-test finding: vertical strokes
in the signature pad were swallowed by the surrounding page's scrolling gesture.
The pad now owns its pointer gestures; the page still scrolls outside it, and a tap
alone cannot be submitted as a signature. Flutter analysis and all 55 tests passed.
Physical Android testing confirmed both vertical signatures and the offline inspection
list. Build `8` addresses a remaining offline-camera gap: opening a room online must
make it available to capture after an offline restart. On a physical Android phone, the
previously opened room reached Camera while offline; its photo survived a second offline
force-quit/relaunch. After reconnect, production showed exactly one Capture row and one
confirmed private Storage object for that synthetic room.
For account isolation on the same phone, another synthetic photo was saved offline
under account A. After A signed out, an isolated account B saw no A properties or
inspections even after an offline force-quit/relaunch; production still had only the
original room photo. After A signed back in, the queued photo uploaded once: that room
had two Capture rows and two matching private Storage objects. B's temporary account
was removed. This verifies one physical account switch; expired-session handling,
low-storage behavior, and simultaneous upload workers remain unverified on devices.
The Flutter uploader tests cover offline and authorization errors, but do not replace
those physical checks.

Build `9` includes the queue coordination and recording display fixes. Running
two independent SQLite connections concurrently reproduced `database is locked`
while claiming work. Queue instances now share Drift's executor within a Flutter
engine, and independent connections wait briefly for the current transaction.
Three file-backed concurrency tests verify exclusive claims, heartbeat renewal,
stale-worker rejection, and an edit made during an in-flight handover. An actual
SQLite page-limit failure also preserves capture bytes and the recovery journal;
removing that test limit imports the capture once. An expired-credential simulation
verifies a fresh upload URL with the same capture identity. Recording now holds the
screen awake until the video is stopped/saved, backgrounded, or its camera closes.
The native toggle is serialized so a late enable cannot outlive its camera; tests
cover start failure, disposal during enable, and retry after a failed release.
Flutter analysis and all 64 tests passed. These automated fault checks do not
establish physical-device low-storage or expired-session behavior.

On the physical Android running build `9`, `KEEP_SCREEN_ON` was present during
recording and absent after stop/save, background, resumed idle, and exit to Home.
Two short synthetic recordings synced. With Wi-Fi and mobile data disabled, the
cached inspection/room/camera reopened after force-stop; a new photo survived a
second offline force-stop/relaunch. After reconnection it registered once. The
room has six distinct capture identities (three photos and three videos), six
private Storage objects, and six exact byte-size matches. The earlier build `4`
long-capture run verified 30 consecutive offline photos and a 698.996-second
video through restart and upload; the short build `9` probes do not repeat that
entire long run. Ignored evidence is in
`build/physical-qa/build9-awake-offline.json`. The physical iPhone long offline
capture/restart check is still pending; an interrupted test-controller connection
has not established a capture failure or a passing result.

The Android build `5` synthetic check-in completed real capture, offline caption
editing, force-quit/relaunch, upload, Gemini extraction, human inventory editing,
room review, and both test signatures. The caption survived offline restart and
registered on the same single capture. Its unauthenticated shared report rendered
both signatures and the separate portrait-photo ring; screen and print alignment
matched normalized coordinates within 0.000003. The synthetic check-out completed both
signatures, generated a Gemini draft, and published assessment version 1 only after human
review. A second revision remains a private, unpublished draft; the signed inventory
and published version 1 stayed unchanged. Its share link was revoked, leaving no active
link for that checkout. These fictional QA signatures do not represent real parties.

Production push reached Android build `5` in the foreground and its Open action
opened Notifications. The physical TestFlight iPhone also received a native background
system banner; tapping it opened the app's Notifications list. App Store Connect's Home
screenshot is complete. Generic push payloads intentionally contain
no private record IDs or routes: the app opens the authenticated Notifications list,
and opening a row marks that notification read.

On 2026-10-10 the configured Gemini account completed a real mixed video/photo
extraction with synthetic media through `scripts/verify-gemini-extraction.ts` (one
item returned). This verifies the provider request and schema, not the physical-phone
capture or production storage path.
On 2026-10-11 a synthetic Gemini 3.1 Pro Preview direct check-out probe returned
schema-valid findings for fair wear, a missing item and a changed serial, and omitted
an unchanged item. The prompt forbids unsupported evidence and liability claims;
the server rejects drafts that omit or misclassify objective changes before saving
them. This does not establish legal assessment quality. The company reported that
its new Gemini key's project is Tier 1 postpay and confirmed the matching key was
saved in Vercel Production before the deployment. On exact backend commit `1f200b6`,
the deployed `/findings/run` route returned HTTP 200 and a WEAR/FAIR_WEAR draft for
isolated synthetic inventory. The deployed `/rooms/[roomId]/finish` route returned
HTTP 200 for synthetic video and photo captures; the room reached REVIEW with one
AI-authored item carrying confidence. Both probes removed their temporary Auth users,
database rows, and Storage media. They verify the actual production provider and
backend paths, not a physical phone or the full signed-report workflow.
The configured private Supabase bucket also accepted and confirmed the exact unnamed
multipart signed PUT used by the native uploader; the synthetic probe object was
removed immediately (`scripts/verify-signed-upload.ts`, run with Node 26). Android
debug APK and iOS simulator builds pass. Physical-device testing remains a separate
gate.
On 2026-10-10, all three additive migrations for native release, account-deletion
cleanup, and general Storage tombstones were applied to the configured production
Supabase database with `prisma migrate deploy`. The pre-migration check found zero
duplicate capture storage paths. The matching backend and PWA were deployed to the
existing Vercel production project the same day, then rebuilt without local environment
files or Flutter artifacts. The custom-domain `/support` and `/delete-account` pages
returned HTTP 200, and unauthenticated `/api/v1/me` returned HTTP 401. Configured
Android debug and iOS simulator builds also passed; these are not distribution-signed
artifacts or physical-device verification.

## Accounts and signing

Hopshift's existing company records identify **NotTooSweetLabs Pte. Ltd.** in
**Singapore**. Its Apple release project uses team `4N9TA3WSYM`. The company
confirmed that `hello@nottoosweetlabs.com` is monitored for Kivilo support and
deletion requests.
The company confirmed D-U-N-S **659161629** on 2026-10-10. The existing
NotTooSweetLabs organization Play account (developer ID `8982183772541615481`)
has Kivilo registered with package `one.kivilo.kivilo` (app ID
`4975629300074157006`). Do not use the separate AGI Labs Play account.

1. Use the existing legal company's Apple Developer and Google Play organization
   accounts. Both listings must use the same legal identity and D-U-N-S record.
2. App Store Connect app `6821514302` is registered as Kivilo with bundle ID
   `one.kivilo.kivilo`. The App Store version is `1.0.0`. Verify a signed simulator
   app has an application identifier and Keychain access group before testing sign-in:
   an unsigned simulator build fails during Supabase initialization with Keychain
   error `-34018`, before Flutter draws its first screen.
3. The Play app is created with the same application ID. Its upload keystore is
   backed up outside this repository at `~/.android/kivilo-upload.jks`; its password
   and alias are in this Mac's login Keychain under service
   `one.kivilo.kivilo.upload-signing`. Supply its path and credentials in
   `KIVILO_UPLOAD_KEYSTORE`, `KIVILO_UPLOAD_STORE_PASSWORD`, `KIVILO_UPLOAD_KEY_ALIAS`,
   and `KIVILO_UPLOAD_KEY_PASSWORD` when building. The Gradle release task refuses to
   run without these values. The key alias is `kivilo-upload`, not the Keychain
   account name, and the store and key share one password:

   ```bash
   pw=$(security find-generic-password -s one.kivilo.kivilo.upload-signing -a kivilo-android-upload -w)
   export KIVILO_UPLOAD_KEYSTORE=~/.android/kivilo-upload.jks KIVILO_UPLOAD_KEY_ALIAS=kivilo-upload \
     KIVILO_UPLOAD_STORE_PASSWORD="$pw" KIVILO_UPLOAD_KEY_PASSWORD="$pw"
   ```
4. Fill a local ignored `env.json` with the production `SUPABASE_URL`, publishable
   `SUPABASE_ANON_KEY`, and HTTPS `API_BASE`. These are client-side configuration, never
   service-role credentials. Confirm both origins point to the same production project.

## Over-the-air patches (Shorebird)

Shorebird replaces the Dart code of an installed build without a store review. The app
is `Kivilo` in Yuxi's personal Shorebird organization, beside Hopshift, on the free plan;
its `app_id` is in `shorebird.yaml`, which is bundled as an asset and is not a secret.

Only a build made with `shorebird release` can ever be patched. Builds `21` and earlier
were made with `flutter build` and cannot be; build `22` is the first that can. Every
store build from now on is made this way:

```bash
shorebird release android --flutter-version=3.47.2 --dart-define-from-file=env.json
shorebird release ios --flutter-version=3.47.2 --export-options-plist=ios/ExportOptions.plist \
  --dart-define-from-file=env.json
```

Keep `--flutter-version` pinned to the Flutter the tests ran on. It defaults to `latest`,
so a `shorebird upgrade` would otherwise build the store binary on an untested Flutter.
The Android signing variables above are still required.

`ios/ExportOptions.plist` is the export build `21` used, and it matters for patching: it
sets `manageAppVersionAndBuildNumber` to false. Left to its default, Xcode may rewrite
the build number while exporting, and the IPA in App Store Connect then no longer matches
the release Shorebird recorded, so no patch ever reaches it.

Shorebird searches `build/ios/ipa/` recursively and refuses to release when it finds
more than one IPA, so archive each finished IPA under
`build/release-artifacts/ios/buildNN/`, beside the Android artifacts, never under
`build/ios/ipa/`. The archived IPAs for builds `1` to `21` were moved there on
2026-10-13; the `build/ios/ipa/buildNN/` paths in the entries above now live at
`build/release-artifacts/ios/buildNN/`.

To install the release on the test phone use `shorebird preview`: an APK from
`flutter build apk` has no updater in it and never receives a patch.

A patch targets one release, so a fix that has to reach both build `22` and build `23`
is two patches:

```bash
shorebird patch android --release-version=1.0.0+22 --track=staging --dart-define-from-file=env.json
shorebird patch ios --release-version=1.0.0+22 --track=staging --export-options-plist=ios/ExportOptions.plist \
  --dart-define-from-file=env.json
shorebird preview --release-version=1.0.0+22 --track=staging
```

Check it on a phone, then promote the patch to stable in the Shorebird console.

- A patch replaces the whole Dart program, compile-time defines included. A patch built
  without `--dart-define-from-file=env.json` ships an app with no Supabase URL.
- A patch carries Dart code only. A new or upgraded plugin, `Info.plist`,
  `AndroidManifest.xml`, entitlements, Gradle or Podfile changes all need a store
  build. `shorebird patch` stops when it detects native changes; treat that as the
  signal to ship a store build, never as something to override with
  `--allow-native-diffs`.
- Asset changes are never shipped in a patch; the phone keeps the release's assets.
  The usual one is the icon font, which Flutter tree-shakes to the icons the code uses,
  so removing an icon shows up as a changed `MaterialIcons-Regular.otf`. That is safe
  to pass with `--allow-asset-diffs`, because the release's font still holds every icon
  the patch draws. Using an icon the release never used is not: its glyph is missing
  from the font on the phone and draws as a blank box, so it needs a store build, or
  an icon the release already has. Before every patch, from the repo root, with the
  release's source commit (`b16da52` for `1.0.0+22`); it must print nothing:

  ```bash
  comm -13 <(git grep -h -o -E 'Icons\.[a-zA-Z0-9_]+' b16da52 -- mobile/lib | sort -u) \
    <(grep -rhoE 'Icons\.[a-zA-Z0-9_]+' mobile/lib | sort -u)
  ```
- A patch compiles whatever the working tree holds when Dart is compiled. Never build
  one in a checkout that anyone else can change: another session merged into `main`
  while patch `9` built. Build from a worktree pinned to the commit, with `env.json`
  copied in, since it is ignored:

  ```bash
  git worktree add /tmp/kivilo-patch <commit> && cp mobile/env.json /tmp/kivilo-patch/mobile/
  cd /tmp/kivilo-patch/mobile && shorebird patch ...      # then: git worktree remove /tmp/kivilo-patch
  ```
- The phone checks for a patch at launch, downloads it in the background, and runs it
  from the next cold start. Nothing in the app can apply it sooner: Hopshift built an
  in-app restart button and removed it because a warm restart never applied the patch
  (`sarnies-labs-mono/apps/mobile/lib/core/app_update/patch_update.dart`).

## Retiring an old build

From build `22` the app asks `GET /api/v1/app-config` at launch for the oldest build its
platform may run, and below it covers every screen with "Update Kivilo" and a button to
its store page. This is for what a patch cannot do: reach a build made before Shorebird,
or require a native change. The floors are the Vercel variables `KIVILO_MIN_BUILD_IOS`
and `KIVILO_MIN_BUILD_ANDROID`; unset is 0 and retires nothing. To raise one:

```bash
vercel env rm KIVILO_MIN_BUILD_IOS production
vercel env add KIVILO_MIN_BUILD_IOS production   # enter the new floor, e.g. 23
vercel ls --prod                                  # the current production deployment
vercel redeploy <that deployment's url> --target production
```

A variable only reaches a deployment built after it was set, hence the redeploy.

- Raise a floor only once that build is live in that store. Apple review lags Play,
  which is why there are two. Raised early, the wall sends people to a store page that
  has nothing newer on it. The button opens the public store page, not TestFlight.
- The check fails open: offline, a server error, or a response the build does not
  understand all leave the app usable. An inspector is offline by default.
- The app stays mounted under the wall, so the capture queue keeps draining, and store
  updates keep the queue on the phone. The check runs once per cold start.
- Builds `21` and earlier have no wall and never will. The floors only move people who
  are on build `22` or later.

### Offering the newest build

The same response carries `latestBuild` per platform, from `KIVILO_LATEST_BUILD_IOS` and
`KIVILO_LATEST_BUILD_ANDROID` (unset is 0 and offers nothing). Any build below it gets
the optional "Update Kivilo" screen with **Open App Store** or **Open Google Play** and
**Not now**, at launch and on return from the background, never over an open inspection.
This reaches every build carrying the 11 December 2026 patch, including Android `31`,
which has no Play availability check. When the server offers nothing, the app still asks
the store itself (Play's update check, or Apple's Singapore and Malaysia listings).

After every store release, once it is live to everyone on that store (Apple's phased
release finished, Play's rollout at 100%), set that platform's variable to the new build
and redeploy, exactly as for a floor above. Set early, the prompt opens a store page with
nothing newer on it.

## Firebase Cloud Messaging

Firebase is used for mobile push notifications; Supabase remains the account and data
backend. Register **two** apps in one Firebase project: Android package
`one.kivilo.kivilo` and iOS bundle ID `one.kivilo.kivilo`. They have different Firebase
App IDs even though the package and bundle strings match. Put both App IDs in the
ignored `env.json` as `FIREBASE_ANDROID_APP_ID` and `FIREBASE_IOS_APP_ID`, with the
corresponding `FIREBASE_ANDROID_API_KEY` and `FIREBASE_IOS_API_KEY`, plus the project's
`FIREBASE_MESSAGING_SENDER_ID` and `FIREBASE_PROJECT_ID`. The app selects its own
platform's App ID and API key at runtime. These client configuration values are not an
Admin SDK credential. Do not reuse Hopshift's Firebase app configuration.

Registered project: `kivilo-b4e14` (sender ID `328187705191`). Android App ID:
`1:328187705191:android:3ede4d52349cf9065ba1c2`. iOS App ID:
`1:328187705191:ios:b6a777cebec68dfb5ba1c2`. Both apps use
`one.kivilo.kivilo`; the Apple app has team ID `4N9TA3WSYM`. FCM HTTP v1 is
enabled. On 2026-10-11 Firebase showed the production APNs key ID
`JK75WN48PB` with team `4N9TA3WSYM`. The Firebase Admin service-account JSON
was installed as a sensitive Vercel production environment variable, a production
redeploy completed, and the temporary local Admin key download was removed.
The credential obtained a Google access token. Production pushes reached a physical
Android phone running signed builds `2`, `4`, and `5`. On 2026-10-12 Singapore time,
the user confirmed a native background notification on the physical TestFlight iPhone;
tapping it opened Kivilo's Notifications screen. The development APNs slot is
intentionally unconfigured.

On 18 October, a read-only production audit found four exhausted `RENEWAL_DUE`
deliveries reporting `Invalid APNs credential.` All four belong to two older iOS
reviewer installations both created 11 October, with no recorded successes. However,
**two iOS renewal deliveries succeeded on a different installation in the same batch**
(`2026-10-17T07:45:08.575Z`). There are five successful iOS outbox deliveries in total.
This rules out a universal APNs failure during that batch; installation/environment
mismatch is plausible but not proven. No success is recorded after the failures'
final retry at `2026-10-17T09:30Z`, so this is not a current-device delivery test.

The registry stores no build or APNs environment, so it cannot establish whether the
affected installations used sandbox or production APNs. A raw-pg audit originally
parsed UTC database timestamps in the Mac's local timezone, shifting reported UTC
dates by eight hours. That audit is corrected; the earlier pre-TestFlight chronology
inference is withdrawn. Prisma's application timestamp handling was already correct,
and the counts and same-batch finding are unchanged. Firebase's signed-in Console was
last checked on 18 October: production key `JK75WN48PB`, team `4N9TA3WSYM`, development
slot empty. Apple's API confirms `PUSH_NOTIFICATIONS` is enabled for the bundle ID.
The released IPA has `aps-environment=production`.

The owner explicitly approved the existing Firebase CLI login after the initial
automatic approval refusal. Token refresh and identity checks succeeded, but the
cached account (`t***@pm.me`) has no Kivilo project access: Firebase Management and
Cloud Resource Manager return 403; its complete visible-project list excludes Kivilo.
No credentials, retry rows or installations changed, and no pushes were sent.
FCM dry run cannot validate APNs tokens ([Admin SDK reference](https://firebase.google.com/docs/reference/admin/java/reference/com/google/firebase/messaging/FirebaseMessaging)).
Current physical TestFlight delivery and Apple key validation remain unverified.
Sanitized local evidence is in `build/release-artifacts/ios/apns-diagnosis-20261018/`.

The checked-in iOS and Android client files match project `kivilo-b4e14` and the
Kivilo bundle/package ID. The iOS plist is part of the Runner target, and the Android
Google Services plugin processes its JSON at build time. Keep `env.json` matched to
those files; see the [FlutterFire setup](https://firebase.google.com/docs/flutter/setup).
Enable Push Notifications and Background Modes for the iOS App ID and Runner target.
Verify the distribution-signed app has `aps-environment=production`; a development
entitlement is not a release test.
See the [FCM Flutter setup](https://firebase.google.com/docs/cloud-messaging/flutter/get-started)
and [Apple entitlement reference](https://developer.apple.com/documentation/BundleResources/Entitlements/aps-environment).

The server sends pushes with Firebase Admin from `FIREBASE_SERVICE_ACCOUNT_JSON` in
the production secret manager. Never put that JSON or the APNs `.p8` key in the Flutter
build or this repository. Send a test message to an Android
device and a distribution-signed iPhone, then check foreground, background, and tap
behavior. The existing scheduled notification outbox runs every 15 minutes, so allow
for that delay when testing an app-generated notification.

On 2026-10-11, an Apple Distribution archive and App Store IPA for version `1.0.0`
(build `1`) were produced and verified for team `4N9TA3WSYM`, bundle ID
`one.kivilo.kivilo`, `aps-environment=production`, and `get-task-allow=false`.
The IPA at `build/ios/ipa/Kivilo-1.0.0+1.ipa` has SHA-256
`ddfbc93b73be0c55eb2bb68f0f31e866356e8344aa4a396dbc005a479119ca25`.
App Store Connect accepted the upload (build ID
`347e4598-001b-4204-bf27-cd90c2e7f672`); the build later reached `VALID`.
The archive used a dedicated temporary signing keychain to avoid repeated
login-keychain authorization prompts; that temporary keychain was removed after export.

The preceding candidate for this version, build `2`, includes the approved privacy link,
Gemini consent wording, and status-bar contrast fix. Its Apple Distribution archive
and exported IPA at `build/ios/ipa/Kivilo-1.0.0+2.ipa` passed strict `codesign`
verification with bundle ID `one.kivilo.kivilo`, team `4N9TA3WSYM`,
`aps-environment=production`, and `get-task-allow=false`. The IPA SHA-256 is
`56a1c024010d49eb2f3bfa16d0f56e6741171833b1b9b5436066f99abec2b43f`.
App Store Connect accepted the upload and reports build ID
`41894afe-cbe5-46fb-a5ac-11ed2bd6a1f5` as `VALID`; it is attached to the
App Store version `1.0.0`. The draft contains the approved subtitle, description,
keywords, promotional text, support URL, privacy policy URL, Productivity category,
and private synthetic reviewer contact and credentials. App Privacy declarations,
signed-in screenshots, physical-device testing, and public review submission remain
outstanding. The user-confirmed Apple age-rating questionnaire was saved with all
mature-content frequencies `NONE` and the applicable feature answers `false`.
The user also confirmed build `2` uses no non-exempt encryption; App Store Connect
records `usesNonExemptEncryption=false`. The build now reports `IN_BETA_TESTING`
in the internal-only `Kivilo Internal` TestFlight group, which contains only the
existing NotTooSweetLabs App Store Connect account holder. Their invitation is
`INVITED`; TestFlight installation and physical iPhone testing are not yet verified.
The draft listing's base territory is Singapore and its price is SGD 0.00. App
availability explicitly enables Singapore alone (1 of 175 territories), excludes
new territories, and has no pre-order. The version records copyright
`2026 NotTooSweetLabs Pte. Ltd.` and `usesIdfa=false`; code and CocoaPods contain no
IDFA or advertising SDK. The app remains `PREPARE_FOR_SUBMISSION`. Builds `3` and
`4` target iPhone only; build `2` still supports iPad and is for internal testing,
not the public submission.

On 2026-10-11, the production-configured, upload-signed Android App Bundle version
`1.0.0` (build `2`) was accepted by Play and committed to the **internal testing
track as a draft**. It is not tester-visible. The AAB is
`build/app/outputs/bundle/release/app-release.aab`, SHA-256
`f98d0a145a4f44fa656a3c2bf024670df9e14dd5ae4bb69e2a18c86d48d92bef`.
`jarsigner -verify` passed; its certificate identifies NotTooSweetLabs Pte. Ltd.
and its package is `one.kivilo.kivilo` with target SDK 36. Build `2` includes the
approved privacy link, Gemini consent wording, and Android status-bar contrast fix.
The default Play listing's text, icon, feature graphic, and five synthetic-device
screenshots were uploaded to a Publishing API edit, but that edit could not be
committed: the existing service account lacks **Manage store presence** permission
(HTTP 403). The corresponding Play Console listing and policy declarations still
need completion. The images remain locally under ignored `build/store-assets/android/`
and `build/store-screenshots/android/`.

The iPhone-only build `3` (`1.0.0+3`) includes the redesigned Flutter UI and branded
launch screen. Its production-signed IPA passed strict `codesign` verification with
bundle ID `one.kivilo.kivilo`, team `4N9TA3WSYM`,
`aps-environment=production`, `get-task-allow=false`, and iPhone-only device family.
The verified local IPA SHA-256 is
`ea3a3e3f8260fb499c843da70e250e60439f17d4aee6708955cc652888feaa60`.
App Store Connect accepted build ID `255ecac2-a8e3-46e4-9363-65fd51de4274` as
`VALID`; it is attached to version `1.0.0` and is `IN_BETA_TESTING` in the
`Kivilo Internal` TestFlight group. Its encryption declaration is `false` as
approved for this OS HTTPS/Keychain-only build. No public review submission has
been made. The booted iPhone 17 Pro Max simulator is too large for Apple's mandatory
medium Dynamic Island screenshot slot; an iPhone 17 Pro simulator is available,
but signed-in build `3` screenshots still need to be captured there.

On 2026-10-11, the redesigned Flutter experience was pushed to `main` at `c6fa1bf`
and the branded iOS launch screen at `2d2f173`. Home, sign-in, inspections, capture,
room review, signing, sharing, and assessment screens received a consistent Kivilo
theme. A release-signed Android build `3` (`1.0.0+3`) was uploaded and committed to
Kivilo's **internal** Play track; a post-commit API read reports `completed:3`.
Its AAB SHA-256 is
`a90189c11aeab5408cf1e28fa34cdf438c028d4d41b3aef5f135eee808c732f0`;
the upload signature and package match build `2`. Build `3` includes a branded
monochrome FCM notification icon. It is not public and tester access still needs
the Kivilo internal tester list selected. The redesign's sign-in and password
screens were inspected on a 411×914 dp Android emulator without clipping, including
with the keyboard open. The emulator's DNS stopped resolving hostnames, so signed-in
visual QA remains open; sign-in now reports a clear connection error. Flutter
analysis and all 43 tests passed after the redesign. Server typecheck, lint, build,
58 unit tests, 35 local integration tests, and 3 Playwright end-to-end tests passed
on the same tree. Playwright must be invoked with Node 22+ directly here because
the `pnpm` shim selects Node 20 for test workers.

On a physical Nothing A065 running signed build `2`, synthetic password login,
inspection navigation, FCM registration, and an actual production push notification
passed. The phone remained locked after that test, so 30-photo, ten-minute video,
offline, and restart checks have not yet run. A production-configured, upload-signed
build `3` APK was installed over build `2` on that phone without losing the synthetic
session; Home rendered the redesigned UI. The APK SHA-256 is
`6a4ffd014c58f7ffbfb436d9c9d931f69b6601dd9f18bca2e6c6eba9db03e4df`.
The phone owner began using it, so further device input stopped. Build `3` capture
and push have not been retested yet. The physical iPhone requires TestFlight
installation/sign-in for camera and production APNs verification.

Build `4` (`1.0.0+4`, source `7718314`) fixes capture paths found in the release
audit: Back saves an active video before leaving; a microphone denial leaves Photos
available; Finish cannot race a photo/video save or start drafting twice; failed
handover retries use a stable capture ID even after the camera file has moved; and
room deletion refuses while that account has unsent evidence or edits for the room.
Flutter analysis reported no issues and all 46 tests passed; focused tests cover
retry after a file rename and room/account queue isolation. Physical interruption
and long-capture testing is still required.

The production-signed iPhone-only build `4` IPA passed strict `codesign` for bundle
`one.kivilo.kivilo`, team `4N9TA3WSYM`, `aps-environment=production`, and
`get-task-allow=false`. Its local SHA-256 is
`0c651b3c1bc00d2701721464b450362aa83bf71ca945ebe71d631f9ee945b97b`.
App Store Connect accepted build ID `d3a9e0a1-1f1c-46c9-843f-0a634756e96b` as
`VALID`, attached it to version `1.0.0`, and placed it in `Kivilo Internal`
TestFlight with auto-notify. The Android build `4` AAB SHA-256 is
`4384e6b1d65aadb45606d2b6df1b7aa4c198d942b463cff1ad19bb9618693127`;
Play accepted version code `4` and a fresh API read confirmed it on the **internal**
track with status `completed`. A signed APK for device QA is available at
`build/app/outputs/flutter-apk/app-release.apk`, SHA-256
`85821205d20e27eb459b062dcaea8d1e630523465e7c7667c59167210501c7f8`.
It is installed on the physical Nothing A065 with the synthetic session preserved.
Neither store has received a public review submission.

On that physical phone, build `4` saved a controlled sequence of 30 covered-lens
photos with no default network, in addition to ten photos retained from an earlier
interrupted batch. The synthetic account, cached inspection/room, and local photos
survived force-stop and relaunch while offline; production still had zero captures.
After Wi-Fi reconnection all 40 photos registered with 40 distinct client IDs and
Storage paths. All 40 private Storage objects existed and their sizes matched the
database. The count remained 40 after another online force-stop/relaunch, and the
UI showed the local queue cleared with the photos synced. This confirms that tested
offline/restart sequence, not all interruption cases or the full signed workflow.
The offline video also survived force-stop/relaunch and uploaded once. `ffprobe`
confirmed 698.995556 seconds (11m39s), H.264 1280×720, an AAC 48 kHz stereo track,
and 58,935,072 bytes. No spoken narration was recorded. Back during a second recording
saved a 24-second video; Finish was disabled while recording. Photos worked with
microphone permission explicitly denied, adding one photo. The final observation
found 41 photos and two videos, 43 distinct client IDs and Storage paths, 43 objects,
and no missing files or byte-size mismatches. Microphone permission and the original
30-second screen timeout were restored. A fresh production FCM push reached the phone;
tap routing remains untested because it locked. These checks used fully offline/reconnect
conditions, not throttled throughput. Expired sessions, low storage, physical iPhone
capture and the full signed check-in/check-out remain separate gates.

The company confirmed rights to display its users' submitted media, and App Store
Connect's content rights declaration was saved and read back as
`USES_THIRD_PARTY_CONTENT`. Apple App Privacy was published in Paseo on 2026-10-11
and verified after a full reload: all 11 data types complete, 10 linked to identity,
Other Diagnostic Data unlinked, and no tracking. The purposes match the answer sheet
below. The sole internal tester, `ixuyixuy@gmail.com`, reported accepting the
TestFlight invitation on 2026-10-11. The subsequent API read still returned `INVITED`;
on 2026-10-12 Singapore time, App Store Connect reported `INSTALLED`. The connected
iPhone 13 mini is available over USB, but Developer Mode is off, so local device
automation is unavailable; TestFlight itself does not require Developer Mode.
Build `5`'s embedded Firebase plist matches its build configuration and bundle ID,
and the signed IPA has the production APNs entitlement. No iOS installation record
was created or refreshed across any account after the phone-ready report (checked
from 2026-10-11 16:00 UTC); production push delivery remains unverified. The physical
phone's signed-in Kivilo email and notification permission need confirmation before
sending a test. The iPhone 17 Pro simulator still shows an empty sign-in screen, so
signed-in store screenshots also remain outstanding.

After build `4`, offline capture testing exposed raw Dio exception text in the upload
queue. Uploads and pending edits now reuse the API's readable failure messages while
preserving saved bytes, retry records, session-expiry errors and report-freeze errors.
Flutter analysis reported no issues and all 49 tests passed, including three new
regressions. Production-signed build `5` artifacts were produced from source
`b24c496` and uploaded to both stores for internal testing. Android AAB
`build/release-artifacts/android/build5/kivilo-v5.aab`
has SHA-256 `91e58ac1e4c6c22e912d0cc6974f84a7b5a535354b2e1fedba074b2b3886286d`;
the APK alongside it has SHA-256
`294ef76410809320e78fe3a40575b1dce5719c8beeed15292902a89e138621c7`.
Both match the Kivilo upload certificate and package; version code is `5`, target
SDK 36. The iPhone-only IPA `build/ios/ipa/build5-final/kivilo.ipa` has SHA-256
`ae14430a95e2baecb678bd872a7ad226bc7c09bb6a990f69cb2d73529c72cc64`;
strict signing verification passed for team `4N9TA3WSYM`, production APNs, and
`get-task-allow=false`. Build `4` artifacts remain preserved. A fresh Play API read
confirmed internal track `completed` with version code `5`; production has no release.
App Store Connect build `81f5d150-0aef-46a4-9d93-f59987419258` is `VALID`,
`IN_BETA_TESTING`, and attached to version `1.0.0` in `PREPARE_FOR_SUBMISSION`.
Its approved non-exempt encryption answer is `false`, and it is available in the
existing `Kivilo Internal` group with auto-notify enabled. No public review submission
has been made.
The matching build `5` APK was installed over build `4` on the connected Nothing
A065 with `adb install -r`; package read-back confirmed version code `5`, version
`1.0.0`. This preserves app data, but does not establish a new signed-in smoke test
or notification tap test. The completed physical capture checks above used build `4`.

Google Play's draft declarations now record Ads **No**, Government apps **No**,
Advertising ID **No**, no listed financial or health features, an 18+ target
audience, Business category, the public privacy/deletion URLs, and a private
reviewer login with optional partner-device sharing off. The IARC **All Other App
Types** rating questionnaire was saved with an Everyone/3+ result. Its Data safety
form separately discloses rent and deposit as **Other financial info**. The complete
11-type Data safety declaration was accepted through Google's documented
`applications.dataSafety` API with HTTP 204 on 2026-10-11. A fresh Play Console
dashboard showed Data safety complete and **10 of 11** setup tasks complete; only
the store listing remained. The accepted declaration is preserved in
[`store/play-data-safety.csv`](store/play-data-safety.csv), with its official sources
and verification evidence in [`store/README.md`](store/README.md).
The public deletion page now lists deleted
and retained categories, a 30-day commitment, and links to `/privacy#retention`;
the updated custom-domain page returned HTTP 200 after production deployment.
Kivilo's `Kivilo internal testers` list is saved and selected, contains only
`ixuyixuy@gmail.com`, and the internal track is Active. Its
[tester opt-in link](https://play.google.com/apps/internaltest/4701690080657531220)
is available; Play may show a temporary package name before app review. The authorized
Kivilo-only **Manage store presence** permission was saved for the existing service
account and verified after reopening its app permissions. Hopshift permissions and
account-wide permissions were unchanged. Listing text and image uploads succeeded,
but the first API commit attempts returned HTTP 403. A later attempt with explicit
draft-only flags returned HTTP 400: Google says these changes are automatically sent
for review and `changesNotSentForReview` must not be set. That staged edit was
discarded (HTTP 204), so it did not commit a listing or submit review. The Console has
a **Save as draft** action, but its asset controls were not operable through the
available browser tool; the listing remains incomplete. Approved copy and assets
remain ready locally.

The signed Android release app passed emulator password sign-in, photo and video
capture, offline photo persistence across force-stop/relaunch, and upload after
reconnection. The production database showed the offline photo registered once.
This does not replace the required physical-device long-capture, low-connectivity,
and push checks. `flutter analyze` had no issues and all 43 Flutter tests passed on
the updated app tree. Complete a production check-in/check-out with signatures and
assessment review before activating the internal release; the isolated AI-path probes
above do not exercise the full workflow.

Build from `mobile/`:

```bash
flutter analyze
flutter test
shorebird release android --flutter-version=3.47.2 --dart-define-from-file=env.json
shorebird release ios --flutter-version=3.47.2 --export-options-plist=ios/ExportOptions.plist \
  --dart-define-from-file=env.json
```

These were `flutter build appbundle` and `flutter build ipa` through build `21`; see
"Over-the-air patches" for why they changed.

Build `4` is on Play internal testing and internal TestFlight, and is attached to
App Store version `1.0.0`. Neither build has been submitted for public review.
Verify the installed builds on physical devices before public submission. Increase
the build number for each subsequent upload.

## Review material

- Use [the prepared listing copy](STORE_LISTING.md). The company approved the
  purpose-based privacy notice on 2026-10-11 and confirmed the support mailbox is
  monitored. `/privacy` is published and linked from the app; verify its public URL
  before entering it in both store listings.
- Provision separate Apple and Google reviewer logins with
  `pnpm exec tsx scripts/provision-store-reviewer.ts` from the repository root. Supply
  `KIVILO_REVIEWER_PROVISION=1`, `KIVILO_REVIEWER_TRACK=apple` or `google`, and a
  dedicated `KIVILO_REVIEWER_EMAIL` / `KIVILO_REVIEWER_PASSWORD` through your secret
  manager, alongside the production database and Supabase service-role environment.
  Never put the password on a command line, in a committed file, or in public review
  notes. The command is safe to rerun: it only updates its marked Auth account and
  creates fixed-ID demo rows if absent; it refuses an existing non-review account or
  fixture-ID collision. It prints no credentials.
- The Apple and Google synthetic review accounts were provisioned on 2026-10-10 as
  `kivilo-apple-review@nottoosweetlabs.com` and
  `kivilo-google-review@nottoosweetlabs.com`. Their generated passwords are stored in
  this Mac's login keychain under services `kivilo-reviewer-apple` and
  `kivilo-reviewer-google`; retrieve them only when entering the private store review
  fields. Both password logins returned two isolated demo inspections through the
  production bearer-authenticated API (HTTP 200).
- Each login gets a draft check-in for camera and AI review, plus a separate synthetic
  check-in awaiting signatures. Sign both demo parties to unlock check-out. Give the
  store reviewers only their own account's credentials in the private App Review and
  Play Console access fields.
- In the private review notes, explain the path through check-in, check-out, account
  deletion, and report sharing. The ordinary six-digit email code remains available
  to real inspectors.
- Capture screenshots from the actual release build using synthetic parties and a
  synthetic property. Show capture, review, the signed inventory, and the separate
  published assessment. Never use a real unit's imagery in store metadata. For the
  current iPhone-only build, Apple requires at least one Dynamic Island medium-display
  image at `1179×2556` or `1206×2622`; its current
  [screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)
  do not require iPad images when iPad is unsupported.
- Complete Apple App Privacy and Google Data safety declarations for names, email,
  property address, photos, video, audio, signatures, and diagnostic IP address. Declare
  external processing through Google Gemini, private storage, and email delivery.
  Use the public privacy policy, support contact, and `/delete-account` as the account
  deletion URL. Answer camera and microphone permission questions accurately.

- The company reports the new production Gemini key's project as Tier 1 postpay.
  The key was updated in Vercel Production before the Gemini 3.1 deployment. The
  production check-out and extraction paths passed isolated synthetic probes on
  backend commit `1f200b6`; a local `.env.deploy` probe uses an older key and does
  not establish Production behavior.
- The company owner operates the deletion queue and Storage purge daily, completes
  requests within 30 days, and reviews retained shared records and deletion logs
  quarterly. `hello@nottoosweetlabs.com` is monitored. Record these reviews and any
  disposal; there is no automatic expiry for retained signed reports.
- Each day, query the production Supabase SQL Editor for open requests or unsent
  completion notices, record the check date and result, and escalate anything
  approaching `dueAt`:

  ```sql
  SELECT id, status, "requestedAt", "dueAt", "notificationSentAt"
  FROM "AccountDeletionRequest"
  WHERE status <> 'COMPLETED'
     OR ("email" IS NOT NULL AND "notificationSentAt" IS NULL)
  ORDER BY "dueAt" ASC;
  ```

  Run the Storage purge worker with production credentials using Node 22 or newer;
  this Mac's `node` is 26, while `pnpm exec` currently selects Node 20:
  `DOTENV_CONFIG_PATH=.env.deploy node --import tsx scripts/purge-storage.ts`.
- The deletion operator runs `scripts/fulfill-account-deletion.ts <request-id>`
  under the approved 2026-10-11 policy, explicitly setting
  `KIVILO_RETENTION_POLICY_VERSION=2026-10-11`, `KIVILO_RETAIN_SIGNED_RECORDS=1`,
  `KIVILO_DELETE_SOLE_UNSIGNED_RECORDS=1`, and
  `KIVILO_RETAIN_SHARED_UNSIGNED_RECORDS=1`. Review the request's inspections and
  tenancies first: the command deletes only unsigned inspections conducted by this
  account where every tenancy party is also this account. It retains signed records
  and any unsigned work involving another party, including drafts this account
  conducted, and preserves names on retained shared records under that policy. It
  deletes the Supabase Auth user before draft cleanup. Each deleted room gets a
  durable Storage cleanup entry.
  Outstanding signed upload URLs can write for two hours, so the command intentionally
  leaves the request `PROCESSING` for at least three hours; rerun it after that window.
  Only an empty Storage listing for every deleted room allows `COMPLETED` and the
  completion email. Any pending general `StoragePurge` tombstone also keeps the
  request `PROCESSING`, since an earlier capture or room deletion could have left
  personal media awaiting removal; run the purge worker first. A failed run is
  resumable using the same request ID and policy.
  Do not report fulfillment while the request is still `PROCESSING` or completion mail
  remains unsent.
  On 2026-10-12, `src/lib/account-deletion.integration.test.ts` passed against the
  isolated local Supabase Auth, Postgres, and private Storage stack. It verified Auth
  removal, sole unsigned draft/media purge, shared and signed record retention,
  installation/notification cleanup, a late-arriving media object, and idempotent
  completion-email retry. The test advanced `readyAt` to simulate the three-hour wait;
  it intercepted email locally and did not delete a production account or prove
  production email delivery.
- Run `node --import tsx scripts/purge-storage.ts` with production credentials daily
  and monitor nonzero exits. Deleting a capture or room writes a durable
  `StoragePurge` tombstone in the same transaction as the DB deletion. The worker
  waits at least three hours for signed upload URLs to expire, retries failed
  removals on the next run, and marks a tombstone complete only after confirming
  the object or room prefix is absent. Do not treat a UI deletion as erased from
  Storage until its tombstone is complete.

## Acceptance before public submission

On physical iPhone and Android devices, finish a check-in and check-out with real
uploads, provider calls, signatures, sharing, and published assessment. Under a poor
connection, take 30 photos and a ten-minute video; background and force-close the app,
relaunch, and confirm every capture appears once. Check portrait mark placement in a
desktop shared report. Run the repository's server checks and local Supabase integration
and end-to-end suites. Keep the testing builds open while resolving store review notes.

### Apple App Privacy answer sheet for builds 4 and 5

The iOS app **collects data**. Apple defines collection as transmitting data off the
device where we or a provider can access it beyond servicing the immediate request.
Use these answers when filling App Store Connect's App Privacy form:

| Apple data type | Why it applies | Linked to identity | Purpose |
| --- | --- | --- | --- |
| Name, Email Address | Inspector sign-in and landlord/tenant records | Yes | App Functionality |
| Physical Address | Property address and unit in an inspection | Yes | App Functionality |
| Other Financial Info | Monthly rent, deposit and maintenance cost | Yes | App Functionality |
| Photos or Videos | Room evidence and maintenance evidence | Yes | App Functionality |
| Audio Data | Narrated walkthrough recordings | Yes | App Functionality |
| Other User Content | Notes, captions, inventory edits, marks, signatures, findings and maintenance comments | Yes | App Functionality |
| User ID | Supabase account and stakeholder IDs | Yes | App Functionality |
| Device ID | FCM registration token saved against the signed-in stakeholder | Yes | App Functionality |
| Other Data Types | Signing IP address and Firebase's app/device user agent | Yes for the category (signing IP); Firebase's user agent is unlinked | App Functionality, Analytics |
| Other Diagnostic Data | Firebase Messaging, Installations and GoogleDataTransport SDK diagnostics | No | App Functionality, Analytics |

Select **No** for "used for tracking" for every type. There are no ad, tracking,
Crashlytics or Analytics SDKs in this build; the Firebase diagnostics and unlinked
user agent above are collected by the installed messaging dependencies for SDK
operations. Do not claim the FCM device ID is unlinked just because Firebase's own
privacy manifest says so: Kivilo stores its token under a signed-in stakeholder.
This code-derived table was checked against the form and published on 2026-10-11.
Recheck the final App Store Connect answers whenever collection practices change.
The app currently asks for names and email addresses, but does not ask for phone or
national ID numbers in its native forms. Generic free-text fields do not by
themselves require declaring every possible type someone may enter. Apple also says
data kept only on the device is not collected. The public policy covers additional
data handled by Kivilo's web service and PWA.

Sources: [Apple's data-type, linkage and tracking definitions](https://developer.apple.com/app-store/app-privacy-details/),
[Apple's App Privacy workflow](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy),
and [Firebase's iOS SDK disclosure guidance](https://firebase.google.com/docs/ios/app-store-data-collection/).

### Google Play Data safety handling answers

The selected Android data types are below. For every row choose **Collected**,
leave **Shared** unchecked, choose **not processed ephemerally**, and include
**App functionality**. Service-provider processing and expected user-initiated report
sharing fall within Google's sharing exceptions. Complete and **Save each row's
modal**, then review the preview and save the overall form; merely selecting answers
does not save them.

| Selected type | Required or optional | Additional purpose |
| --- | --- | --- |
| Name | Required | Account management |
| Email address | Required | Account management |
| User IDs | Required | Account management |
| Address | Required | None |
| Other personal info | Required | None |
| Other financial info | Optional | None |
| Photos | Optional | None |
| Videos | Optional | None |
| Voice or sound recordings | Optional | None |
| Other user-generated content | Optional | None |
| Device or other IDs | Required | None |

Do not select advertising, Analytics, App interactions or Diagnostics based on
Firebase Messaging alone. Android's installed dependencies and disclosure guidance
were audited separately from Apple's manifests; the two forms are not identical.
These answers were accepted through the official API and the dashboard completion
state was verified on 2026-10-11. The accepted CSV also declares encrypted transit,
email/password/other authentication, the public deletion URL, and no separate
data-only deletion flow without account deletion.
