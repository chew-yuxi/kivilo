# Kivilo Malaysia PDPA 2024/2025 Bilingual Notice & Storefront Draft (For Owner Sign-Off)

**Status:** Draft prepared on 15 December 2026 for owner legal/policy review. Live routes ([src/app/privacy/page.tsx](../src/app/privacy/page.tsx) and [src/app/terms/page.tsx](../src/app/terms/page.tsx)) remain untouched until owner sign-off.

**Supersedes:** Legacy May/Nov 2026 drafts in [malaysia.md](./malaysia.md), updated to match the 12 December 2026 production architecture (`PlanetScale` Singapore, `Cloudflare R2`, `Vercel` Singapore, `Resend` US, optional `Google Gemini`, `Airwallex` / `Stripe` / store billing, `Firebase` / `APNs`, and `support@kivilo.app`), locked `S$49 / RM 149.90` Pro parity, and Malaysia Personal Data Protection (Amendment) Act 2024/2025 obligations.

## 1. Synchronized Privacy Notice (English & Bahasa Malaysia, PDPA Section 7(3))

### 1A. Short Notice in English

NotTooSweetLabs Pte. Ltd. operates Kivilo from Singapore. When you, your property agent, landlord, or tenant use Kivilo for a Malaysian property, we handle:

1. **Account & Contact Records:** Account names, email addresses (for 6-digit OTP sign-in), optional phone numbers, and REN registration details entered for report headers or listing footers.
2. **Property, Tenancy & Condition Records:** Property addresses, Malaysian postcodes, unit details, tenancy dates, monthly rent, deposits and repair caps in Malaysian Ringgit (MYR), room inventories, photos, narrated walkthrough videos, annotations, utility meter notes, electronic signatures, signing IP addresses, repair cases, and uploaded tenancy documents.
3. **Marketing Studio & Listing Enquiries (Optional):** Listing photos uploaded to Marketing Studio, enhanced or virtually staged variants, generated copy drafts, floor plans, optional agent contact details, aggregated view counts, and enquiries submitted by prospective tenants or buyers (including a one-way network hash for abuse rate limiting).
4. **Device, Offline Queue & Billing Records:** Unsent inspection photos cached locally on your phone until uploaded cleanly, diagnostic error logs (without IP addresses), category-level screen usage events, optional push-notification tokens, and subscription or credit-pack billing identifiers handled through Airwallex, Apple App Store, Google Play, or existing Stripe subscriptions (we never see or store card numbers).

**Notice on Singapore Client Checks (CEA):** Kivilo's Singapore anti-money-laundering client check module applies only to Singapore properties and is disabled on Malaysian properties.

**Why We Process This Data & Consequence of Refusal:** An email address is required to sign in, and a property address plus landlord and tenant names are needed to create a condition report. Optional fields (financial details, push notifications, supporting documents, Marketing Studio uploads) can be skipped, though skipping them limits those specific features.

**Access, Storage & Cross-Border Transfers (PDPA Section 129):** Authorized tenancy agents work on assigned properties; landlords and tenants read shared reports, repair logs, and supporting documents; anyone given an active private report link can inspect that report until the agent revokes the link. Our primary database (`PlanetScale`) and web API (`Vercel`) operate in Singapore alongside private media storage (`Cloudflare R2`). Service email delivery (`Resend` in the United States), optional AI image/copy processing (`Google Gemini`, used only when an agent activates Marketing Studio or optional first-line support replies, never on signed condition reports), push routing (`Firebase` and Apple Push Notification service), and payment providers (`Airwallex`, Apple, Google) may process data outside Malaysia under contractual data-protection safeguards.

**Your PDPA Rights & Contact:** You may request access to or correction of your personal data, withdraw consent for optional processing, limit direct marketing, or request account deletion at `/delete-account` or by emailing **support@kivilo.app**. Shared records and statutory retention items may remain after account closure where counterparties hold joint access or retention applies.

### 1B. Notis Privasi Ringkas dalam Bahasa Malaysia

NotTooSweetLabs Pte. Ltd. mengendalikan Kivilo dari Singapura. Apabila anda, ejen hartanah, pemilik rumah, atau penyewa menggunakan Kivilo bagi hartanah di Malaysia, kami mengendalikan data berikut:

