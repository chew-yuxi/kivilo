# Store release materials

`assets/` preserves the current public listing media:

- **Google Play (`assets/android/`):** Submitted `1.0.2 (35)` AAB to `internal` and `production` tracks on 8 December 2026 (`editId 06010618976859351074`, `sha256: 3f12c7e5f377a039069ebbcb636bf768dd34a95c582af1984e581c3b32a6a5c1`, Shorebird release `1052569`, Open Door adaptive, monochrome, notification, and legacy mipmap icons; Managed Publishing pending Play review/publish), alongside listing media updated 7 December 2026 via Android Publisher v3 API (`editId 17261643814204099413` for icon and Hero-Film Multi-World Editorial Cinema screenshots; `editId 12557037152135954424` for promo video and listing copy):
  - `app-icon.png`: `512x512` opaque full-bleed Open Door brand icon
  - `feature-graphic.png`: `1024x500` Open Door + staged living room split graphic
  - `01-home-overview.png` through `06-offline-capture.png`: `1080x1920` bottom-bleed phone screenshots set across six hero-film visual worlds (split before/after living room opener with Open Door lockup, obsidian 3-room strip darkroom, golden dusk condo, midnight indigo 3D dripping aircon, emerald cafe handover check-out, and blush pearl tactile 3D loop), composited over current Light-mode and darkroom Flutter screens (`Harbour Homes` / `Rachel Tan`), real room photography, and crisp `9:41` status bars (`home.png` and `new-check-in.png` are retained from October 2026 only for historical reference).
- **Apple App Store (`assets/ios/`):** Updated 7-8 December 2026 and submitted for Apple App Store Review (`1.0.2`, `versionId 0f974e1d-caf6-4bf8-93c5-59de24a76a0b`, `WAITING_FOR_REVIEW`, `reviewSubmission 507d092b-7f07-4361-886c-3015b8df3e59`, attached build `34` `255b7724-d8a5-4a54-a716-d2e922c82d9f` from `8d1b7fc`, Shorebird release `1051472`, superseding staged `ecbf545` build `33` `0342d845-9c8e-4721-8695-7bfb37b81650` and `32` `49643502-30b1-47fc-9d02-3bb7ace49bf5`; globalized `en-GB` listing + `subtitle` `"Rental Handovers & AI Staging"`, `APP_IPHONE_61` removed, review notes updated for `1.0.2 (34)`):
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
