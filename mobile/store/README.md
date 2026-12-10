# Store release materials

`assets/` preserves the current public listing media:

- **Google Play (`assets/android/`):** `1.0.2 (35)` remains live on `production` (submitted 8 December 2026, `editId 06010618976859351074`, `sha256: 3f12c7e5f377a039069ebbcb636bf768dd34a95c582af1984e581c3b32a6a5c1`, Shorebird release `1052569`). **`1.0.3 (36)`** AAB is staged and completed on the `internal` track (`editId 08843663466601251310`, `sha256: 7166c706bae04068e9e45393f96fe055d7a7e63365be3563b4e5028392697897`, Shorebird release `1059413`, adding contextual `in_app_review` triggers, pending owner promotion to `production`). Listing media was updated 7 December 2026 via Android Publisher v3 API (`editId 17261643814204099413` for icon and Hero-Film Multi-World Editorial Cinema screenshots; `editId 12557037152135954424` for promo video and listing copy):
  - `app-icon.png`: `512x512` opaque full-bleed Open Door brand icon
  - `feature-graphic.png`: `1024x500` Open Door + staged living room split graphic
  - `01-home-overview.png` through `06-offline-capture.png`: `1080x1920` bottom-bleed phone screenshots set across six hero-film visual worlds (split before/after living room opener with Open Door lockup, obsidian 3-room strip darkroom, golden dusk condo, midnight indigo 3D dripping aircon, emerald cafe handover check-out, and blush pearl tactile 3D loop), composited over current Light-mode and darkroom Flutter screens (`Harbour Homes` / `Rachel Tan`), real room photography, and crisp `9:41` status bars (`home.png` and `new-check-in.png` are retained from October 2026 only for historical reference).
- **Apple App Store (`assets/ios/`):** `1.0.2 (34)` is `READY_FOR_SALE` (`versionId 0f974e1d-caf6-4bf8-93c5-59de24a76a0b`). **`1.0.3 (36)`** is staged in `PREPARE_FOR_SUBMISSION` (`versionId cdd06bd3-bdfc-4e3a-b1e1-f24dae8b7711`, `releaseType: AFTER_APPROVAL`, `submittedForReview: false`, Xcode 27.2 `iOS 27.2 SDK` build `865c8323-672a-4ead-b1e5-ec5895393872`, `usesNonExemptEncryption: false`, Shorebird release `1059413`), with updated `en-GB` release notes (`cabd1b06-70ca-415e-a8cf-e62b69d6f4b3`) and added `en-US` secondary localization (`appInfoLocalization` `dc9d6182-1b91-4d5c-9b8b-4754a06b6dd5` subtitle `Lease Checklist, Sign & Decor`; `appStoreVersionLocalization` `eb6aff5a-886d-42d2-89b5-ca17bc84da5b` non-overlapping `100/100` keywords; listing JSONs [apple-listing-en-GB.json](submission/apple-listing-en-GB.json) and [apple-listing-en-US.json](submission/apple-listing-en-US.json)), pending owner approval to submit for review:
  - `assets/ios/01-home-overview.png` through `06-offline-capture.png`: `APP_IPHONE_67` `6.9"` `1290x2796` set (`ce511f1a-3a49-40ea-a2bf-3f5d5f967e7f`, all `6/6` `COMPLETE`)
  - `assets/ios/ipad/01-home-overview.png` through `06-offline-capture.png`: `APP_IPAD_PRO_3GEN_129` `13"` `2064x2752` set (`13696507-ea10-4819-ab51-03e671197711`, all `6/6` `COMPLETE`), matching QA sheet [store-screenshots-ipad-20261207.png](../../docs/ux/store-screenshots-ipad-20261207.png) (`home.jpg` and `ipad13-build24.png` are retained locally from October 2026 only for historical reference).

Visual QA sheet: [store-screenshots-20261207.png](../../docs/ux/store-screenshots-20261207.png).

[Submission requests](submission/README.md) contain the prepared store API bodies
and current staging instructions. Staging or validating an edit does not mean
that the app has been submitted or approved. [Release evidence](../RELEASE.md)
records device results and outstanding acceptance checks.

## Google Play Data safety declaration

`play-data-safety.csv` is the accepted Data safety declaration for Kivilo
(`one.kivilo.kivilo`). It follows [Google's CSV format and template](https://support.google.com/googleplay/android-developer/answer/10787469#zippy=%2Cunderstand-the-csv-format), including the current account-creation and deletion fields requested by Google's API validator. The [Android Publisher `applications.dataSafety` method](https://developers.google.com/android-publisher/api-ref/rest/v3/applications/dataSafety) accepts this CSV as the `safetyLabels` string.

The declaration covers 11 collected data types: name, email, user IDs, address, other personal information (tenancy details), other financial information (rent and deposit), photos, videos, voice recordings, other user-generated content, and device or other IDs. It marks collection as non-ephemeral and encrypted in transit, with no non-exempt sharing. Rent/deposit, evidence media, and user-generated content are optional; account, core tenancy, and Firebase installation identifiers are required. Account deletion is available at <https://my.kivilo.app/delete-account>; data-only deletion without closing the account is not offered. Purposes are app functionality, plus account management for name, email, and user IDs. There is no Analytics, Crashlytics, or Performance SDK in the Android app; [Firebase's disclosure guidance](https://firebase.google.com/docs/android/play-data-disclosure) confirms the automatically collected installation ID through Firebase Messaging's Installations dependency.

On 11 October 2026, the official Data safety API returned **HTTP 204** for the original declaration (SHA-256 `8d3e4a0efa1dc07a3c6e8b1aa15bc5d11d6ab2ffe525c2bdefecf3d3f6b82e94`). A fresh Play Console Kivilo dashboard then showed **Data safety complete** with a green check; app setup was 10 of 11 tasks complete, with the store listing still open. This did not alter the production release track. The CSV contains only declaration responses and the public deletion URL; it contains no credentials or user data.

On 25 October, the account-deletion URL was changed to `https://my.kivilo.app/delete-account`.
The other declaration answers are unchanged; its review status is recorded in
`submission/README.md`. The original hash above applies before this URL edit.

Review this declaration whenever the app or an included SDK changes its data practices.