1. **Rekod Akaun & Hubungan:** Nama akaun, alamat e-mel (untuk log masuk kod OTP 6 digit), nombor telefon pilihan, serta butiran pendaftaran REN yang dimasukkan untuk kepala laporan atau penyenaraian hartanah.
2. **Rekod Hartanah, Penyewaan & Keadaan Rumah:** Alamat hartanah, poskod Malaysia, nombor unit, tarikh penyewaan, sewa bulanan, jumlah deposit dan had pembaikan kecil dalam Ringgit Malaysia (MYR), senarai inventori bilik, gambar, video tinjauan berpandu, anotasi, bacaan meter utiliti, tandatangan elektronik, alamat IP tandatangan, rekod pembaikan, dan dokumen penyewaan yang dimuat naik.
3. **Marketing Studio & Pertanyaan Penyenaraian (Pilihan):** Gambar hartanah yang dimuat naik ke Marketing Studio, gambar yang dipertingkat atau dihias secara maya (virtual staging), draf kapsyen penyenaraian, pelan lantai, butiran ejen pilihan, kiraan tontonan agregat, serta pertanyaan bakal penyewa atau pembeli (termasuk hash rangkaian sehala bagi pencegahan penyalahgunaan).
4. **Rekod Peranti, Barisan Luar Talian & Pengebilan:** Gambar pemeriksaan yang disimpan sementara pada peranti sehingga muat naik berjaya, log ralat diagnostik (tanpa alamat IP), kategori penggunaan skrin, token pemberitahuan pilihan, serta pengenal langganan atau pek kredit pengebilan yang diproses oleh Airwallex, Apple App Store, Google Play, atau langganan Stripe sedia ada (kami tidak pernah melihat atau menyimpan nombor kad).

**Makluman Semakan Pelanggan Singapura (CEA):** Modul semakan pematuhan pelanggan (CEA due diligence) hanya digunakan untuk hartanah di Singapura dan dinyahaktifkan sepenuhnya bagi hartanah di Malaysia.

**Tujuan Pemprosesan & Kesan Jika Tidak Diberikan:** Alamat e-mel diperlukan untuk log masuk, manakala alamat hartanah serta nama pemilik dan penyewa diperlukan untuk mencipta laporan serahan kunci. Butiran kewangan pilihan, dokumen sokongan, pemberitahuan peranti, dan muat naik Marketing Studio adalah pilihan, namun melangkauinya akan mengehadkan ciri berkaitan.

**Akses, Penyimpanan & Pemindahan Rentas Sempadan (Seksyen 129 PDPA):** Ejen penyewaan yang diberi kuasa menguruskan hartanah yang ditugaskan; pemilik dan penyewa boleh membaca laporan yang dikongsi, rekod pembaikan, dan dokumen sokongan; sesiapa yang memegang pautan persendirian aktif boleh melihat laporan tersebut sehingga pautan dibatalkan oleh ejen. Pangkalan data utama kami (`PlanetScale`) dan API web (`Vercel`) beroperasi di Singapura bersama storan media peribadi (`Cloudflare R2`). Penghantaran e-mel perkhidmatan (`Resend` di Amerika Syarikat), pemprosesan imej/teks AI pilihan (`Google Gemini`, hanya apabila ejen mengaktifkan Marketing Studio atau balasan sokongan baris pertama, tidak pernah pada laporan keadaan yang telah ditandatangani), pemberitahuan (`Firebase` dan Apple Push Notification service), serta penyedia pembayaran (`Airwallex`, Apple, Google) boleh memproses data di luar Malaysia di bawah perlindungan keselamatan data berasaskan kontrak.

**Hak PDPA Anda & Hubungi Kami:** Anda berhak memohon akses atau pembetulan data peribadi, menarik balik persetujuan bagi pemprosesan pilihan, mengehadkan pemasaran langsung, atau memohon pemadaman akaun di `/delete-account` atau melalui e-mel ke **support@kivilo.app**. Rekod yang telah dikongsi dengan pihak lain atau rekod yang perlu dikekalkan di bawah kewajipan undang-undang boleh terus disimpan selepas penutupan akaun.

## 2. Malaysia PDPA (Amendment) Act 2024/2025 Internal Checklist

- **Amended Section 129 (Cross-border transfers):** Replace reliance on legacy country whitelists with documented Transfer Impact Assessments covering SG (`PlanetScale`, `Vercel`), edge media (`Cloudflare R2`), and US (`Resend`, optional `Gemini`) sub-processors.
- **Breach Notification (Section 12B):** Internal escalation alert remains live via operator channel; formalize 72-hour Commissioner assessment and affected-user notice workflow before Malaysia territory expansion.
- **DPO Threshold Monitoring:** Track active Malaysian user counts (`20,000` general data subjects threshold) to trigger formal DPO appointment and JPDP registration within `21` days if approached.
- **Terms Governing-Law Check:** Review Section "Law" in [src/app/terms/page.tsx](../src/app/terms/page.tsx) (Singapore law/courts) against Malaysian Consumer Protection Act 1999 mandatory consumer carve-outs before opening public `MY` / `MYS` billing.

## 3. Synchronized Malaysia Storefront Copy (App Store & Google Play)

### 3A. English (`en-MY` / `en-GB` Malaysia release notes & description summary)

- **Short pitch:** Virtual staging, signed rental handovers, and repair tracking built for Malaysian real estate negotiators (RENs) and landlords.
- **Summary:** Photograph each room offline or online, generate signed check-in and check-out reports with RM rent, 2 + 1 + 0.5 deposits, TNB/water meter notes, and dated updates, and track tenant repairs with cost-proposal approvals. Stage vacant or tenanted rooms into crisp portal previews without altering windows, draft listing copy grounded with Klang Valley MRT, LRT, KTM, ERL, expressways, and international schools, and share tracked links for PropertyGuru MY, iProperty, EdgeProp MY, Mudah.my, and WhatsApp.
- **Pricing transparency (Parity, No Discount):** Free plan includes up to 2 active properties, 3 trial virtual stagings, unlimited HDR polish, and 3 free listing copy drafts per day. Kivilo Pro is RM 149.90/month on App Store and Google Play (S$49 parity for unlimited properties, 100 monthly virtual staging credits, walkthrough videos, and unlimited listing copy).

### 3B. Bahasa Malaysia (`ms-MY`)

- **Ringkasan pendek:** Pementasan maya (virtual staging), laporan serahan kunci bertandatangan, dan rekod pembaikan sewaan untuk ejen hartanah (REN) dan pemilik di Malaysia.
- **Penerangan:** Rekodkan keadaan rumah mengikut bilik (luar talian atau dalam talian), hasilkan laporan daftar masuk dan keluar lengkap dengan sewa RM, deposit 2 + 1 + 0.5, bacaan meter TNB/air, dan kemas kini bertarikh, serta urus kos pembaikan penyewa secara telus. Hias gambar bilik kosong secara maya tanpa mengubah tingkap asal, jana draf penyenaraian bersama stesen MRT/LRT/KTM/ERL, lebuh raya dan sekolah antarabangsa Lembah Klang yang disahkan, serta kongsi pautan penjejakan ke PropertyGuru MY, iProperty, EdgeProp MY, Mudah.my, dan WhatsApp.
- **Ketelusan harga:** Pelan Percuma merangkumi sehingga 2 hartanah aktif, 3 kredit percubaan virtual staging, pelarasan cahaya HDR tanpa had, dan 3 draf kapsyen penyenaraian sehari. Kivilo Pro berharga RM 149.90/bulan (pariti S$49 untuk hartanah tanpa had, 100 kredit virtual staging bulanan, video tinjauan bilik, dan kapsyen tanpa had).

## 4. Owner Sign-Off Checklist (One-Way Door)

1. Confirm **support@kivilo.app** remains the single PDPA contact across both Singapore and Malaysia (retiring any legacy `hello@nottoosweetlabs.com` references).
2. Confirm Terms of Service governing-law phrasing in [src/app/terms/page.tsx](../src/app/terms/page.tsx) (keep Singapore law or add mandatory local consumer law saving clause).
3. Authorize publishing a Malaysian privacy notice section / link on `/privacy` and store URLs before switching App Store Connect (`MYS`) and Google Play (`MY`) live.
